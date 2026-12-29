#!/usr/bin/env bash
# Offline by default. Run from any directory in a clean checkout.
set -euo pipefail
cd "$(dirname "$0")/../.."
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
d=research/fidelity
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
case "${1:-check}" in
  check)
    sha256sum --check --quiet "$d/SHA256SUMS"
    # Retain the historical manifest without pretending old UI bytes are current.
    grep -E '  (public/pilot/|research/pilot/|src/ui/heldout/|src/sim/|research/results/|docs/validation/)' research/pilot/SHA256SUMS | sha256sum --check --quiet -
    python -m unittest discover -s "$d" -v
    python "$d/audit_archive.py" > "$tmp/archive.json"
    diff -u "$d/archive.json" "$tmp/archive.json"
    python "$d/evaluate_joint.py" "$d/signals.json.gz" --check
    python "$d/verify.py" > "$tmp/check.json"
    diff -u "$d/check.json" "$tmp/check.json"
    echo 'Verified old and new cohorts. Joint fidelity failed. Count MAE lower bound 125/12.'
    ;;
  render)
    python "$d/render.py"
    sha256sum --check --quiet "$d/SHA256SUMS"
    ;;
  development)
    : "${NWB_CACHE:?Set NWB_CACHE to a directory outside the repository}"
    python "$d/development_cache.py" "$NWB_CACHE" "$tmp/development.json.gz"
    python "$d/train.py" "$tmp/development.json.gz" --replay
    ;;
  native)
    : "${NWB_CACHE:?Set NWB_CACHE to a directory outside the repository}"
    python "$d/native.py" "$NWB_CACHE"
    python "$d/native.py" "$NWB_CACHE" --original
    ;;
  m1)
    : "${M1_ARCHIVE:?Set M1_ARCHIVE to the private original ZIP path}"
    python "$d/recount_m1.py" "$M1_ARCHIVE" > "$tmp/m1.json"
    diff -u "$d/m1.json" "$tmp/m1.json"
    ;;
  *) echo 'Use check, render, development, native or m1.' >&2; exit 2 ;;
esac
