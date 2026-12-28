"""Small deterministic controls only. No downloads, fits or held-out evaluation."""
import json
import unittest
from copy import deepcopy
from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory

import h5py
import numpy as np

from cohort import PILOT, EXCLUDED, power, validate
from development import DEVELOPMENT, get_development
from evaluate import NOISE, STEP, ZERO, eligible_test, score_records
from fit import check_partition, rank
from independent_check import native_onset, select_native
from inputs import (Trial, cohort, detect, extract, onset, select, signal_sha,
                    validate_manifest, values)
from metrics import by_donor, component_difference, interval, matches, paired, score, summarize
from models import (ANCHOR, ARMS, COMPARATORS, MODELS, candidates, design,
                    parameters, plausibility, reflect, simulate, unit, validate_trace)


class Separation(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((PILOT/'cohort.json').read_text())
        self.dev = json.loads((PILOT/'results/development.json').read_text())

    def test_frozen_split_disjoint_and_rc1_blocked(self):
        rows = cohort()
        self.assertEqual(len(rows), len({r['donor'] for r in rows}))
        self.assertEqual(len(EXCLUDED), 6)
        self.assertTrue(EXCLUDED.isdisjoint([r['donor'] for r in rows]))
        self.assertEqual([sum(r['split'] == key for r in rows)
                          for key in (*DEVELOPMENT, 'test')], [8, 4, 16])
        validate_manifest(self.dev, DEVELOPMENT)

    def test_reject_reordered_roles_or_overlap(self):
        for field in ('donor', 'specimen', 'file', 'split'):
            bad = deepcopy(self.data)
            bad['selected'][-1][field] = bad['selected'][0][field]
            with self.assertRaises(ValueError):
                validate(bad)
        self.data['pool'][0]['donor'] = 312883165
        with self.assertRaisesRegex(ValueError, 'RC1 donor'):
            validate(self.data)

    def test_reject_file_sweep_and_response_reuse(self):
        for field in ['sha256', 'sweep', 'deltaVSHA256', 'family', 'file']:
            bad = deepcopy(self.dev)
            if field in ('sha256', 'file'):
                bad[-1][field] = bad[0][field]
            elif field == 'sweep':
                bad[0]['sweeps'].append(bad[0]['sweeps'][0])
            elif field == 'family':
                bad[0]['sweeps'][0]['family'] = NOISE
            else:
                bad[-1]['sweeps'][0][field] = bad[0]['sweeps'][0][field]
            with self.assertRaises(ValueError):
                validate_manifest(bad, DEVELOPMENT)

    def test_reject_mutated_response_and_labels(self):
        t = Trial('train', 1, 2, STEP, 1, 20, np.ones(10000), np.zeros(1000), [5])
        known = [dict(split='train', donor=1, specimen=2, sweeps=[
            dict(sweep=1, family=STEP, amplitude=20, currentSHA256=signal_sha(t.current),
                 deltaVSHA256=signal_sha(t.voltage), eventsSHA256=signal_sha(t.events))])]
        check_partition([t], known, 'train')
        for changed in (replace(t, split='test'), replace(t, events=[10]), replace(t, donor=3),
                        replace(t, current=-t.current), replace(t, voltage=t.voltage+1)):
            with self.assertRaises(ValueError):
                check_partition([changed], known, 'train')

    def test_prelock_cache_guard(self):
        with TemporaryDirectory() as tmp:
            (Path(tmp)/f"{cohort()[-1]['file']}.nwb").touch()
            with self.assertRaisesRegex(ValueError, 'test files present'):
                get_development(Path(tmp), first_run=True)


class SyntheticIngestion(unittest.TestCase):
    def setUp(self):
        self.f = h5py.File('fixture.h5', 'w', driver='core', backing_store=False)
        self.addCleanup(self.f.close)
        self.a = self.f.create_group('stimulus/presentation/Sweep_5')
        self.v = self.f.create_group('acquisition/timeseries/Sweep_5')
        self.a['aibs_stimulus_amplitude_pa'] = 70.
        command = np.r_[np.zeros(2000), np.full(10000, 70.), np.zeros(100)] * 1.e-12
        voltage = np.full(len(command), -.07)
        voltage[2000:12000] = -.065
        voltage[3000] = .01
        for g, data, unitname in [(self.a, command, 'Amps'), (self.v, voltage, 'Volts')]:
            g['aibs_stimulus_name'] = 'Long Square'
            g['starting_time'] = 0.
            g['starting_time'].attrs['rate'] = 10000.
            g['data'] = data
            g['data'].attrs['unit'] = unitname
            g['data'].attrs['conversion'] = 2.
        self.row = dict(split='test', donor=1, specimen=2)
        self.pick, = select(self.f['stimulus/presentation'], False)

    def test_units_boxcars_baseline_and_bin_edges(self):
        trial, entry = extract(self.f, self.row, self.pick, (1, 0))
        self.assertEqual(entry['onsetIndex'], 2000)
        self.assertTrue(np.allclose(trial.current, 70))
        self.assertEqual(trial.events, [100.])
        self.assertEqual(trial.voltage[0], 5)
        self.assertEqual(trial.voltage[100], 12.5)
        self.assertAlmostEqual(values(self.a, 'Amps', (1, 1))[2000], 140.)
        with self.assertRaises(ValueError):
            values(self.a, 'Volts', (1, 0))

    def test_no_response_dependent_substitution_or_bad_time(self):
        self.v['starting_time'][()] = .1
        with self.assertRaisesRegex(ValueError, 'time mismatch'):
            extract(self.f, self.row, self.pick, (1, 0))
        self.a['aibs_stimulus_amplitude_pa'][()] = 65
        for i, amplitude, family in [(8, 75, STEP), (1, 30, NOISE), (7, 50, NOISE)]:
            g = self.f.create_group(f'stimulus/presentation/Sweep_{i}')
            g['aibs_stimulus_amplitude_pa'] = amplitude
            g['aibs_stimulus_name'] = family
        self.assertEqual([p['sweep'] for p in select(self.f['stimulus/presentation'], False)], [5])
        self.assertEqual([p['sweep'] for p in select(self.f['stimulus/presentation'], True)], [5, 1])

    def test_noise_skips_prepulse_and_requires_clean_baseline(self):
        x = np.zeros(24000)
        x[100:110] = 50
        x[5200:15200] = np.arange(10000)%20 + 1
        self.assertEqual(onset(x, 10000, None), 5200)
        x[4900] = 3  # baseline contamination before onset search starts
        with self.assertRaisesRegex(ValueError, 'holding current'):
            onset(x, 10000, None)

    def test_spikes_in_window_only_and_dead_time(self):
        v = np.full(11000, -65.)
        v[[500, 510, 520, 10499, 10500]] = 20.
        self.assertEqual(detect(v, 500, 10000), [0., 2., 999.9])

    def test_independent_native_selection_includes_ties_and_missing_bands(self):
        self.a['aibs_stimulus_amplitude_pa'][()] = 74.5
        for i, amp, family in [(10, 66, STEP), (8, -130, STEP), (4, 190, STEP),
                                (7, 281, STEP), (15, 20, NOISE), (9, 22, NOISE)]:
            entry = self.f.create_group(f'stimulus/presentation/Sweep_{i}')
            entry['aibs_stimulus_amplitude_pa'] = amp
            entry['aibs_stimulus_name'] = family
        chosen = [(8, STEP, -130, -70), (5, STEP, 74, 70), (4, STEP, 190, 230)]
        self.assertEqual(select_native(self.f['stimulus/presentation'], False), chosen)
        self.assertEqual(select_native(self.f['stimulus/presentation'], True),
                         [*chosen, (9, NOISE, None, None)])

    def test_independent_native_onsets_reject_short_steps_and_contamination(self):
        x = np.zeros(18000)
        x[10:15] = x[5300:15300] = -70
        self.assertEqual(native_onset(x, 10000, -70), 5300)
        with self.assertRaisesRegex(ValueError, 'step length'):
            native_onset(x[:15000], 10000, -70)
        x[5300:15300] += np.arange(10000) % 8
        self.assertEqual(native_onset(x, 10000, None), 5300)
        x[4950] = 200
        with self.assertRaisesRegex(ValueError, 'holding current'):
            native_onset(x, 10000, None)


class Design(unittest.TestCase):
    def test_shared_budget_and_seeded_latin_bins(self):
        x, y = design()
        for col in x.T:
            np.testing.assert_array_equal(sorted(np.floor(col*95)), np.arange(95))
        for arm in ARMS:
            grid = candidates(arm)
            self.assertEqual(grid, candidates(arm))
            self.assertEqual((len(grid), len(candidates(arm, grid[0]))), (96, 32))
            expected = reflect(unit(arm, grid[2])+y)
            self.assertEqual(candidates(arm, grid[2]), [parameters(arm, p) for p in expected])
            for model in grid:
                xyz = unit(arm, model)
                self.assertTrue(np.all((xyz >= 0) & (xyz <= 1)))
        self.assertEqual(plausibility(ANCHOR)['outsideBox'], [])
        self.assertEqual(plausibility(ANCHOR)['k_nS_per_mV'], 1)

    def test_command_only_roundtrip_and_repeatability(self):
        probes = [np.zeros(10000), np.full(10000, 150.)]
        a, b = list(simulate([ANCHOR, ANCHOR], probes))
        self.assertEqual(a, b)
        self.assertEqual(a[0], ZERO)
        self.assertGreater(len(a[1]['events']), 0)

    def test_shortlist_uses_training_only(self):
        candidates_ = [dict(id=i, train={'loss': i//2}, validation={'loss': 9-i}) for i in range(10)]
        best = rank(rank(candidates_[::-1], 'train')[:8], 'validation')[0]
        self.assertEqual(best['id'], 7)


class Inference(unittest.TestCase):
    def test_one_to_one_matching_and_failure(self):
        self.assertEqual(matches([10, 13, 32], [15, 27]), 2)
        self.assertEqual(matches([5], [0, 10]), 1)
        self.assertEqual(matches([5], [10.01]), 0)
        self.assertEqual(matches([3.3], [8.3]), 1)
        self.assertEqual(matches([8.3], [3.3]), 1)
        for events in [[0], [1.11], [10., 10.], [1000.1]]:
            with self.assertRaises(ValueError):
                validate_trace(dict(voltage=[0.]*1000, events=events))
        self.assertEqual(score(ZERO, ZERO)['f1'], 1.)
        self.assertIsNone(score(ZERO, ZERO)['f1Active'])
        self.assertEqual(score(ZERO, {'failed': 'spikes'})['loss'], 1000)
        pred = dict(voltage=np.full(1000, 2), events=[500])
        self.assertAlmostEqual(score(ZERO, pred)['loss'], 2.1)

    def test_exact_tail_ties_and_reproducible_percentiles(self):
        self.assertEqual([power(n)['required'] for n in range(12,17)], [10, 10, 11, 12, 12])
        wins = paired([.5]*4 + [1.]*12)
        self.assertEqual(wins['tail'], 2517/65536)
        self.assertEqual(wins['wins'], 12)
        self.assertIsNone(paired([1.]*16)['dz'])
        self.assertEqual(interval(range(16)), interval(range(16)))
        self.assertEqual(interval([2., None]), dict(mean=2., n=1, ci=[2., 2.]))

    def test_noise_availability_gate_precedes_prediction(self):
        a = Trial('test', 0, 2, NOISE, 1, None, np.ones(10000), np.zeros(1000), [])
        step = replace(a, family=STEP, amplitude=-70)
        noise = [replace(a, donor=d) for d in range(8)]
        self.assertEqual(eligible_test([step, *noise[:-1]]), ([step], 7))
        self.assertEqual(eligible_test([step, *noise]), ([step, *noise], 8))

    def test_control_shift_within_donor_and_no_fixed_point(self):
        trials = [dict(donor=d, specimen=d*2, sweep=i, amplitude=amp, family=STEP, recorded=ZERO,
                       predictions={k: dict(voltage=np.full(1000, d+i), events=[]) for k in MODELS})
                  for d in [3, 5] for i, amp in enumerate([-50, 100, 200])]
        rows = score_records(trials)
        for r in rows:
            other = (r['sweep']+2)%3
            self.assertEqual(r['shiftedFrom'], other)
            self.assertEqual(r['scores']['shifted']['rmse'], other + r['donor'])

    def test_more_commands_do_not_make_a_donor_more_subjects(self):
        a, b = score(ZERO, ZERO), score(ZERO, dict(voltage=[4.]*1000, events=[]))
        rows = [dict(donor=1, scores=dict(m=a))]*10 + [dict(donor=2, scores=dict(m=b))]
        donors = by_donor(rows, ['m'])
        self.assertEqual(interval([r['arms']['m']['loss'] for r in donors])['mean'], 2.)

    def test_component_effects_share_successful_commands(self):
        a = score(ZERO, ZERO)
        b = score(ZERO, dict(voltage=[2.]*1000, events=[]))
        failure = score(ZERO, dict(failed='voltage'))
        rows = [dict(donor=1, scores=dict(lif=b, constrained=a)),
                dict(donor=1, scores=dict(lif=failure, constrained=b))]
        result = component_difference(rows, 'lif', 'rmse')
        self.assertEqual(result['mean'], 2.)
        self.assertEqual(result['commands'], 1)
        self.assertEqual(by_donor(rows, ['lif'])[0]['arms']['lif']['loss'], 501.)

    def test_joint_decision_and_stop_gates(self):
        good = score(ZERO, ZERO)
        worse = score(ZERO, dict(voltage=[2.]*1000, events=[]))
        arms = {k: worse for k in (*COMPARATORS, 'zero', 'shifted')}
        rows = [dict(donor=d, scores=dict(**arms, constrained=good)) for d in range(16)]
        self.assertTrue(summarize(rows, 'shifted', True)['superiority'])
        with self.assertRaises(ValueError):
            summarize(rows[:11], 'shifted', True)
        for r in rows[:5]:
            r['scores']['lif'] = good
        self.assertFalse(summarize(rows, 'shifted', True)['superiority'])
        for r in rows:
            r['scores']['lif'] = worse
            r['scores']['shifted'] = good
        self.assertFalse(summarize(rows, 'shifted', True)['superiority'])


if __name__ == '__main__':
    unittest.main()
