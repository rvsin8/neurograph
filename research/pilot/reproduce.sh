#!/usr/bin/env bash
# Python 3.12.14 with research/full.txt, Node version from .nvmrc.
set -euo pipefail
cd "$(dirname "$0")/../.."
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
case "${1:-check}" in
  check)
    python -m unittest discover -s research/pilot -v
    python research/pilot/export.py --check
    python research/pilot/independent_check.py
    python research/pilot/replay_models.py
    ;;
  raw)
    : "${PILOT_CACHE:?Set PILOT_CACHE to an absolute NWB cache directory outside the repository.}"
    python research/pilot/fit.py "$PILOT_CACHE" --replay
    python research/pilot/evaluate.py "$PILOT_CACHE" --replay
    python research/pilot/independent_check.py "$PILOT_CACHE"
    ;;
  render)
    python research/pilot/export.py
    python research/pilot/figures.py
    python research/pilot/paper.py
    ;;
  *) echo 'Modes: check (offline), raw (NWB), render (exports and manuscript)' >&2; exit 2 ;;
esac
