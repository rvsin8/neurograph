#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
d=research/transfer
sha256sum --quiet -c "$d/LOCK.sha256"
sha256sum --quiet -c "$d/SHA256SUMS"
python -m unittest discover -s "$d" -v
python "$d/study.py"
python "$d/recount.py" | diff -u "$d/check.json" -
python "$d/render.py" | diff -u public/transfer.html -
echo "Verified NG-Allen-3. Eight active donors, 64 predictions, joint test failed."
