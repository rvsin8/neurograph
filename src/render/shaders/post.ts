import { HEAD } from './common.ts';

export const screenVertex = /* glsl */ `${HEAD}
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0., 1.);
}
`;

/**
 * First bloom level. Keeps only light above what lit tissue can reach, so
 * structure never blooms and any halo on screen belongs to a real signal.
 * Weighting by 1 / (1 + luma) stops single hot pixels from flickering.
 */
export const brightFragment = /* glsl */ `${HEAD}
in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uThreshold;
out vec4 outColor;

vec3 keep(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  float soft = clamp(m - uThreshold + 0.18, 0., 0.36);
  float w = max(soft * soft / 1.44, m - uThreshold) / max(m, 1e-4);
  return c * w;
}
vec4 tap(vec2 o) {
  vec3 c = keep(texture(uSource, vUv + o * uTexel).rgb);
  float w = 1. / (1. + max(c.r, max(c.g, c.b)));
  return vec4(c * w, w);
}
void main() {
  vec4 s = tap(vec2(0.)) * 4.
    + (tap(vec2(-2., 0.)) + tap(vec2(2., 0.)) + tap(vec2(0., -2.)) + tap(vec2(0., 2.))) * 2.
    + tap(vec2(-2., -2.)) + tap(vec2(2., -2.)) + tap(vec2(-2., 2.)) + tap(vec2(2., 2.))
    + (tap(vec2(-1., -1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., 1.)) + tap(vec2(1., 1.))) * 4.;
  outColor = vec4(s.rgb / s.a, 1.);
}
`;

export const downFragment = /* glsl */ `${HEAD}
in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
out vec4 outColor;
vec3 t(float x, float y) { return texture(uSource, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = t(0., 0.) * 0.125;
  c += (t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.)) * 0.125;
  c += (t(-2., 0.) + t(2., 0.) + t(0., -2.) + t(0., 2.)) * 0.0625;
  c += (t(-2., -2.) + t(2., -2.) + t(-2., 2.) + t(2., 2.)) * 0.03125;
  outColor = vec4(c, 1.);
}
`;

export const upFragment = /* glsl */ `${HEAD}
in vec2 vUv;
uniform sampler2D uSource;   // coarser level, already accumulated
uniform sampler2D uFine;     // this level
uniform vec2 uTexel;
uniform float uSpread;
out vec4 outColor;
vec3 t(float x, float y) { return texture(uSource, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = t(0., 0.) * 4.;
  c += (t(-1., 0.) + t(1., 0.) + t(0., -1.) + t(0., 1.)) * 2.;
  c += t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.);
  outColor = vec4(mix(texture(uFine, vUv).rgb, c / 16., uSpread), 1.);
}
`;

/** Tone mapping, edge falloff and dithering to 8 bits. */
export const finalFragment = /* glsl */ `${HEAD}
in vec2 vUv;
uniform sampler2D uSource;
uniform sampler2D uBloom;
uniform float uBloomGain;
uniform float uExposure;
uniform vec2 uAspect;
out vec4 outColor;

// Filmic shoulder with a gentle toe. Applied per channel after a little
// crosstalk, so strong amber climbs through yellow toward white like heat.
vec3 film(vec3 x) {
  x = max(x, 0.);
  float peak = max(x.r, max(x.g, x.b));
  x = mix(x, vec3(peak), 0.16 * smoothstep(0.7, 5., peak));
  vec3 a = x * (x * 2.51 + 0.03);
  vec3 b = x * (x * 2.43 + 0.59) + 0.14;
  return clamp(a / b, 0., 1.);
}
vec3 srgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - 0.055, step(0.0031308, c));
}
// Interleaved gradient noise (Jimenez 2014): even, and free of clumps.
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  vec3 c = texture(uSource, vUv).rgb + texture(uBloom, vUv).rgb * uBloomGain;
  vec2 q = (vUv - 0.5) * uAspect;
  c *= 1. - 0.34 * smoothstep(0.32, 1.05, length(q));
  c = srgb(film(c * uExposure));
  c += (ign(gl_FragCoord.xy) - 0.5) / 255.;
  outColor = vec4(c, 1.);
}
`;
