import { ATMOSPHERE, CELL_DATA, CUTAWAY, HEAD, LIGHTING } from './common.ts';

/** Spines grow in as the camera approaches, so they never pop. */
export const spineVertex = /* glsl */ `${HEAD}${CELL_DATA}
in vec3 position;            // unit spine along +y
in vec3 normal;
in vec4 aSeat;               // base, length
in vec3 aDirection;
in float aCell;
in vec2 aBake;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uReach;         // fully grown within x, gone beyond y
uniform vec3 cameraPosition;
${CUTAWAY}
out vec3 vNormal;
out vec3 vWorld;
out vec2 vBake;
out vec3 vEmit;
flat out vec2 vCell;

void main() {
  int cell = int(aCell + 0.5);
  vec4 look = texelFetch(uDisplay, ivec2(cell, 0), 0);
  float depth = -(viewMatrix * vec4(aSeat.xyz, 1.)).z;
  float grown = (1. - smoothstep(uReach.x, uReach.y, depth)) * smoothstep(0., 0.2, look.x);
  // A spine has nothing to sit on where its branch has been thinned.
  if (look.y < 0.9) grown *= smoothstep(0.75, 1., cutaway(aSeat.xyz, 0.));
  vec3 b = normalize(aDirection);
  vec3 a = normalize(abs(b.y) < 0.9 ? cross(b, vec3(0., 1., 0.)) : cross(b, vec3(1., 0., 0.)));
  vec3 c = cross(a, b);
  mat3 m = mat3(a, b, c);
  vNormal = m * normal;
  vWorld = aSeat.xyz + m * position * aSeat.w * grown;
  vBake = aBake * vec2(mix(0.55, 1., position.y), 1.);
  vCell = look.xy;
  vEmit = signColor(texelFetch(uParams, ivec2(cell, 0), 0).w) * cellGlow(cell) * 0.4;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`;

export const spineFragment = /* glsl */ `${HEAD}${ATMOSPHERE}${LIGHTING}
in vec3 vNormal;
in vec3 vWorld;
in vec2 vBake;
in vec3 vEmit;
flat in vec2 vCell;
uniform vec3 cameraPosition;
uniform vec3 uTissue;
out vec4 outColor;

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec3 N = normalize(vNormal);
  vec3 lit = tissue(N, V, uTissue * (1. + 0.45 * vCell.y), vBake.x, vBake.y) + spotlight(N, V, uTissue, vCell.y);
  float h = haze(dist);
  vec3 bg = backdrop(-V);
  float facing = clamp(dot(N, V), 0., 1.);
  outColor = vec4(mix(mix(bg, lit, mix(0.16, 1., vCell.x)), bg, h) + vEmit * vCell.x * (0.4 + 0.6 * facing) * (1. - 0.6 * h), 1.);
}
`;
