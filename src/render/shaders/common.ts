/** GLSL shared by every material in the scene. */

export const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** Per-cell data lookups. Textures are N texels wide. */
export const CELL_DATA = /* glsl */ `
uniform sampler2D uState;    // v, gE, gI, stim
uniform sampler2D uAges;     // 8 spike ages in ms, two rows of four
uniform sampler2D uParams;   // vr, vt, vpeak, sign
uniform sampler2D uDisplay;  // visibility, emphasis, rate, _
uniform float uActivity;
uniform vec3 uExcitatory;
uniform vec3 uInhibitory;

vec3 signColor(float s) { return s > 0. ? uExcitatory : uInhibitory; }

/**
 * Emission of a cell body from its membrane potential.
 * Dark at rest, embers toward threshold, white-hot through the spike.
 */
float cellGlow(int cell) {
  float v = texelFetch(uState, ivec2(cell, 0), 0).x;
  vec4 p = texelFetch(uParams, ivec2(cell, 0), 0);
  float below = clamp((v - p.x) / (p.y - p.x), 0., 1.);
  float above = clamp((v - p.y) / (p.z - p.y), 0., 1.);
  float age = texelFetch(uAges, ivec2(cell, 0), 0).x;
  float after = exp(-age / 1.8);
  return uActivity * (0.075 * below * below + 1.5 * above + 1.9 * after);
}
`;

/**
 * Branches and contacts of other cells that pass in front of the selected cell
 * body taper away, so what was selected can always be seen. Returns the factor
 * to apply to a radius. Needs `cameraPosition`.
 */
export const CUTAWAY = /* glsl */ `
uniform vec4 uReveal;        // selected cell body, strength

float cutaway(vec3 p, float r) {
  if (uReveal.w <= 0.) return 1.;
  vec3 axis = uReveal.xyz - cameraPosition;
  float len = length(axis);
  axis /= len;
  vec3 q = p - cameraPosition;
  float t = dot(q, axis);
  // A cone from the eye, 24 um wide at the cell: constant width on screen.
  float width = 24. * t / len;
  float gap = length(q - axis * t) - r;
  // Whatever is much closer to the eye than the cell would only loom.
  float keep = smoothstep(width * 0.7, width * 2.6, gap) * smoothstep(0.2, 0.5, t / len);
  float ahead = smoothstep(14., 34., len - t) * step(0., t);
  return mix(1., keep, ahead * uReveal.w);
}
`;

/** Backdrop and depth haze. Objects dissolve into exactly what is behind them. */
export const ATMOSPHERE = /* glsl */ `
uniform vec4 uHaze;          // start distance, density, glow, _

vec3 backdrop(vec3 d) {
  float h = d.y;
  vec3 c = mix(vec3(0.0052, 0.0082, 0.0098), vec3(0.0205, 0.0305, 0.0345), smoothstep(-0.34, 0.42, h));
  return c;
}

float haze(float dist) {
  return 1. - exp(-max(dist - uHaze.x, 0.) * uHaze.y);
}
`;

/**
 * Tissue lighting. Modelled on scanning electron micrographs: matte surfaces
 * whose edges brighten where they turn away from the detector. A directional
 * key from the pial side gives form, and a dim cool fill keeps shadows open.
 */
export const LIGHTING = /* glsl */ `
uniform vec3 uKeyDir;

vec3 tissue(vec3 N, vec3 V, vec3 albedo, float ambient, float key) {
  float nl = dot(N, uKeyDir);
  float lit = clamp((nl + 0.22) / 1.22, 0., 1.);
  float facing = clamp(dot(N, V), 0., 1.);
  float edge = pow(1. - facing, 2.2);
  vec3 fill = mix(vec3(0.032, 0.040, 0.048), vec3(0.108, 0.128, 0.142), N.y * 0.5 + 0.5);
  vec3 c = albedo * vec3(1.08, 1.0, 0.88) * lit * lit * (0.12 + 0.88 * key) * 1.02;
  c += albedo * fill * ambient * 1.1;
  c += albedo * vec3(0.93, 1.0, 1.04) * edge * (0.08 + 0.7 * ambient) * 0.6;
  vec3 H = normalize(uKeyDir + V);
  c += vec3(1.0, 0.96, 0.9) * pow(max(dot(N, H), 0.), 30.) * key * 0.05;
  return c;
}

/** Extra light on what is selected or pointed at, so it can be found in shadow. */
vec3 spotlight(vec3 N, vec3 V, vec3 albedo, float emphasis) {
  float facing = clamp(dot(N, V), 0., 1.);
  return albedo * emphasis * (0.05 + 0.27 * pow(1. - facing, 2.2));
}

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float membrane(vec3 p) {
  return noise(p * 0.62) * 0.55 + noise(p * 1.7) * 0.3 + noise(p * 4.1) * 0.15;
}
/** Membrane relief. Fades in only once it is large enough to resolve. */
vec3 relief(vec3 p, vec3 N, float detail, float strength, out float height) {
  height = 0.5;
  if (detail <= 0.) return N;
  const float e = 0.2;
  height = membrane(p);
  vec3 g = vec3(membrane(p + vec3(e, 0, 0)), membrane(p + vec3(0, e, 0)), membrane(p + vec3(0, 0, e))) - height;
  g -= N * dot(g, N);
  return normalize(N - g * detail * strength);
}
`;
