"""Write the review manifest for staged source. Run from a Git working tree."""
from hashlib import file_digest
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
OUT = 'research/pilot/SHA256SUMS'
# The archive writer substitutes a commit id into next.config.ts.
# Its bytes are covered by the outer archive hash and the Git tree.
SKIP = {OUT, 'next.config.ts'}


def main():
    names = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
    if subprocess.run(['git', 'diff', '--quiet', '--', '.', ':!'+OUT], cwd=ROOT).returncode:
        raise SystemExit('Stage changes first. Unstaged source would invalidate the manifest.')
    lines = []
    for name in sorted(set(names) - SKIP - {''}):
        path = ROOT/name
        if path.suffix.lower() in ('.nwb', '.part') or path.is_symlink() or '\n' in name or '\\' in name:
            raise ValueError(f'Unexpected review file {name!r}')
        with path.open('rb') as stream:
            lines.append(file_digest(stream, 'sha256').hexdigest()+'  '+name+'\n')
    (ROOT/OUT).write_text(''.join(lines))
    print(f'Wrote {len(lines)} paths to {OUT}')


if __name__ == '__main__':
    main()
