/**
 * Colour carries one meaning in NeuroGraph: the sign of a cell.
 * Warm is excitatory, cool is inhibitory, in the scene and in every plot.
 * Tissue is neutral, and white means current injected from outside.
 */
export const INK = {
  excitatory: '#ffad57',
  inhibitory: '#63bfff',
  /** Anything done to the tissue from outside */
  stimulus: '#ecf5fb',
  /** The untouched control circuit */
  control: '#99abb8',
} as const;

/** Linear-light emission colours used by the shaders. */
export const LIGHT = {
  excitatory: [1.0, 0.31, 0.044] as const,
  inhibitory: [0.035, 0.42, 1.0] as const,
};

/** Linear reflectance of unstained tissue: cool porcelain. */
export const TISSUE = [0.44, 0.59, 0.73] as const;
