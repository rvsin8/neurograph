import { ATMOSPHERE, CELL_DATA, HEAD, LIGHTING } from './common.ts';

/**
 * Tubes for dendrites and axons. Geometry arrives as a centre line plus a
 * radial direction, so calibre is decided here:
 *
 *  - Branches thinner than a pixel are widened to a stable minimum and dimmed
 *    by the same ratio, which keeps total light constant and stops hairlines
 *    from crawling as the camera moves.
 *  - An axon swells where a spike front is passing. The front sits at
 *    velocity * age, the same number the simulator used to schedule delivery.
 */
const VERTEX_BODY = /* glsl */ `
in vec3 position;
in vec3 aNormal;
in vec3 aTangent;
in vec2 aShape;              // radius, path length from soma
in float aCell;
in vec4 aBake;

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uPixels;       // pixels per unit at distance one

out vec3 vNormal;
out vec3 vWorld;
out vec3 vFlat;              // normal a thin tube shows on average
out vec4 vLook;              // coverage, thinness, ambient, key
flat out vec2 vCell;         // visibility, emphasis
`;

export const dendriteVertex = /* glsl */ `${HEAD}${CELL_DATA}${VERTEX_BODY}
uniform vec4 uReveal;        // selected cell body, strength of the cutaway
out vec3 vEmit;

/**
 * Branches of other cells that pass in front of the selected cell body are
 * drawn as threads, so what was selected can always be seen.
 */
float cutaway(vec3 p, float r) {
  vec3 axis = uReveal.xyz - cameraPosition;
  float len = length(axis);
  axis /= len;
  vec3 q = p - cameraPosition;
  float t = dot(q, axis);
  // A cone from the eye, 24 um wide at the cell: constant width on screen.
  float width = 24. * t / len;
  float gap = length(q - axis * t) - r;
  float keep = smoothstep(width * 0.75, width * 1.7, gap);
  float ahead = smoothstep(14., 34., len - t) * step(0., t);
  return mix(1., max(keep, 0.09), ahead * uReveal.w);
}

void main() {
  int cell = int(aCell + 0.5);
  vec4 look = texelFetch(uDisplay, ivec2(cell, 0), 0);
  float depth = -(viewMatrix * vec4(position, 1.)).z;
  float px = aShape.x * uPixels / max(depth, 1.);
  float minPx = 0.62;
  float r = aShape.x * max(1., minPx / max(px, 1e-4)) * smoothstep(0., 0.08, look.x);
  if (aShape.x <= 0.) r = 0.;
  if (uReveal.w > 0. && look.y < 0.9) r *= cutaway(position, r);
  vec3 world = position + aNormal * r;

  vec3 V = normalize(cameraPosition - position);
  vNormal = aNormal;
  vFlat = normalize(V - aTangent * dot(V, aTangent) + 1e-4);
  vWorld = world;
  vLook = vec4(min(1., px / minPx), 1. - smoothstep(0.7, 2.4, px), aBake.xy);
  vCell = look.xy;

  // One compartment per cell: the whole arbor shares the soma's potential.
  // Light is attenuated with distance only so the cell body stays legible.
  float reach = mix(0.17, 1., exp(-aShape.y / 120.));
  vEmit = signColor(texelFetch(uParams, ivec2(cell, 0), 0).w) * cellGlow(cell) * reach;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
}
`;

export const dendriteFragment = /* glsl */ `${HEAD}${ATMOSPHERE}${LIGHTING}
in vec3 vNormal;
in vec3 vWorld;
in vec3 vFlat;
in vec4 vLook;
in vec3 vEmit;
flat in vec2 vCell;
uniform vec3 cameraPosition;
uniform vec3 uTissue;
uniform float uPixels;
out vec4 outColor;

void main() {
  if (vCell.x < 0.02) discard;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec3 N = normalize(mix(normalize(vNormal), vFlat, vLook.y * 0.8));
  float height;
  float detail = smoothstep(2.2, 8., uPixels / dist);
  N = relief(vWorld, N, detail * (1. - vLook.y), 1.05, height);
  float ambient = vLook.z * mix(1., 0.74 + 0.52 * height, detail);
  vec3 lit = tissue(N, V, uTissue * (1. + 0.55 * vCell.y), ambient, vLook.w);
  float facing = clamp(dot(N, V), 0., 1.);
  // Light comes from inside: strongest where we look straight through.
  vec3 emit = vEmit * (0.35 + 0.65 * facing);
  float seen = vLook.x * mix(0.16, 1., vCell.x);
  float h = haze(dist);
  vec3 bg = backdrop(-V);
  vec3 c = mix(bg, lit, seen);
  c = mix(c, bg, h) + emit * vCell.x * vLook.x * (1. - 0.72 * h);
  outColor = vec4(c, 1.);
}
`;

export const axonVertex = /* glsl */ `${HEAD}${CELL_DATA}${VERTEX_BODY}
uniform float uVelocity;     // um per ms
uniform float uStructure;    // 0 hides axons at rest, 1 shows them
uniform float uEmphasis;     // 1 for the traced wiring of a selected cell
out float vPulse;
flat out vec3 vColor;

/** Brightness at distance s from the soma, given when the cell last fired. */
float pulseAt(int cell, float s) {
  vec4 a = texelFetch(uAges, ivec2(cell, 0), 0);
  vec4 b = texelFetch(uAges, ivec2(cell, 1), 0);
  const float lead = 5.;
  const float tail = 46.;
  vec4 da = a * uVelocity - s;
  vec4 db = b * uVelocity - s;
  vec4 pa = mix(clamp(1. + da / lead, 0., 1.), exp(-max(da, 0.) / tail), step(0., da));
  vec4 pb = mix(clamp(1. + db / lead, 0., 1.), exp(-max(db, 0.) / tail), step(0., db));
  float m = max(max(max(pa.x, pa.y), max(pa.z, pa.w)), max(max(pb.x, pb.y), max(pb.z, pb.w)));
  return m;
}

void main() {
  int cell = int(aCell + 0.5);
  vec4 look = texelFetch(uDisplay, ivec2(cell, 0), 0);
  float pulse = pulseAt(cell, aShape.y) * uActivity * look.x;
  float depth = -(viewMatrix * vec4(position, 1.)).z;
  float rest = aShape.x * uStructure;
  float base = max(rest, aShape.x * pulse) * (1. + 1.5 * pulse);
  float px = base * uPixels / max(depth, 1.);
  float minPx = max(mix(0.5, 1.15, pulse), 0.8 * uEmphasis);
  float r = base > 0. ? base * max(1., minPx / max(px, 1e-4)) : 0.;
  r *= smoothstep(0., 0.08, look.x);
  if (aShape.x <= 0.) r = 0.;
  vec3 world = position + aNormal * r;

  vec3 V = normalize(cameraPosition - position);
  vNormal = aNormal;
  vFlat = normalize(V - aTangent * dot(V, aTangent) + 1e-4);
  vWorld = world;
  vLook = vec4(min(1., px / minPx), 1. - smoothstep(0.7, 2.4, px), aBake.xy);
  vCell = look.xy;
  vPulse = pulse;
  vColor = signColor(texelFetch(uParams, ivec2(cell, 0), 0).w);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
}
`;

export const axonFragment = /* glsl */ `${HEAD}${ATMOSPHERE}${LIGHTING}
in vec3 vNormal;
in vec3 vWorld;
in vec3 vFlat;
in vec4 vLook;
in float vPulse;
flat in vec3 vColor;
flat in vec2 vCell;
uniform vec3 cameraPosition;
uniform vec3 uTissue;
uniform float uStructure;
uniform float uEmphasis;     // 1 for the traced wiring of a selected cell
uniform float uSolid;        // 1 in the opaque pass, 0 in the blended one
uniform float uPixels;
out vec4 outColor;

void main() {
  if (vCell.x < 0.02) discard;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec3 N = normalize(mix(normalize(vNormal), vFlat, vLook.y));
  float height;
  N = relief(vWorld * 1.6, N, smoothstep(3., 9., uPixels / dist) * (1. - vLook.y), 0.9, height);
  // Selected axons take on their sign colour so the wiring can be followed.
  float mark = max(vCell.y, uEmphasis);
  vec3 albedo = mix(uTissue, vColor * 0.9 + 0.12, mark * 0.8);
  vec3 lit = tissue(N, V, albedo, vLook.z, vLook.w) * (1. + 1.6 * mark);
  // Traced wiring must read through a thicket, so it does not sink into shadow.
  // It stays matte and far below the brightness of a spike.
  lit = mix(lit, max(lit, albedo * 0.34), uEmphasis);
  float h = haze(dist);
  // Sheer lines at a distance, solid fibres up close.
  float a = uStructure * mix(vLook.x, 1., uEmphasis) * mix(mix(1., 0.36, vLook.y), 1., mark) * mix(vCell.x * vCell.x, 1., uEmphasis);
  float glow = vPulse * vPulse;
  a = max(a, 0.55 * glow);
  bool opaque = a > 0.97;
  if (opaque != (uSolid > 0.5)) discard;
  float facing = clamp(dot(N, V), 0., 1.);
  vec3 emit = vColor * (3.6 * glow + 0.5 * vPulse) * (0.45 + 0.55 * facing) * (1. - 0.6 * h);
  // Premultiplied: structure blends, spikes add light.
  outColor = vec4(mix(lit, backdrop(-V), h) * a + emit, a);
}
`;
