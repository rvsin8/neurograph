#!/usr/bin/env bash
# From a clean checkout at the project root. Regenerates files in research/results.
set -euo pipefail
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
out=research/results
mkdir -p "$out"
case "${1:-quick}" in
  quick)
    python research/reference.py | tee "$out/reference.json"
    python research/currents.py | tee "$out/currents.json"
    ;;
  passive)
    python research/passive.py
    cat "$out/passive.json"
    ;;
  timing) python research/timing.py ;;
  network)
    node scripts/brian2/export.ts "$tmp" 7 10
    (cd "$tmp" && sha256sum -c -) < "$out/network-inputs.sha256"
    python scripts/brian2/compare.py "$tmp" "$out/network.json"
    python research/gate.py
    ;;
  study)
    if [[ -z "${ALLEN_NWB:-}" ]]; then
      ALLEN_NWB=$tmp/491202878.nwb
      curl --fail --location --retry 2 --max-time 300 https://api.brain-map.org/api/v2/well_known_file_download/491202878 -o "$ALLEN_NWB"
    fi
    node research/study.ts > "$out/pairs.json"
    python research/analyze.py "$ALLEN_NWB" | tee "$out/study.json"
    ;;
  transfer) python research/transfer.py "${ALLEN_DIR:-$tmp}" | tee "$out/transfer.json" ;;
  replicate) python research/replicate.py ;;
  scale)
    for n in 94 100 1000 10000 100000; do
      node research/scale.ts "$n" | tee "$out/scale-$n.json"
    done
    ;;
  verify) python research/gate.py && python research/check_results.py ;;
  figures) python research/figures.py && python research/paper.py ;;
  all)
    for stage in quick passive timing network study transfer replicate scale verify figures; do
      bash research/reproduce.sh "$stage"
    done
    ;;
  *) echo 'Use quick, passive, timing, network, study, transfer, replicate, scale, verify, figures or all' >&2; exit 2 ;;
esac
