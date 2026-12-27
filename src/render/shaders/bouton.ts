import { ATMOSPHERE, CELL_DATA, CUTAWAY, HEAD, LIGHTING } from './common.ts';

/**
 * Synaptic boutons. Each one lights when its spike arrives and fades with the
 * synaptic time constant: the glow is the conductance trace of that synapse.
 */
export const boutonVertex = /* glsl */ `${HEAD}${CELL_DATA}
uniform vec3 cameraPosition;
${CUTAWAY}in vec3 position;            // unit sphere
in vec3 aSeat;
in vec4 aSynapse;            // presynaptic cell, postsynaptic cell, delay ms, size
in float aScale;             // current weight relative to intact
in vec2 aBake;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uPixels;
uniform float uTauE;
uniform float uTauI;
uniform float uStructure;
uniform float uRadius;
uniform float uFocus;        // selected cell, or -1
out vec3 vNormal;
out vec3 vWorld;
out vec2 vBake;
out vec3 vEmit;
out vec3 vTint;
out float vSeen;

void main() {
  int pre = int(aSynapse.x + 0.5);
  int post = int(aSynapse.y + 0.5);
  float s = texelFetch(uParams, ivec2(pre, 0), 0).w;
  float tau = s > 0. ? uTauE : uTauI;
  vec4 a = texelFetch(uAges, ivec2(pre, 0), 0) - aSynapse.z;
  vec4 b = texelFetch(uAges, ivec2(pre, 1), 0) - aSynapse.z;
  float g = dot(step(0., a) * exp(-max(a, 0.) / tau), vec4(1.)) + dot(step(0., b) * exp(-max(b, 0.) / tau), vec4(1.));
  g = min(g, 1.8) * min(aScale, 1.6) * uActivity;

  vec4 lookPre = texelFetch(uDisplay, ivec2(pre, 0), 0);
  vec4 lookPost = texelFetch(uDisplay, ivec2(post, 0), 0);
  float vis = min(lookPre.x, lookPost.x);
  float input_ = float(abs(float(post) - uFocus) < 0.5);
  float output_ = float(abs(float(pre) - uFocus) < 0.5);
  float focus = max(input_, output_);

  float rest = uStructure * mix(0.55, 1., focus);
  float size = uRadius * aSynapse.w * mix(0.45, 1., clamp(aScale, 0., 1.)) * (max(rest, min(g * 1.6, 1.)) + 0.4 * min(g, 1.) + 0.25 * focus);
  float depth = -(viewMatrix * vec4(aSeat, 1.)).z;
  float px = size * uPixels / max(depth, 1.);
  float minPx = mix(0.42, 1.35, clamp(max(g, focus * 0.8), 0., 1.));
  float r = size * max(1., minPx / max(px, 1e-4)) * smoothstep(0., 0.15, vis);
  if (focus < 0.5) r *= cutaway(aSeat, r);
  vec3 world = aSeat + position * r;
  vNormal = position;
  vWorld = world;
  vBake = aBake;
  vec3 c = signColor(s);
  vEmit = c * g * 2.5 * vis;
  vTint = mix(vec3(1.), c * 0.8 + 0.25, 0.35 + 0.65 * focus) * (1. + mix(1.4, 0.15, smoothstep(1.5, 6., px)) * focus);
  vSeen = min(1., px / minPx) * mix(0.16, 1., vis);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
}
`;

export const boutonFragment = /* glsl */ `${HEAD}${ATMOSPHERE}${LIGHTING}
in vec3 vNormal;
in vec3 vWorld;
in vec2 vBake;
in vec3 vEmit;
in vec3 vTint;
in float vSeen;
uniform vec3 cameraPosition;
uniform vec3 uTissue;
out vec4 outColor;

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec3 N = normalize(vNormal);
  vec3 lit = tissue(N, V, uTissue * vTint, vBake.x, vBake.y);
  float h = haze(dist);
  vec3 bg = backdrop(-V);
  float facing = clamp(dot(N, V), 0., 1.);
  outColor = vec4(mix(mix(bg, lit, vSeen), bg, h) + vEmit * (0.3 + 0.7 * facing) * (1. - 0.6 * h), 1.);
}
`;
