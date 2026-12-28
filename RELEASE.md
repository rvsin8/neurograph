# NeuroGraph 0.2 · NG-Allen-1 review materials

This review branch extends the existing 0.2.0-rc.1 application with a
read-only held-out trace inspector and a separate [research package](research/pilot/README.md).
The [pilot manuscript](research/pilot/NeuroGraph-Donor-Study.pdf) accompanies
the original report. The application version and RC1 tag are unchanged.
No merge, production release or deployment was made. The branch has a
[checkpoint map](research/pilot/COMMANDS.md) and [source manifest](research/pilot/SHA256SUMS).
Use `python research/pilot/package.py /tmp/NG-Allen-1-release` from a clean
Git checkout after a production build to recreate these review materials.
When rebuilding from a new Git archive, use the revision embedded in
next.config.ts and serve the output locally. The RC1 packaging script
below describes that original distribution only.

## Original 0.2.0-rc.1 notes

Review candidate for the existing browser lab. Do not interpret the version as independent scientific approval.

## Included

- Production app at 3b1f956. The versioned source also includes the later standalone NEST delta benchmark, manuscript and verification records. The calibration LIF is not part of the app bundle.
- A 40 µm structural projection with SVG export, original directed connectivity grid, a test-arm spike heatmap and separate archived research tables. View the [section](docs/screenshots/section.jpg) and [map](docs/screenshots/population-map.jpg).
- Four default teaching predictions, precise measurement windows, revision metadata in the run JSON and two appended columns in sweep CSV files. Consumers using fixed CSV column counts should adjust. The snapshot contact IDs and fired-cell buffer are now Uint32Array.
- A geometry-independent engine interface, typed dynamic queue, solver benchmarks, processed study outputs, analysis sources, figures, report and reviewer instructions.

## Install and verify

Extract the app ZIP. Follow START.txt to serve the local static files, or build the source with npm ci and npm run build. See [research state](RESEARCH_STATE.md) for commands and [limits](LIMITATIONS.md) for scientific scope. No Python packages are needed to use the static lab.

Run `sha256sum -c SHA256SUMS` beside the distributed files to check their integrity. To rebuild the archive in a clean Git clone with Python 3.12 and a current production export, run `python research/package.py /tmp/neurograph-package`. When packaging the original prebuilt app from this candidate, pass 3b1f956 as a second argument to identify its source. Git archives substitute the originating revision into next.config.ts. Use the Git bundle for commit history.

Timing, screenshot pixels and build artifacts can vary by host. Compare gate outcomes and measurements, not bundle bytes across platforms. No raw Allen recording is redistributed. Consult the underlying project and data terms before redistribution.
