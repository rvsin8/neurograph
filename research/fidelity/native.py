"""Source audit, with no fitting or prediction. Only applies to these IVSCC 1.0 files."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

import h5py
import numpy as np

from development_cache import HERE
from cohort import require, PILOT, sha
from independent_check import select_native, native_onset, sources
from inputs import download


def newer(row, path):
    require(sha(path) == row["sha256"] and path.stat().st_size == row["bytes"], "changed NWB")
    with h5py.File(path) as f:
        require(int(f["general/aibs_specimen_id"][()]) == row["specimen"], "specimen")
        require(f["general/subject/species"].asstr()[()] == "Mus musculus", "species")
        require(f["general/aibs_cre_line"].asstr()[()] == "Sst-IRES-Cre", "line")
        meta = f["general/generated_by"].asstr()[:]
        tags = dict(zip(meta[::2],meta[1::2],strict=True))
        require(tags["pipeline"] == "IVSCC" and tags["version"] == row["IVSCC"] == "1.0", "conversion")
        stimuli = f["stimulus/presentation"]
        picks = select_native(stimuli, False)
        noise = sorted(int(k.split("_")[1]) for k,g in stimuli.items()
                       if g["aibs_stimulus_name"].asstr()[()] == "Noise 2")
        if noise:
            picks.append((noise[0],"Noise 2",None,None))
        for pick, s in zip(picks,row["sweeps"],strict=True):
            require(pick == tuple(s[k] for k in ("sweep","family","amplitude","target")), "selection")
            name = "Sweep_"+str(pick[0])
            stim, resp = stimuli[name], f["acquisition/timeseries/"+name]
            rate = s["rate_Hz"]
            for stream, units in ((stim,b"Amps"),(resp,b"Volts")):
                clock = stream["starting_time"]
                require(clock[()] == s["origin_s"] and clock.attrs["rate"] == rate, "alignment")
                require(stream["data"].attrs["unit"] == units, "units")
                require(stream["aibs_stimulus_name"].asstr()[()] == pick[1], "family")
            amps = stim["data"][:].astype(float)*1e12
            volts = resp["data"][:].astype(float)*1e3
            require(volts.shape == amps.shape and rate in (50000,200000), "grid")
            i = native_onset(amps,rate,pick[2])
            require(i == s["onsetIndex"], "stimulus start")
            pre = volts[i-rate//10:i]
            rest = np.median(pre)
            require(rest == s["baseline_mV"] and -100 <= rest <= -35 and pre.std() <= 5, "rest")
            window = volts[i:i+rate]
            require(window.min() >= -150 and window.max() <= 100, "voltage")
            times, next_tick = [], 0
            for j in np.where((volts[i-1:i+rate-1] < -20) & (window >= -20))[0]:
                if j >= next_tick:
                    times.append(1000*int(j)/rate)
                    next_tick = j + rate//500
            for key, arr in (("eventsSHA256",times),
                             ("deltaVSHA256",(window-rest).reshape(1000,-1).mean(axis=1)),
                             ("currentSHA256",amps[i:i+rate].reshape(10000,-1).mean(axis=1))):
                require(hashlib.sha256(np.asarray(arr,dtype="<f8").tobytes()).hexdigest() == s[key], key)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    parser.add_argument("--original", action="store_true")
    args = parser.parse_args()
    if args.original:
        for part in ("development","test"):
            for r in json.loads((PILOT/f"results/{part}.json").read_text()):
                download(r,args.cache)
        sources(args.cache)
    else:
        records = json.loads(gzip.decompress((HERE/"signals.json.gz").read_bytes()))["manifest"]
        for r in records:
            newer(r, download(r, args.cache))
            print(r["donor"], r["file"], len(r["sweeps"]), "verified", flush=True)
        print(len(records), "source files,", sum(len(r["sweeps"]) for r in records), "sweeps verified")
