"""Read-only replication of the two frozen Allen studies. This is an automated check."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile

KIT = Path(__file__).resolve().parent
BASE = "5287ee0fa3f7949df34c42ebfff9d1b2e30dd51a"
MANIFEST = "a8da7ae649bf5492273eb76fcbf2c9ea0b4df679c3b6a8bde4f45c63470eb8c7"
CHECKOUT_CONFIG = "88fd4226c1f2df81c045347787a7fa115f80317cb9618317405c0be00253e2a9"
RUNTIMES = {"reference": ("3.12.14", "v24.22.3"), "alternate": ("3.12.16", "v24.24.0")}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def verify_source(root):
    manifest = KIT / "frozen.sha256"
    require(digest(manifest) == MANIFEST, "frozen.sha256 changed")
    expected = {n: h for h, n in (s.split("  ", 1) for s in manifest.read_text().splitlines())}
    require(len(expected) == 411, "incomplete manifest")
    if (root / ".git").exists():
        head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
        require(head == BASE, f"wrong Git HEAD {head}")
    # An unexpected Python module could shadow a frozen import. Reject extras too.
    for p in root.rglob("*"):
        name = p.relative_to(root)
        if name.parts[0] == ".git" or name.parts[:2] == ("research", "replication"):
            continue
        require(not p.is_symlink() and (p.is_dir() or str(name) in expected), f"unexpected {name}")
    config = "archive"
    for name, want in expected.items():
        p = root / name
        require(p.is_file(), f"missing {name}")
        got = digest(p)
        # Git archive substitutes the revision in this one non-scientific file.
        if name == "next.config.ts" and got == CHECKOUT_CONFIG:
            config = "checkout"
        else:
            require(want == got, f"SHA256 mismatch {name} expected {want} observed {got}")
    return {"files": len(expected), "config": config, "manifest_sha256": MANIFEST}


def runtime(profile, info):
    info.update(system=platform.system(), machine=platform.machine(),
                implementation=platform.python_implementation(), python=platform.python_version(),
                node=subprocess.check_output(["node", "--version"], text=True).strip())
    require((info["system"], info["machine"], info["implementation"]) == ("Linux", "x86_64", "CPython"),
            "requires Linux x86_64 CPython")
    require((info["python"], info["node"]) == RUNTIMES[profile], f"expected {profile} {RUNTIMES[profile]}")
    import numpy
    import h5py
    info.update(numpy=numpy.__version__, h5py=h5py.__version__, hdf5=h5py.version.hdf5_version)
    require((info["numpy"], info["h5py"]) == ("2.5.5", "3.16.0"), "check pinned requirements")


def run(args, root, out, receipt, log):
    def record(line):
        print(line, flush=True)
        print(line, file=log, flush=True)

    record(f"Frozen Allen studies {BASE} | automated replay only")
    receipt["source"] = verify_source(root)
    record("Verified 411 frozen files before replay")
    # Reproduction scripts invoke 'python'. Use this same environment in every stage.
    os.environ.update(PATH=str(Path(sys.executable).parent) + os.pathsep + os.environ["PATH"],
                      PYTHONDONTWRITEBYTECODE="1", OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1")
    for k in ("BASH_ENV", "NODE_OPTIONS", "PYTHONOPTIMIZE", "PYTHONINSPECT"):
        os.environ.pop(k, None)
    require(Path(shutil.which("python") or "").samefile(sys.executable), "activate the Python environment")
    runtime(args.runtime, receipt["environment"])
    record(json.dumps(receipt["environment"], sort_keys=True))

    def stage(name, mode, markers):
        cmd = ["bash", f"research/{name}/reproduce.sh", mode]
        record("$ " + " ".join(cmd))
        step = dict(command=cmd, started_utc=now())
        receipt["stages"].append(step)
        p = subprocess.run(cmd, cwd=root, stderr=subprocess.STDOUT, stdout=subprocess.PIPE, text=True)
        record(p.stdout.rstrip())
        step.update(exit_code=p.returncode, finished_utc=now())
        require(p.returncode == 0, f"{name}/{mode} failed with exit {p.returncode}")
        for marker in markers:
            require(marker in p.stdout, f"missing {name}/{mode} result {marker!r}")
        step["verified"] = True

    stage("pilot", "check", ["Ran 21 tests", "All 456 per-command model and control records agree.",
                              "Primary joint superiority: False", "304 locked model and 13 reversed-drive"])
    stage("fidelity", "check", ["Ran 6 tests", "Joint test False complete", "Count MAE lower bound 125/12."])
    old = json.loads((root / "research/pilot/results/report.json").read_text())["primary"]
    results = json.loads((root / "research/fidelity/result.json").read_text())
    second = results["steps"]
    check = json.loads((root / "research/fidelity/check.json").read_text())
    require(old["superiority"] is False and (old["n"], old["commands"]) == (16, 63), "first study changed")
    require(second["passed"] is False and (second["n"], second["active"], second["commands"]) == (16, 14, 60)
            and not any(second["gates"].values()) and check["predictions"] == 532
            and check["bound"] == "125/12" and results["noise"]["timing_interpretable"] is False,
            "second study changed")
    receipt["replayed"] = {
        "NG-Allen-1": {k: old[k] for k in ("n", "commands", "gates", "superiority")},
        "NG-Allen-2": {k: second[k] for k in ("n", "commands", "active", "gates", "passed")},
        "retrospective_count_mae_floor": check["bound"],
        "noise_2_active_donors": results["noise"]["active"],
    }
    if args.raw:
        cache = args.raw.resolve()
        require(not cache.is_relative_to(root) and not cache.is_relative_to(out),
                "use a separate NWB directory outside source and receipt")
        os.environ["NWB_CACHE"] = str(cache)
        stage("fidelity", "native", ["16 source files, 76 sweeps verified", "All 121 sweeps in 28 cached NWBs"])
        receipt["native"] = "44 NWBs, 197 sweeps matched"
    require(verify_source(root) == receipt["source"], "source drift")
    record("Verified frozen files after replay. Both joint claims failed.")
    receipt["status"] = "MATCH"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=KIT.parents[1], help="frozen project root")
    parser.add_argument("--runtime", choices=RUNTIMES, default="reference")
    parser.add_argument("--out", type=Path, help="new directory outside project, default unique sibling")
    parser.add_argument("--raw", type=Path, metavar="NWB_CACHE", help="opt in to native downloads and checks")
    args = parser.parse_args()
    root = args.source.resolve()
    if not root.is_dir():
        parser.error("missing source directory")
    if args.out:
        out = args.out.resolve()
        if out.is_relative_to(root) or out.exists():
            parser.error("--out must be new and outside the frozen tree")
        out.mkdir(parents=True)
    else:
        out = Path(tempfile.mkdtemp(prefix="allen-receipt-", dir=root.parent))
    print(f"Receipt directory {out}", flush=True)
    receipt = dict(status="INCOMPLETE", started_utc=now(), frozen_commit=BASE, runtime=args.runtime,
                   environment={}, runner_sha256=digest(Path(__file__)), stages=[],
                   native="requested, incomplete" if args.raw else "not requested",
                   human_review="unassessed", fitting="not performed")
    with (out / "run.log").open("x") as log:
        try:
            run(args, root, out, receipt, log)
        except (Exception, KeyboardInterrupt) as err:
            receipt["error"] = f"{type(err).__name__} {err}"
            print(receipt["error"], file=log)
            print(receipt["error"], file=sys.stderr)
    receipt.update(finished_utc=now(), log_sha256=digest(out / "run.log"))
    (out / "receipt.json").write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n")
    (out / "SHA256SUMS").write_text("".join(f"{digest(out / n)}  {n}\n" for n in ("run.log", "receipt.json")))
    print(receipt["status"])
    return int(receipt["status"] != "MATCH")


if __name__ == "__main__":
    sys.exit(main())
