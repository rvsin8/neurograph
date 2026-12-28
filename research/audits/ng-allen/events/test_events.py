"""LIF spikes exist only as reset flags. No voltage rule can recover them."""
import unittest

import audit


class TestResetFlags(unittest.TestCase):
    def test_flags_are_invisible_in_voltage(self):
        manifest, lif, archive = audit.inputs()
        threshold = audit.REST+lif['theta']
        self.assertLess(threshold, audit.CROSSING)
        flags = 0
        for c in manifest['commands']:
            trace = archive[c['donor']][c['row']]
            times, _, peaks = audit.simulate_lif(trace['drive'], lif)
            self.assertEqual(times, trace['predictions']['lif']['events'])
            volts = [audit.REST+x for x in trace['predictions']['lif']['voltage']]
            # Neither the recorded-event rule nor the model's own threshold sees a spike.
            self.assertEqual(audit.crossings(volts), 0)
            self.assertEqual(audit.crossings(volts, threshold), 0)
            # Even before reset, at the native 0.1 ms step, no state reaches -20 mV.
            self.assertTrue(all(audit.REST+v < audit.CROSSING for v in peaks))
            flags += len(times)
        self.assertGreater(flags, 0)


if __name__ == '__main__':
    unittest.main()
