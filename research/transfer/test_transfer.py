import unittest
from types import SimpleNamespace

import numpy as np
from study import ARMS, choices, decision, epochs, repeats, roster, seal, validate, D, sha


class Design(unittest.TestCase):
    def test_roster(self):
        self.assertEqual([r['rank'] for r in roster()], list(range(45,55)))
        self.assertEqual(tuple(seal()), ARMS)
        data = dict(lock=sha(D/'LOCK.sha256'),manifest=[dict(**r,excluded='unavailable',sweeps=[])
                                                        for r in roster()],signals=[])
        self.assertFalse(validate(data))
        data['manifest'][0]['donor'] = data['manifest'][1]['donor']
        with self.assertRaises(ValueError):
            validate(data)

    def test_onset(self):
        x = np.zeros(21000)
        x[30:50] = 200
        for i, a in enumerate((75,100,150)):
            x[1000+8000*i:4000+8000*i] = a+np.arange(3000)%10
        self.assertEqual(epochs(x,1000)[0], 17000)
        x[1000:4000] *= 3
        with self.assertRaises(ValueError):
            epochs(x,1000)
        x[1000:4000] = 0
        with self.assertRaises(ValueError):
            epochs(x,1000)

    def test_picks(self):
        group = {'Sweep_'+str(n):dict(aibs_stimulus_name={():b'Noise 2' if n else b'Noise 1'})
                 for n in (9,1,2,0)}
        self.assertEqual(choices(group), [1,2])

    def test_pairs(self):
        def trial(i, x):
            return SimpleNamespace(donor=1,sweep=i,current=np.array([x]),voltage=np.zeros(2),events=[])
        self.assertFalse(repeats([trial(1,4),trial(2,5)])[0]['matched'])
        self.assertIsNone(repeats([trial(1,4),trial(2,4)])[0]['active'])

    def test_gates(self):
        def row(i):
            return dict(donor=i,actual=1,arms={k:dict(active=.6 if k=='constrained' else .2,
                       rmse=12, count=1, mae=5, shifted=.1, excess=.1) for k in ARMS})
        rows = [row(i) for i in range(8)]
        self.assertIsNone(decision(rows[:-1]*2)['passed'])
        self.assertTrue(decision(rows)['passed'])
        for i in (0,1):
            rows[i]['arms']['lif']['active'] = .6
        self.assertFalse(decision(rows)['passed'])
        rows[0]['actual'] = 0
        for a in ARMS:
            rows[0]['arms'][a]['active'] = None
        self.assertIsNone(decision(rows)['passed'])
