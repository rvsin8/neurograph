import { ATMOSPHERE, CELL_DATA, HEAD, LIGHTING } from './common.ts';

export const somaVertex = /* glsl */ `${HEAD}${CELL_DATA}
in vec3 position;
in vec3 aNormal;
in float aCell;
in vec4 aBake;               // ambient, key, distance from centre / 40 um
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vBake;
out vec3 vEmit;
flat out vec2 vCell;

void main() {
  int cell = int(aCell + 0.5);
  vec4 look = texelFetch(uDisplay, ivec2(cell, 0), 0);
  vNormal = aNormal;
  vWorld = position;
  vBake = aBake.xyz;
  vCell = look.xy;
  vEmit = signColor(texelFetch(uParams, ivec2(cell, 0), 0).w) * cellGlow(cell);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

export const somaFragment = /* glsl */ `${HEAD}${ATMOSPHERE}${LIGHTING}
in vec3 vNormal;
in vec3 vWorld;
in vec3 vBake;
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
  vec3 N = normalize(vNormal);

  // Out along a dendrite the surface takes on the look of the tube it runs into.
  float stem = smoothstep(0.21, 0.36, vBake.z);
  float height;
  float detail = smoothstep(2.2, 8., uPixels / dist);
  N = relief(vWorld, N, detail, mix(1.9, 1.05, stem), height);
  float ambient = vBake.x * mix(1., mix(0.7 + 0.6 * height, 0.74 + 0.52 * height, stem), detail);
  vec3 lit = tissue(N, V, uTissue * (1. + 0.45 * vCell.y), ambient, vBake.y) + spotlight(N, V, uTissue, vCell.y);

  float facing = clamp(dot(N, V), 0., 1.);
  float core = exp(-vBake.z * 1.6);
  vec3 emit = vEmit * mix((0.22 + 0.78 * facing * facing) * mix(0.55, 1.25, core), (0.35 + 0.65 * facing) * 0.91, stem);

  float seen = mix(0.16, 1., vCell.x);
  float h = haze(dist);
  vec3 bg = backdrop(-V);
  vec3 c = mix(mix(bg, lit, seen), bg, h) + emit * vCell.x * (1. - 0.6 * h);
  outColor = vec4(c, 1.);
}
`;
