/**
 * Published measurements this model is compared with, and what counts as agreement.
 *
 * Every number was read in the full text of the paper named. The file was
 * committed before the model was run against it. See docs/VALIDATION.md for the
 * protocol and the results.
 */

export interface Study {
  cite: string;
  title: string;
  where: string;
  link: string;
  /** What was recorded, in which animal */
  tissue: string;
}

export const STUDIES = {
  atallah: {
    cite: 'Atallah et al. 2012',
    title: 'Parvalbumin-expressing interneurons linearly transform cortical responses to visual stimuli',
    where: 'Neuron 73:159–170',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3743079/',
    tissue: 'visual cortex of anaesthetised mice, layer 2/3, during drifting gratings',
  },
  campagnola: {
    cite: 'Campagnola et al. 2022',
    title: 'Local connectivity and synaptic dynamics in mouse and human neocortex',
    where: 'Science 375:eabj5861',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9970277/',
    tissue: 'slices of mouse visual cortex',
  },
  constantinople: {
    cite: 'Constantinople and Bruno 2013',
    title: 'Deep cortical layers are activated directly by thalamus',
    where: 'Science 340:1591–1594',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4203320/',
    tissue: 'barrel cortex of sedated rats, whisker deflection',
  },
  moore: {
    cite: 'Moore et al. 2018',
    title: 'Rapid rebalancing of excitation and inhibition by cortical circuitry',
    where: 'Neuron 97:1341–1355',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5875716/',
    tissue: 'auditory cortex of mice, during sounds',
  },
  neske: {
    cite: 'Neske and Connors 2016',
    title: 'Distinct roles of SOM and VIP interneurons during cortical Up states',
    where: 'Front Neural Circuits 10:52',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4960236/',
    tissue: 'slices of mouse barrel cortex, during Up states',
  },
  pala: {
    cite: 'Pala and Petersen 2015',
    title: 'In vivo measurement of cell-type-specific synaptic connectivity and synaptic transmission in layer 2/3 mouse barrel cortex',
    where: 'Neuron 85:68–75',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4305188/',
    tissue: 'barrel cortex of anaesthetised mice, layer 2/3',
  },
  pluta: {
    cite: 'Pluta et al. 2015',
    title: 'A direct translaminar inhibitory circuit tunes cortical output',
    where: 'Nat Neurosci 18:1631–1640',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4624464/',
    tissue: 'barrel cortex of awake mice, whiskers touching a bar',
  },
  potjans: {
    cite: 'Potjans and Diesmann 2014',
    title: 'The cell-type specific cortical microcircuit: relating structure and activity in a full-scale spiking network model',
    where: 'Cereb Cortex 24:785–806',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3920768/',
    tissue: 'a model of 80,000 neurons, and a table of paired recordings',
  },
  sanzeni: {
    cite: 'Sanzeni et al. 2020',
    title: 'Inhibition stabilization is a widespread property of cortical networks',
    where: 'eLife 9:e54875',
    link: 'https://doi.org/10.7554/eLife.54875',
    tissue: 'upper layers of visual, somatosensory and motor cortex of awake mice',
  },
  xu: {
    cite: 'Xu et al. 2013',
    title: 'Neocortical somatostatin-expressing GABAergic interneurons disinhibit the thalamorecipient layer 4',
    where: 'Neuron 77:155–167',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3556168/',
    tissue: 'slices of mouse somatosensory cortex, during UP states',
  },
  yu: {
    cite: 'Yu et al. 2019',
    title: 'Recruitment of GABAergic interneurons in the barrel cortex during active tactile behavior',
    where: 'Neuron 104:412–427',
    link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/',
    tissue: 'barrel cortex of awake mice',
  },
} satisfies Record<string, Study>;

export type StudyId = keyof typeof STUDIES;

/** Mean, standard deviation, median and quartiles over recorded cells. */
export interface Spread {
  mean: number;
  sd: number;
  median: number;
  quartiles: [number, number];
  n: number;
}

const spread = (mean: number, sd: number, median: number, lo: number, hi: number, n: number): Spread => ({ mean, sd, median, quartiles: [lo, hi], n });

/**
 * Yu et al. 2019, table 1. Fast-spiking cells stand for basket cells, L5b/6 for
 * layer 5, whose pyramidal cells here are the tufted, bursting type.
 */
export const RECORDED: Record<string, { rest: Spread; latency: Spread; touch: Spread }> = {
  // Spikes per second while the whiskers are still | time to half the peak response, ms | extra spikes in the 50 ms after touch
  L23E: { rest: spread(2.7, 3.7, 0.6, 0.5, 4.5, 5), latency: spread(9.2, 1.2, 9.7, 8.1, 10.1, 5), touch: spread(0.7, 0.6, 0.5, 0.3, 0.8, 5) },
  L23PV: { rest: spread(13.8, 8.9, 11.7, 7.5, 23.3, 8), latency: spread(6.7, 1.8, 7.0, 5.0, 7.7, 7), touch: spread(2.4, 1.8, 2.9, 0.6, 4.1, 8) },
  L23SST: { rest: spread(2.6, 3.6, 0.4, 0.03, 4.1, 9), latency: spread(13.9, 4.1, 12.5, 11.0, 16.0, 8), touch: spread(0.5, 0.6, 0.5, 0.2, 0.7, 9) },
  L4E: { rest: spread(0.5, 0.8, 0.1, 0.0, 0.7, 95), latency: spread(9.4, 5.1, 7.8, 6.4, 11.6, 61), touch: spread(0.2, 0.3, 0.1, 0.0, 0.3, 95) },
  L4PV: { rest: spread(10.2, 7.2, 7.8, 4.3, 14.7, 43), latency: spread(4.6, 1.8, 4.3, 3.6, 4.8, 43), touch: spread(2.2, 1.0, 2.0, 1.5, 3.1, 43) },
  L5E: { rest: spread(6.1, 6.9, 2.6, 0.4, 11.5, 30), latency: spread(10.6, 5.4, 8.7, 7.6, 10.9, 26), touch: spread(0.8, 0.8, 0.8, 0.0, 1.3, 30) },
  L5PV: { rest: spread(16.9, 14.3, 17.2, 4.6, 22.0, 15), latency: spread(6.2, 2.5, 5.6, 4.2, 8.0, 15), touch: spread(2.9, 1.6, 2.5, 1.7, 3.6, 15) },
  L5SST: { rest: spread(3.9, 4.9, 1.7, 0.5, 6.9, 26), latency: spread(13.6, 3.6, 12.8, 11.5, 14.3, 17), touch: spread(0.3, 0.4, 0.3, 0.0, 0.6, 26) },
};

/** Cells of one kind are silenced or driven with light, and the firing of another kind is read out. */
export interface Perturbation {
  id: string;
  study: StudyId;
  /** Population that receives the light */
  target: string;
  /** Published change in its own firing. The current in the model is adjusted to reproduce this and nothing else. */
  dose: number;
  /** Population read out */
  readout: string;
  /** Published change in its firing, relative to control, and the 95% interval of the mean */
  change: number;
  interval: [number, number];
  /** How the interval follows from what the paper reports */
  basis: string;
  /** For responses to a stimulus: the rate of the target cells before the light, matched by a steady current into layer 4, Hz */
  targetRate?: number;
}

export const PERTURBATIONS: Perturbation[] = [
  {
    id: 'sst-l23-xu', study: 'xu', target: 'L23SST', dose: -0.877, readout: 'L23E', change: 0.776, interval: [0.25, 1.3],
    basis: '0.98 to 1.74 spikes per UP state, n = 8, paired t-test p < 0.01. The widest interval that p allows.',
  },
  {
    id: 'sst-l23-neske', study: 'neske', target: 'L23SST', dose: -0.676, readout: 'L23E', change: 0.204, interval: [0.015, 0.393],
    basis: '5.4 to 6.5 Hz, n = 12, paired t-test p = 0.037.',
  },
  {
    id: 'sst-l5-neske', study: 'neske', target: 'L5SST', dose: -1, readout: 'L5E', change: 0.667, interval: [0.154, 1.18],
    basis: '3.6 to 6.0 Hz, n = 8, paired t-test p = 0.018.',
  },
  {
    id: 'pv-l4-xu', study: 'xu', target: 'L4PV', dose: -0.676, readout: 'L4E', change: 0.524, interval: [0.284, 0.764],
    basis: '1.66 to 2.53 spikes per UP state, n = 9, paired t-test p < 0.001. The widest interval that p allows.',
  },
  {
    id: 'pv-l23-atallah', study: 'atallah', target: 'L23PV', dose: -0.283, readout: 'L23E', change: 0.73, interval: [0.468, 0.992], targetRate: 9.2,
    basis: '73% ± 85% (SD), n = 43.',
  },
  {
    id: 'pv-l23-atallah-drive', study: 'atallah', target: 'L23PV', dose: 0.324, readout: 'L23E', change: -0.38, interval: [-0.525, -0.235], targetRate: 13.6,
    basis: '−38% ± 30% (SD), n = 19.',
  },
];

/** Suppressing all PV cells at once, around a sound. Medians and interquartile ranges over cells. */
export const MOORE = {
  /** PV cells of layer 4 fell to 55% of control */
  dose: -0.45,
  /** Pyramidal cells of all layers rose to 260 ± 120% of control */
  excitatory: { change: 1.6, interval: [0.4, 2.8] as [number, number] },
  /** PV cells of layer 2/3 fired more, not less: 133 ± 25% of control */
  upperPV: { change: 0.33 },
};

/** Spontaneous synaptic charge onto layer 5 cells, held at the opposite reversal potential, pC/s. Pluta et al. 2015. */
export const CHARGE = { excitatory: 56, inhibitory: 100 };

/** Connected pairs among tested pairs, from neighbouring cells. */
export const PAIRS: { pre: string; post: string; connected: number; tested: number; source: string }[] = [
  { pre: 'L23E', post: 'L23PV', connected: 23, tested: 45, source: 'Pala and Petersen 2015, in vivo' },
  { pre: 'L23E', post: 'L23SST', connected: 18, tested: 59, source: 'Pala and Petersen 2015, in vivo' },
  { pre: 'L23E', post: 'L23E', connected: 63, tested: 760, source: 'Holmgren et al. 2003' },
  { pre: 'L23PV', post: 'L23E', connected: 26, tested: 39, source: 'Kapfer et al. 2007' },
  { pre: 'L23SST', post: 'L23E', connected: 19, tested: 39, source: 'Kapfer et al. 2007' },
  { pre: 'L4E', post: 'L4E', connected: 131, tested: 655, source: 'Feldmeyer et al. 2005' },
  { pre: 'L4E', post: 'L4PV', connected: 74, tested: 172, source: 'Beierlein et al. 2003' },
  { pre: 'L4PV', post: 'L4E', connected: 83, tested: 190, source: 'Beierlein et al. 2003' },
  { pre: 'L4E', post: 'L23E', connected: 64, tested: 640, source: 'Feldmeyer et al. 2002, 2005' },
  { pre: 'L23E', post: 'L5E', connected: 247, tested: 1324, source: 'Kampa et al. 2006' },
  { pre: 'L5E', post: 'L5E', connected: 148, tested: 1233, source: 'Wang et al. 2006' },
];

/** Size of the potential that one connection causes in a resting cell, mV: median, and quartiles where reported. */
export const UNITARY: { pre: string; post: string; median: number; quartiles?: [number, number]; study: StudyId }[] = [
  { pre: 'L23E', post: 'L23PV', median: 0.39, study: 'pala' },
  { pre: 'L23E', post: 'L23SST', median: 0.21, study: 'pala' },
  { pre: 'L5E', post: 'L5E', median: 0.27, quartiles: [0.13, 0.49], study: 'campagnola' },
];

/** Mean rates at rest of the excitatory populations in the full-scale model of Potjans and Diesmann 2014, table 6, Hz. */
export const FULL_SCALE: Record<string, number> = { L23E: 0.86, L4E: 4.45, L5E: 7.59 };

export type Verdict = 'agrees' | 'right direction' | 'differs';

/**
 * A change agrees if the mean of the model lies in the published 95% interval.
 * It has the right direction if it lies outside, but has the published sign
 * and its own 95% interval excludes zero.
 */
export function judgeChange(published: { change: number; interval: [number, number] }, model: { change: number; ci: number }): Verdict {
  if (model.change >= published.interval[0] && model.change <= published.interval[1]) return 'agrees';
  const clear = Math.abs(model.change) > model.ci;
  return clear && Math.sign(model.change) === Math.sign(published.change) ? 'right direction' : 'differs';
}

/** A population agrees if its mean lies between the quartiles of the recorded cells. */
export function judgeRange([lo, hi]: [number, number], value: number): Verdict {
  return value >= lo && value <= hi ? 'agrees' : 'differs';
}

/** 95% interval of a proportion (Wilson 1927). */
export function wilson(k: number, n: number): [number, number] {
  const z = 1.96;
  const p = k / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z / (1 + (z * z) / n)) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [mid - half, mid + half];
}

/** One line of the comparison that scripts/recordings.ts writes to docs/validation. */
export interface Comparison {
  group: string;
  test: string;
  unit: string;
  published: number | string;
  /** What counts as agreement. An open end is infinite here and null in the file. */
  range: [number | null, number | null] | null;
  model: number | string;
  ci: number | null;
  verdict: Verdict;
  /** The answer was not known when the rule was written */
  blind: boolean;
  source: string;
  link: string;
}
