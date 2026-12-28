"""Arithmetic regression on hand-computed fixtures, plus a replay of the committed audit."""
import csv
import json
import math
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import reconstruct
import scoring as s


def trace(offset, events=0):
    return dict(voltage=[float(offset)]*s.BINS, events=[float(i+1) for i in range(events)])


def command(recorded_events, **models):
    recorded = trace(0, recorded_events)
    return {m: s.command_terms(recorded, trace(*models[m])) for m in s.MODELS}


class Arithmetic(unittest.TestCase):
    def test_command_loss_by_hand(self):
        # 3 mV on half the bins and 4 mV on the other half: sqrt((9+16)/2). Seven missed events: 0.7.
        got = s.command_terms(trace(0, 9), dict(voltage=[3.]*500+[-4.]*500, events=[1., 2.]))
        self.assertAlmostEqual(got['rmse'], math.sqrt(12.5), places=14)
        self.assertEqual((got['count'], got['recorded_events'], got['predicted_events']), (7, 9, 2))
        self.assertAlmostEqual(got['loss'], math.sqrt(12.5)+.7, places=14)

    def test_event_timing_is_not_scored_but_count_is(self):
        recorded = trace(0, 3)
        near = s.command_terms(recorded, dict(voltage=[0.]*1000, events=[1., 2., 3.]))
        far = s.command_terms(recorded, dict(voltage=[0.]*1000, events=[700., 800., 900.]))
        fewer = s.command_terms(recorded, dict(voltage=[0.]*1000, events=[1., 2.]))
        self.assertEqual(near['loss'], far['loss'])
        self.assertAlmostEqual(fewer['loss']-near['loss'], .1, places=15)

    def fixture(self):
        # Donor 1 has one command, donor 2 has three. Pooling commands would weight 1:3.
        one = [command(10, nominal=(9, 10), constrained=(7, 10), lif=(2, 0), wide=(5, 10))]
        two = [command(0, nominal=(8, 0), constrained=(6, 0), lif=(4, 0), wide=(4+k, 0)) for k in (0, 1, 2)]
        return s.donor_means({1: one, 2: two})

    def test_donors_not_commands_have_equal_weight(self):
        totals = s.aggregate(self.fixture())
        self.assertAlmostEqual(totals['lif']['loss'], ((2+1)+4)/2, places=14)
        self.assertAlmostEqual(totals['wide']['loss'], (5+5)/2, places=14)
        self.assertEqual(s.ranking(totals), ['lif', 'wide', 'constrained', 'nominal'])

    def test_margin_is_signed_and_components_sum(self):
        gap = s.margin(s.aggregate(self.fixture()), 'wide')
        self.assertAlmostEqual(gap['voltage_rmse'], 2., places=14)
        self.assertAlmostEqual(gap['spike_count'], -.5, places=14)   # LIF is worse on count
        self.assertAlmostEqual(gap['total'], 1.5, places=14)
        self.assertLess(abs(gap['residual']), 1e-14)

    def test_leave_one_out_can_change_the_winner(self):
        rows = {1: [command(0, nominal=(9, 0), constrained=(8, 0), lif=(1, 0), wide=(7, 0))]}
        rows.update({d: [command(0, nominal=(9, 0), constrained=(8, 0), lif=(3, 0), wide=(2, 0))]
                     for d in (2, 3)})
        folds = {f['omitted']: f for f in s.leave_one_out(s.donor_means(rows))}
        self.assertEqual([folds[d]['winner'] for d in (1, 2, 3)], ['wide', 'lif', 'lif'])
        self.assertAlmostEqual(folds[1]['margin'], 1., places=14)
        self.assertAlmostEqual(folds[1]['wide_minus_lif']['total'], -1., places=14)

    def test_exact_tail_and_strict_margin(self):
        self.assertAlmostEqual(s.upper_tail(12, 16), 2517/65536, places=15)
        rows = {d: [command(0, nominal=(5.5, 0), constrained=(5, 0), lif=(5.5, 0), wide=(6, 0))]
                for d in range(1, 17)}
        got = s.original_test(s.donor_means(rows))
        self.assertEqual((got['lif']['wins'], got['wide']['wins']), (0, 16))   # a 0.5 tie is not a win

    def test_failures_and_bad_traces_stop_the_audit(self):
        with self.assertRaisesRegex(ValueError, 'penalty'):
            s.command_terms(trace(0), dict(failed='voltage'))
        with self.assertRaisesRegex(ValueError, '1000 voltage bins'):
            s.command_terms(trace(0), dict(voltage=[0.]*999, events=[]))


class Archive(unittest.TestCase):
    def test_committed_outputs_regenerate(self):
        files, _ = reconstruct.outputs()
        for name, text in files.items():
            self.assertEqual((reconstruct.HERE/name).read_text(), text, name)

    def test_committed_table_alone_gives_the_margin(self):
        """Redo the last two stages from the CSV with plain division, not the scoring module."""
        with (reconstruct.HERE/'donor_components.csv').open() as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(len(rows), 16*4)
        got = {}
        for column in ('voltage_rmse_mV', 'rate_term_mVeq', 'loss_mVeq'):
            for model in ('lif', 'wide'):
                values = [float(r[column]) for r in rows if r['model'] == model]
                got[column, model] = sum(values)/16
        voltage, rate, loss = [got[c, 'wide']-got[c, 'lif']
                               for c in ('voltage_rmse_mV', 'rate_term_mVeq', 'loss_mVeq')]
        self.assertAlmostEqual(voltage+rate, loss, places=12)
        self.assertGreater(voltage, 0)
        self.assertLess(rate, 0)
        margin = json.loads((reconstruct.HERE/'result.json').read_text())['margin']
        self.assertAlmostEqual(loss, margin['total'], places=12)

    def test_altered_manifest_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            changed = Path(tmp)/'manifest.json'
            changed.write_bytes(reconstruct.MANIFEST.read_bytes()+b' ')
            with mock.patch.object(reconstruct, 'MANIFEST', changed):
                with self.assertRaisesRegex(ValueError, 'manifest mismatch'):
                    reconstruct.load()


if __name__ == '__main__':
    unittest.main()
