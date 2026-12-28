"""Make a local review distribution from a clean checkout and its static build."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[2]
PILOT = ROOT/'research/pilot'
PREFIX = 'neurograph-allen-1'


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True).strip()


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def write(archive, name, data):
    entry = ZipInfo(name)
    entry.external_attr = 0o100644 << 16
    archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)


def package(dest):
    if git('status', '--porcelain'):
        raise SystemExit('Package a clean, committed tree.')
    if dest.is_relative_to(ROOT) or (dest.exists() and any(dest.iterdir())):
        raise SystemExit('Choose an empty destination outside the checkout.')
    subprocess.run(['sha256sum', '--check', '--quiet', 'research/pilot/SHA256SUMS'],
                   check=True, cwd=ROOT)
    revision = git('rev-parse', 'HEAD')
    tree = git('rev-parse', 'HEAD^{tree}')
    js = (ROOT/'out/_next/static').rglob('*.js')
    if not any(revision in p.read_text() for p in js):
        raise SystemExit('Build the selected revision with npm ci and npm run build first.')
    for source in sorted((ROOT/'public/pilot').iterdir()):
        if digest(source) != digest(ROOT/'out/pilot'/source.name):
            raise ValueError(f'Static archive mismatch for {source.name}')
    dest.mkdir(parents=True, exist_ok=True)
    source = dest/(PREFIX+'-source.zip')
    git('archive', '--format=zip', '--prefix='+PREFIX+'/', '--output='+str(source), revision)
    with ZipFile(source) as archive:
        if revision.encode() not in archive.read(PREFIX+'/next.config.ts'):
            raise ValueError('Archive lacks revision substitution')
    with ZipFile(dest/(PREFIX+'-app.zip'), 'w') as app:
        for file in sorted((ROOT/'out').rglob('*')):
            if file.is_file():
                if file.is_symlink() or file.suffix.lower() in ('.nwb', '.part'):
                    raise ValueError(f'Unexpected build file {file}')
                write(app, str(file.relative_to(ROOT)), file.read_bytes())
        write(app, 'scripts/serve.ts', (ROOT/'scripts/serve.ts').read_bytes())
        write(app, 'START.txt', (
            f'NeuroGraph / NG-Allen-1 / {revision}\n\n'
            'Extract all files, then use Node 24.22.3 in this directory.\n'
            'Run node scripts/serve.ts 3000 out\n'
            'Open http://localhost:3000 and use Model > Inspect held-out traces.\n'
            'Use Ctrl+C to stop the local server. No npm install is needed.\n'
            'Requires WebGL 2 and Web Crypto. See out/pilot/NOTICE.txt for data terms.\n'
            'The original circuit is separate from the archived mouse recordings.\n'
        ).encode())
    with ZipFile(dest/(PREFIX+'-figures-data.zip'), 'w') as figures:
        for path in sorted((PILOT/'figures').glob('*')):
            if path.suffix in {'.png', '.svg', '.pdf'}:
                write(figures, 'figures/'+path.name, path.read_bytes())
        for name in ['sweeps.csv', 'donors.csv', 'report.json', 'lock.json',
                     'development.json', 'test.json', 'fit.json', 'scores.json',
                     'trace-index.json', 'inspector.json', 'rc1_audit.json']:
            write(figures, 'results/'+name, (PILOT/'results'/name).read_bytes())
        for path in sorted((ROOT/'public/pilot').glob('*.json.gz')):
            write(figures, 'traces/'+path.name, path.read_bytes())
        for name in ['PROTOCOL.md', 'power.json', 'cohort.json']:
            write(figures, name, (PILOT/name).read_bytes())
        write(figures, 'NOTICE.txt', (ROOT/'public/pilot/NOTICE.txt').read_bytes())
        write(figures, 'README.txt', (
            f'NG-Allen-1 / {revision}\n'
            'Start with PROTOCOL.md. Read results/report.json for all estimates and intervals.\n'
            'results/sweeps.csv has one row per model or control per command.\n'
            'results/donors.csv has one row per donor, stimulus family and arm.\n'
            'traces/ contains gzip JSON arrays, one per test donor, keyed by specimen and sweep.\n'
            'Check the decompressed bytes against results/trace-index.json. Units are in NOTICE.txt.\n'
            'Original NWBs are excluded. For scripts and full CSV definitions visit\n'
            f'https://github.com/rvsin8/neurograph/tree/{revision}/research/pilot\n'
            'Retain the Allen attribution in NOTICE.txt with the figures and data.\n'
        ).encode())
    for path in [PILOT/'NeuroGraph-Donor-Study.pdf', ROOT/'research/NeuroGraph.pdf',
                 PILOT/'evidence/inspector-1440.png', PILOT/'evidence/inspector-390.png']:
        shutil.copyfile(path, dest/path.name)
    (dest/'README.txt').write_text(
        f'NeuroGraph / NG-Allen-1 / research review package\nRevision {revision}\nTree {tree}\n\n'
        'NeuroGraph-Donor-Study.pdf is the new manuscript. NeuroGraph.pdf is the original RC1 paper.\n'
        'For the interactive lab extract the app ZIP and follow START.txt.\n'
        'For reproduction extract the source ZIP and start with research/pilot/README.md.\n'
        'The figures and data ZIP is a compact, non-executable reference for reviewers.\n'
        'The source package includes the binned traces and the original analysis code.\n'
        'No raw Allen NWB files are bundled. See public/pilot/NOTICE.txt for usage terms.\n'
        'No human peer review or institutional endorsement is claimed.\n\n'
        'Check these files together with sha256sum -c SHA256SUMS.\n'
    )
    for bundle in dest.glob('*.zip'):
        with ZipFile(bundle) as archive:
            if archive.testzip() is not None or any(n.lower().endswith('.nwb') for n in archive.namelist()):
                raise ValueError(f'Invalid package {bundle.name}')
    (dest/'SHA256SUMS').write_text(''.join(
        digest(p)+'  '+p.name+'\n' for p in sorted(dest.iterdir()) if p.name != 'SHA256SUMS'))
    print(f'Packaged {revision} at {dest}')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python research/pilot/package.py EMPTY_DESTINATION')
    package(Path(sys.argv[1]).resolve())
