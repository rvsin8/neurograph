"""Create local review archives from committed source and an identified Next export."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def write(z, path, data):
    info = ZipInfo(path)
    info.external_attr = 0o100644 << 16
    z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)


def checksum(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


if git("status", "--porcelain"):
    raise SystemExit("Package from a clean committed tree")
dest = Path(sys.argv[1]).resolve()
dest.mkdir(parents=True, exist_ok=True)
head = git("rev-parse", "HEAD")
build = git("rev-parse", sys.argv[2] if len(sys.argv) > 2 else head)
version = json.loads(Path("package.json").read_text())["version"]
base = f"neurograph-{version}"
if not any(build in f.read_text() for f in Path("out/_next/static").rglob("*.js")):
    raise SystemExit("Export source revision does not match. Build from the selected commit.")
source = dest / f"{base}-source.zip"
app = dest / f"{base}-app.zip"
art = dest / f"{base}-figures.zip"
paper = dest / "NeuroGraph.pdf"
paper.write_bytes(Path("research/NeuroGraph.pdf").read_bytes())
subprocess.run(["git", "archive", "--format=zip", "--prefix="+base+"/",
                "--output="+str(source), head], check=True)
with ZipFile(art, "w") as z:
    for path in sorted(Path("research/figures").iterdir()):
        write(z, "figures/"+path.name, path.read_bytes())
with ZipFile(app, "w") as z:
    write(z, base+"/START.txt", f"""NeuroGraph {version}
Static export of {build}
Source package {head}

Extract the archive. In this directory run
python3 -m http.server 8000 --bind 127.0.0.1 --directory app
Open http://127.0.0.1:8000/ in a WebGL 2 browser. Stop with Ctrl+C.
Do not double-click the HTML file. Web workers require a local web server.
The live simulation runs locally. Optional source links require internet.
See Model for assumptions and archived comparisons. See the source package
for reproduction instructions, data restrictions and scientific limitations.
""".encode())
    for path in sorted(Path("out").rglob("*")):
        if path.is_file():
            write(z, base+"/app/"+str(path.relative_to("out")), path.read_bytes())
manifest = dest/"SHA256SUMS"
manifest.write_text("".join(f"{checksum(p)}  {p.name}\n" for p in [source, app, art, paper]))
print(manifest.read_text())
