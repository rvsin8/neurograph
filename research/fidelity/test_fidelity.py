import gzip
import json
import unittest
from copy import deepcopy
from fractions import Fraction

import numpy as np

from acquire import verify, roster, choices
from development_cache import HERE, manifest
from evaluate_joint import f1, summarize, validate
from inputs import detect, onset
from scalar import predict, coincidence
from train import criterion
from verify import bound


class TestDesign(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads(gzip.decompress((HERE/"signals.json.gz").read_bytes()))
        cls.models = verify()

    def test_split_and_budget(self):
        self.assertEqual(len(roster()), 16)
        self.assertEqual(len(validate(self.data)), 76)
        dev = {str(r["donor"]) for r in manifest()}
        for file in (HERE/"fit.json.gz", HERE.parent/"pilot/results/fit.json"):
            raw = file.read_bytes()
            ledger = json.loads(gzip.decompress(raw) if file.suffix==".gz" else raw)
            self.assertEqual(set(sum(ledger["donors"].values(),[])), dev)
            for arm in ledger["arms"].values():
                self.assertEqual(len(arm["proposals"]),128)
                self.assertEqual(sum("validation" in r for r in arm["proposals"]),8)
                for row in arm["proposals"]:
                    for split in ("train","validation"):
                        if split in row:
                            self.assertEqual(set(row[split]["donors"]),set(ledger["donors"][split]))

    def test_reject_corruption(self):
        for key in ("donor","file","sha256"):
            bad = deepcopy(self.data)
            bad["manifest"][0][key] = bad["manifest"][1][key]
            with self.assertRaises(ValueError):
                validate(bad)
        for field in ("current","voltage","events"):
            bad = deepcopy(self.data)
            bad["signals"][0][field].append(1.)
            with self.assertRaises(ValueError):
                validate(bad)

    def test_clock_and_detector(self):
        x = np.zeros(14000)
        x[2000:12000] = 150
        self.assertEqual(onset(x,10000,150), 2000)
        v = np.full(14000,-60.)
        v[[2000,2019,2021,11999,12000]] = 0
        self.assertEqual(detect(v,2000,10000),[0.,2.1,999.9])
        x[1999] = 1
        with self.assertRaises(ValueError):
            onset(x,10000,150)

    def test_noise_selection(self):
        stimuli = {"Sweep_"+str(i): {"aibs_stimulus_name":np.array(label)}
                   for i,label in ((1,b"Noise 1"),(20,b"Noise 2"),(3,b"Noise 2"))}
        self.assertEqual(choices(stimuli)[0]["sweep"],3)

    def test_silence_and_one_to_one(self):
        for actual,predicted,expected in [([],[],1),([1],[],0),([10,11],[15],2/3),
                                          ([10],[15.1],0),([5,9],[.1,6],1)]:
            self.assertEqual(f1(actual,predicted,5),expected)
            self.assertEqual(coincidence(actual,predicted),expected)
        self.assertEqual(criterion(dict(rmse=4, rateMAE=2, f1=.5)),11.)
        self.assertEqual(criterion(dict(failure="voltage")),1000.)
        self.assertIn("insufficient",summarize([],self.models,True)["status"])

    def test_state_and_bounds(self):
        for p in self.models.values():
            self.assertEqual(predict(p,[0.]*10000),([0.]*1000,[]))
            with self.assertRaises(ValueError):
                predict(p,[float("nan")]*10000)
        batch = [dict(current=[1.],events=[0]*n,donor=i) for i,n in ((1,0),(2,10),(2,20))]
        self.assertEqual(Fraction(bound(batch)["bound"]),Fraction(15,2))
        batch[0]["current"] = [2.]
        self.assertEqual(Fraction(bound(batch)["bound"]),Fraction(5,2))


if __name__ == "__main__":
    unittest.main()
