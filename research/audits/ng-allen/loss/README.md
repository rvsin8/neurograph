# NG-Allen-1 · why fitted LIF has the lowest loss

**Fitted LIF ranks first because its voltage error is smallest. It has the
largest spike-count error of the four models, so the ranking is not evidence
of spike fidelity.**

~~~sh
python3 research/audits/ng-allen/loss/reconstruct.py --check
~~~

Run from the repository root. Python 3 standard library only. The arithmetic
tests are in `test_loss.py`, run the same way. Add `--donor 322489543` to the
first script to see every step for one donor.

## The score

Paths are relative to `research/pilot`.

|Stage|Calculation|Source|
|---|---|---|
|Voltage|RMSE in mV over 1,000 paired 1 ms bins. Recorded bins subtract the median of the preceding 100 ms, model bins subtract the model's rest. No masking or alignment.|PROTOCOL.md 100–106, metrics.py 33–35|
|Spike count|\|predicted − recorded events\| in the 1 s window, so Hz|metrics.py 36–40|
|Command loss|voltage RMSE + 0.10 mV/Hz × count error|PROTOCOL.md 26–27, metrics.py 40|
|Donor|unweighted mean over its Long Square commands|metrics.py 53–69|
|Model|unweighted mean over 16 donors|metrics.py 72–80, 110|

Nothing is normalized. The 13 Noise 1 commands and the zero, shifted and
reversed controls are outside this ranking. A failed simulation would score
1,000, but none failed. The square root is the only nonlinear step that
matters for the split below: from the command loss onward everything is a
plain average, so the two components add up exactly.

**Spike count enters directly**, at a low weight: missing 10 spikes costs as
much as 1 mV of RMSE. **Spike timing does not enter directly.** Spikes also
shape the recorded voltage, so count and timing can affect RMSE, but the
square root gives no unique share of RMSE to spikes. None is claimed here.

## Ranking and margin

|Rank|Model|Loss|Voltage RMSE|0.1 × count error|Count error, Hz|
|---:|---|---:|---:|---:|---:|
|1|Fitted LIF|11.0689|9.6549|1.4141|14.14|
|2|Wide LTS|12.6198|11.2781|1.3417|13.42|
|3|Constrained LTS|15.5212|14.3144|1.2068|12.07|
|4|Original LTS|18.3304|17.1429|1.1875|11.88|

Margin is wide LTS minus fitted LIF, so positive favors LIF:

    +1.5508 = +1.6232 voltage − 0.0724 spike count   (mV-equivalent)

Voltage supplies more than the whole margin and spike count takes a little
back. Ordering the models by count error exactly reverses the loss ranking.
Fitted LIF emits 54 events on commands with 919 recorded ones.

Three results that should not be merged:

- **Aggregate rank:** fitted LIF is first. This is descriptive.
- **Per-donor:** LIF has the lowest loss in 15 of 16 donors. Wide LTS has it
  in donor 476487153, which has no recorded spikes. LIF's count error is
  larger than wide LTS's in 12 donors and smaller in 4.
- **Original superiority test:** it asked whether *constrained* LTS beats each
  comparator by more than 0.5. It won 16 of 16 against original LTS, 0 of 16
  against LIF and 0 of 16 against wide LTS, so it failed. It never tested LIF
  against wide LTS.

## Leave one donor out

With the original weights, all 16 runs keep the same order of all four models.
The LIF margin runs from 1.4129 (without 481097234) to 1.6759 (without
476487153). The ranking is broad: the largest single donor supplies 15% of the
margin. The size of the gap still varies, from −0.33 to +3.62 per donor.

## One donor worked through

Donor 322489543, the review trace fixed in advance by the audit protocol.

|Command|Recorded spikes|LIF loss|Wide LTS loss|
|---|---:|---|---|
|−70 pA|0|1.1790 + 0.1×0 = 1.1790|4.2689 + 0.1×0 = 4.2689|
|+70 pA|0|1.1925 + 0.1×0 = 1.1925|2.7125 + 0.1×0 = 2.7125|
|+150 pA|1|5.3531 + 0.1×1 = 5.4531|7.8952 + 0.1×0 = 7.8952|
|+230 pA|12|14.4221 + 0.1×6 = 15.0221|12.0425 + 0.1×4 = 12.4425|
|**Mean**||**5.7117**|**6.8298**|

LIF misses the only spike at +150 pA and still wins that command by 2.44.

## Agreement and trust

Every command, donor and model score matches the published value to within
4e-15, against a frozen tolerance of 1e-9. Counts match exactly.

- **Had to be trusted:** the recorded 1 ms voltage bins and recorded event
  times. Their hashes match `results/test.json`, but the source NWB files are
  not in the repository, so extraction was not repeated.
- **Checked separately:** `research/pilot/replay_models.py` regenerated all 304
  archived model predictions exactly from the frozen parameters and 0.1 ms
  drive (Node 22.24.0, the repository pins 24.22.3). That uses the production
  simulator, which this audit did not reimplement.
- **Manifest:** commit `c279ab89af6a721318e23176c16ac40149dc5a9f`, SHA-256
  `ca8f31e78f0c47c0106dc453f2c2f251528f55b4a23a79311999ef574859405b`. The audit
  request contained unfilled placeholders for both. The hash was therefore
  compared with the value pinned in `manifest/validate.py` at the same commit,
  which shows internal consistency but is not an outside confirmation.
- **Not blind:** the published means in the pilot README were seen before this
  calculation. The code opens published scores only after computing its own.

## What this does not show

The split explains the score, not the neuron. It cannot say why fitted LIF
fires so little, whether that comes from its parameters, its fitting objective
or its lack of a spike waveform, or whether its small voltage error reflects
better subthreshold dynamics.

## Files

`donor_components.csv` has one row per donor and model with both components,
the published loss and signed differences from LIF. `result.json` holds the
totals, margins, all 16 leave-one-out runs and the original test.
