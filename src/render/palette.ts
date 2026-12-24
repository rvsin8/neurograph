/**
 * Colour carries one meaning in NeuroGraph: the sign of a cell.
 * Warm is excitatory, cool is inhibitory, in the scene and in every plot.
 * Tissue is neutral, and white means current injected from outside.
 */
export const INK = {
  excitatory: '#e8983e',
  inhibitory: '#4a9fd0',
  stimulus: '#f4f1ea',
} as const;

/** Linear-light emission colours used by the shaders. */
export const LIGHT = {
  excitatory: [1.0, 0.43, 0.095] as const,
  inhibitory: [0.1, 0.46, 1.0] as const,
};

/** Linear reflectance of unstained tissue: warm bone. */
export const TISSUE = [0.66, 0.625, 0.575] as const;
