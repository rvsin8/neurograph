/**
 * Cell types, populations and wiring rules.
 *
 * Neuron parameters are the published fits of the Izhikevich (2007) model,
 * "Dynamical Systems in Neuroscience", MIT Press, chapter 8, cross-checked
 * against the reference implementation shipped with NetPyNE (izhi2007b.mod).
 *
 *   C v' = k (v - vr)(v - vt) - u + I          pF, mV, pA, ms
 *     u' = a (b (v - vr) - u)
 *   if v >= vpeak:  v <- c,  u <- u + d
 */

export type Dynamics = 'RS' | 'IB' | 'LTS' | 'FS';

export interface IzhikevichParams {
  /** Membrane capacitance, pF */
  C: number;
  /** Gain of the quadratic current, nS/mV */
  k: number;
  /** Resting potential, mV */
  vr: number;
  /** Instantaneous threshold, mV */
  vt: number;
  /** Spike cutoff, mV */
  vpeak: number;
  /** Recovery rate, 1/ms */
  a: number;
  /** Recovery sensitivity, nS */
  b: number;
  /** Reset potential, mV */
  c: number;
  /** After-spike jump of u, pA */
  d: number;
}

export const DYNAMICS: Record<Dynamics, IzhikevichParams & { name: string; figure: string }> = {
  RS: { name: 'Regular spiking', figure: '8.12', C: 100, k: 0.7, vr: -60, vt: -40, vpeak: 35, a: 0.03, b: -2, c: -50, d: 100 },
  IB: { name: 'Intrinsically bursting', figure: '8.19', C: 150, k: 1.2, vr: -75, vt: -45, vpeak: 50, a: 0.01, b: 5, c: -56, d: 130 },
  // LTS: spike cutoff is vpeak - 0.1u, reset is c + 0.04u, u is capped at 670 pA.
  LTS: { name: 'Low-threshold spiking', figure: '8.25', C: 100, k: 1, vr: -56, vt: -42, vpeak: 40, a: 0.03, b: 8, c: -53, d: 20 },
  // FS: u' = a (U(v) - u) with U = 0 below -55 mV and 0.025 (v + 55)^3 above. b and d are unused.
  FS: { name: 'Fast spiking', figure: '8.27', C: 20, k: 1, vr: -55, vt: -40, vpeak: 25, a: 0.2, b: 0, c: -45, d: 0 },
};

export type Morphology = 'pyramid-tufted' | 'pyramid-small' | 'stellate' | 'basket' | 'martinotti';
export type Layer = 'L1' | 'L2/3' | 'L4' | 'L5';

export interface Population {
  key: string;
  /** Short label used where space is tight */
  short: string;
  name: string;
  layer: Layer;
  sign: 1 | -1;
  dynamics: Dynamics;
  morphology: Morphology;
  count: number;
  /** Soma depth range below the pia, micrometres */
  depth: [number, number];
  /** One plain sentence for the inspector */
  about: string;
}

/** Laminar boundaries (micrometres below the pia), approximating mouse somatosensory cortex. */
export const LAYERS: { name: Layer; top: number; bottom: number }[] = [
  { name: 'L1', top: 0, bottom: 130 },
  { name: 'L2/3', top: 130, bottom: 420 },
  { name: 'L4', top: 420, bottom: 590 },
  { name: 'L5', top: 590, bottom: 900 },
];

export const SLICE = { width: 1320, thickness: 320, depth: 900 };

export const POPULATIONS: Population[] = [
  {
    key: 'L23E', short: 'L2/3 E', name: 'L2/3 pyramidal', layer: 'L2/3', sign: 1, dynamics: 'RS', morphology: 'pyramid-small',
    count: 28, depth: [175, 400],
    about: 'Excitatory. Receives layer 4 output and passes it down to layer 5.',
  },
  {
    key: 'L23PV', short: 'L2/3 PV', name: 'L2/3 basket', layer: 'L2/3', sign: -1, dynamics: 'FS', morphology: 'basket',
    count: 5, depth: [190, 400],
    about: 'Inhibitory, fast spiking. Wraps the cell bodies of its neighbours and stops them within milliseconds.',
  },
  {
    key: 'L23SST', short: 'L2/3 SST', name: 'L2/3 Martinotti', layer: 'L2/3', sign: -1, dynamics: 'LTS', morphology: 'martinotti',
    count: 4, depth: [240, 400],
    about: 'Inhibitory. Sends its axon up to layer 1 and damps the distal dendrites of pyramidal cells.',
  },
  {
    key: 'L4E', short: 'L4 E', name: 'L4 spiny stellate', layer: 'L4', sign: 1, dynamics: 'RS', morphology: 'stellate',
    count: 24, depth: [440, 575],
    about: 'Excitatory. The usual entry point for thalamic input, and the population the evoked-response experiment drives.',
  },
  {
    key: 'L4PV', short: 'L4 PV', name: 'L4 basket', layer: 'L4', sign: -1, dynamics: 'FS', morphology: 'basket',
    count: 6, depth: [440, 575],
    about: 'Inhibitory, fast spiking. Recruited by layer 4 excitation and closes the window for further firing.',
  },
  {
    key: 'L5E', short: 'L5 E', name: 'L5 pyramidal', layer: 'L5', sign: 1, dynamics: 'IB', morphology: 'pyramid-tufted',
    count: 18, depth: [640, 830],
    about: 'Excitatory, burst firing. The main output of the circuit, with an apical dendrite that spans every layer.',
  },
  {
    key: 'L5PV', short: 'L5 PV', name: 'L5 basket', layer: 'L5', sign: -1, dynamics: 'FS', morphology: 'basket',
    count: 5, depth: [630, 840],
    about: 'Inhibitory, fast spiking. Limits how long layer 5 bursts last.',
  },
  {
    key: 'L5SST', short: 'L5 SST', name: 'L5 Martinotti', layer: 'L5', sign: -1, dynamics: 'LTS', morphology: 'martinotti',
    count: 4, depth: [630, 800],
    about: 'Inhibitory. Its axon climbs from layer 5 to layer 1 and targets apical tufts.',
  },
];

export const POP_INDEX: Record<string, number> = Object.fromEntries(POPULATIONS.map((p, i) => [p.key, i]));

/** Where a presynaptic type places its synapses on the target cell. */
export type Domain = 'dendrite' | 'basal' | 'apical' | 'tuft' | 'soma';

export interface Rule {
  /** Connection probability for two cells directly above one another */
  p: number;
  /** Gaussian fall-off with lateral distance, micrometres */
  sigma: number;
  /** Synaptic contacts per connection (inclusive range) */
  contacts: [number, number];
  /** Peak conductance of the whole connection, nS */
  g: number;
  domain: Domain;
}

/**
 * Wiring rules, pre -> post.
 *
 * These are design values. Their structure follows the canonical cortical
 * microcircuit (Douglas & Martin 2004): layer 4 drives layer 2/3, layer 2/3
 * drives layer 5, and local inhibition is dense and unspecific (Fino, Packer &
 * Yuste 2013). Conductances are deliberately larger than single biological
 * connections because 94 cells stand in for thousands. See docs/MODEL.md.
 */
export const RULES: Record<string, Rule> = {
  'L4E>L4E': { p: 0.34, sigma: 200, contacts: [2, 3], g: 1.5, domain: 'dendrite' },
  'L4E>L4PV': { p: 0.72, sigma: 230, contacts: [2, 3], g: 1.5, domain: 'dendrite' },
  'L4E>L23E': { p: 0.62, sigma: 200, contacts: [2, 3], g: 3.0, domain: 'basal' },
  'L4E>L23PV': { p: 0.5, sigma: 210, contacts: [2, 2], g: 0.9, domain: 'dendrite' },
  'L4E>L5E': { p: 0.12, sigma: 180, contacts: [2, 2], g: 3.0, domain: 'apical' },

  'L23E>L23E': { p: 0.26, sigma: 230, contacts: [2, 3], g: 1.5, domain: 'basal' },
  'L23E>L23PV': { p: 0.62, sigma: 230, contacts: [2, 3], g: 1.2, domain: 'dendrite' },
  'L23E>L23SST': { p: 0.62, sigma: 230, contacts: [2, 3], g: 2.4, domain: 'dendrite' },
  'L23E>L5E': { p: 0.56, sigma: 220, contacts: [2, 3], g: 7.0, domain: 'basal' },
  'L23E>L5PV': { p: 0.3, sigma: 200, contacts: [2, 2], g: 0.9, domain: 'dendrite' },

  'L5E>L5E': { p: 0.24, sigma: 240, contacts: [2, 3], g: 4.2, domain: 'basal' },
  'L5E>L5PV': { p: 0.62, sigma: 230, contacts: [2, 3], g: 1.5, domain: 'dendrite' },
  'L5E>L5SST': { p: 0.66, sigma: 230, contacts: [2, 3], g: 2.6, domain: 'dendrite' },
  'L5E>L23E': { p: 0.06, sigma: 180, contacts: [2, 2], g: 1.4, domain: 'basal' },

  'L4PV>L4E': { p: 0.7, sigma: 200, contacts: [3, 5], g: 3.0, domain: 'soma' },
  'L4PV>L4PV': { p: 0.5, sigma: 200, contacts: [2, 2], g: 1.4, domain: 'soma' },
  'L4PV>L23E': { p: 0.14, sigma: 150, contacts: [2, 3], g: 1.8, domain: 'soma' },

  'L23PV>L23E': { p: 0.7, sigma: 200, contacts: [3, 5], g: 3.0, domain: 'soma' },
  'L23PV>L23PV': { p: 0.5, sigma: 200, contacts: [2, 2], g: 1.4, domain: 'soma' },
  'L23SST>L23E': { p: 0.65, sigma: 200, contacts: [2, 4], g: 2.0, domain: 'tuft' },
  'L23SST>L23PV': { p: 0.4, sigma: 180, contacts: [2, 2], g: 0.9, domain: 'dendrite' },

  'L5PV>L5E': { p: 0.7, sigma: 200, contacts: [4, 6], g: 5.0, domain: 'soma' },
  'L5PV>L5PV': { p: 0.5, sigma: 200, contacts: [2, 2], g: 1.4, domain: 'soma' },
  'L5SST>L5E': { p: 0.65, sigma: 210, contacts: [3, 5], g: 3.6, domain: 'tuft' },
  'L5SST>L23E': { p: 0.25, sigma: 180, contacts: [2, 3], g: 1.6, domain: 'tuft' },
};

/** Axonal conduction velocity, um/ms (0.3 m/s). Slice estimates span roughly 0.07 to 0.47 m/s. */
export const CONDUCTION_VELOCITY = 300;
/** Fixed transmitter-release latency added to every synapse, ms */
export const SYNAPTIC_LATENCY = 0.5;

/** Synaptic decay time constants (ms) and reversal potentials (mV). */
export const SYNAPSE = { tauE: 5, tauI: 9, eE: 0, eI: -75 };

/**
 * Background input: independent Poisson events standing in for the tissue that
 * is not simulated. Rates are per cell; g is the conductance step per event.
 */
export const BACKGROUND: Record<Dynamics, { rateE: number; gE: number; rateI: number; gI: number }> = {
  RS: { rateE: 700, gE: 0.42, rateI: 300, gI: 0.5 },
  IB: { rateE: 700, gE: 1.52, rateI: 300, gI: 1.2 },
  LTS: { rateE: 700, gE: 0.74, rateI: 300, gI: 0.5 },
  FS: { rateE: 700, gE: 0.39, rateI: 300, gI: 0.35 },
};
