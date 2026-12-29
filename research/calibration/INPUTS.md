# Input correction before extracting responses

The original [plan](PLAN.md) mistakenly identified the compressed **search ledger** `research/fidelity/fit.json.gz` as the signal cache. Its top-level keys are arms, donors and nominal. It does not contain the needed trials. Preserve that mistake in the dated plan.

Recover exactly the 45 signals specified there using the existing [development extractor](../fidelity/development_cache.py) and the [same frozen manifest](../pilot/results/development.json), SHA-256 `d9c0a8ec587945b050821e7ede80e53225a7e941af4eb470520da9622f67a497`. This checks original NWB and extracted command, voltage and event hashes against the original study. No change to donors, data selection, fitting, targets, controls or decision. Stop on drift or missing data. No raw NWBs will be committed. [Allen data notice](../fidelity/NOTICE.md).
