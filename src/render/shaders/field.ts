import { ATMOSPHERE, CELL_DATA, HEAD } from './common.ts';

/**
 * Firing-rate field: a 3D Gaussian kernel density of recent spikes.
 *
 * The line integral of a 3D Gaussian along a view ray is a 2D Gaussian in the
 * ray's distance from the centre, so one additive sprite per cell gives the
 * exact projection of the field. No marching, no noise.
 */
export const fieldVertex = /* glsl */ `${HEAD}
in vec3 position;            // quad corner, -1..1
in vec3 aSeat;
in float aCell;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform sampler2D uDisplay;
uniform sampler2D uParams;
uniform vec3 uExcitatory;
uniform vec3 uInhibitory;
uniform float uSigma;
uniform float uField;
out vec2 vUv;
out vec3 vEmit;
out vec3 vWorld;

void main() {
  int cell = int(aCell + 0.5);
  vec4 look = texelFetch(uDisplay, ivec2(cell, 0), 0);
  float s = texelFetch(uParams, ivec2(cell, 0), 0).w;
  float rate = look.z * look.x;
  vUv = position.xy * 3.4;
  vEmit = (s > 0. ? uExcitatory : uInhibitory) * rate * uField * 0.05;
  vec4 mv = viewMatrix * vec4(aSeat, 1.);
  float size = rate * uField > 1e-4 ? uSigma * 3.4 : 0.;
  mv.xy += position.xy * size;
  vWorld = aSeat;
  gl_Position = projectionMatrix * mv;
}
`;

export const fieldFragment = /* glsl */ `${HEAD}${ATMOSPHERE}
in vec2 vUv;
in vec3 vEmit;
in vec3 vWorld;
uniform vec3 cameraPosition;
out vec4 outColor;

void main() {
  float r2 = dot(vUv, vUv);
  float g = exp(-0.5 * r2) - 0.0031;
  if (g <= 0.) discard;
  outColor = vec4(vEmit * g * (1. - 0.5 * haze(length(cameraPosition - vWorld))), 0.);
}
`;

/** Full-screen backdrop, drawn first. */
export const backdropVertex = /* glsl */ `${HEAD}
in vec3 position;
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 1., 1.);
}
`;

export const backdropFragment = /* glsl */ `${HEAD}${ATMOSPHERE}
in vec2 vNdc;
uniform mat4 uInverse;       // clip to world
uniform vec3 cameraPosition;
out vec4 outColor;
void main() {
  vec4 p = uInverse * vec4(vNdc, 1., 1.);
  outColor = vec4(backdrop(normalize(p.xyz / p.w - cameraPosition)), 1.);
}
`;

/** Thin screen-facing markers: injected current, selection, hover. */
export const markerVertex = /* glsl */ `${HEAD}${CELL_DATA}
in float aCell;
flat out vec3 vFlare;
flat out float vSpread;
in vec3 position;
in vec4 aSeat;               // soma centre, radius
in vec4 aMark;               // stimulus 0..1, selected, hovered, _
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uPixels;
uniform float uDpr;
out vec2 vP;                 // position in pixels from the centre
flat out vec4 vMark;
flat out float vR;

void main() {
  vec4 mv = viewMatrix * vec4(aSeat.xyz, 1.);
  float ppu = uPixels / max(-mv.z, 1.);
  float r = max(aSeat.w * 1.7 * ppu, 9. * uDpr);
  float any_ = max(aMark.x, max(aMark.y, aMark.z));
  float half_ = any_ > 0. ? r + 9. * uDpr : 0.;
  // A compact screen-space halo uses the same recorded age and visibility
  // as the soma. No animation clock, no extra pass and no change to picking.
  ivec2 coord = ivec2(int(aCell + 0.5), 0);
  float age = texelFetch(uAges, coord, 0).x;
  float energy = uActivity * texelFetch(uDisplay, coord, 0).x
               * exp(-age / 1.65) * (1. - smoothstep(3., 5., age));
  vSpread = clamp(1.25 * r, 12. * uDpr, 38. * uDpr);
  vFlare = signColor(texelFetch(uParams, coord, 0).w) * energy;
  if (energy > 0.) half_ = max(half_, 3. * vSpread);
  vP = position.xy * half_;
  vR = r;
  vMark = aMark;
  mv.xy += vP / ppu;
  gl_Position = projectionMatrix * mv;
}
`;

export const markerFragment = /* glsl */ `${HEAD}
in vec2 vP;
flat in vec4 vMark;
flat in vec3 vFlare;
flat in float vSpread;
flat in float vR;
uniform float uDpr;
out vec4 outColor;

float ring(float d, float w) { return 1. - smoothstep(w - 0.5, w + 0.5, abs(d)); }

void main() {
  float d = length(vP);
  float w = 0.5 * uDpr;
  float ang = abs(atan(vP.y, vP.x)) / 3.14159265;
  // Selected: four short arcs. Hovered: a faint full ring. Stimulated: a thin
  // ring whose strength follows the injected current.
  float quarter = abs(fract(ang * 2. + 0.5) - 0.5);
  float sel = ring(d - vR - 3. * uDpr, w * 1.5) * (1. - smoothstep(0.12, 0.14, quarter)) * vMark.y;
  float hov = ring(d - vR, w) * 0.5 * vMark.z;
  float stim = ring(d - vR, w) * 0.72 * vMark.x;
  float a = max(max(sel, hov), stim);
  float t = d * d / (vSpread * vSpread);
  vec3 flare = vFlare * (2.4 * exp(-14. * t) + 0.41 * exp(-1.9 * t) + 0.08 * exp(-0.6 * t));
  if (a < 0.004 && max(flare.r, flare.b) < 0.0005) discard;
  outColor = vec4(vec3(0.88, 0.95, 1.) * a + flare * (1. - a), a);
}
`;
