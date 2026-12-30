import { Color, DoubleSide, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three'
import type { Inks } from '../atlas/states'

/**
 * The whole world is printed. Every surface is one of six inks; light only decides whether the shadow plate
 * overprints it. Solid first, halftone dots only in the midtones, and the dot grid is fixed to the paper (the screen).
 * Two states share the frame at a border: the cut between them runs upright through the paper.
 */
export const INK = { sky: 0, hot: 1, land: 2, deep: 3, key: 4, paper: 5 } as const
export type Ink = (typeof INK)[keyof typeof INK]

export const shared = {
  uInksA: { value: Array.from({ length: 6 }, () => new Color()) },
  uInksB: { value: Array.from({ length: 6 }, () => new Color()) },
  /** Where A ends and B begins, 0..1 from the left of the screen, and how sharp the cut is. */
  uSeam: { value: new Vector2(9, 9) },
  uSun: { value: new Vector3(0.4, 0.6, 0.5) },
  uSunB: { value: new Vector3(0.4, 0.6, 0.5) },
  uTime: { value: 0 },
  uWind: { value: 1 },
  uPitch: { value: 7 },
  uFog: { value: new Vector2(26, 150) },
  uFogAmt: { value: new Vector2(0.9, 0.9) },
  uNight: { value: new Vector2(0, 0) },
  uRes: { value: new Vector2(1, 1) },
  /** 0..1, one per plate: light inks, hot, shadow. Used when the world prints itself in. */
  uPlates: { value: new Vector3(1, 1, 1) },
  uCam: { value: new Vector3() },
  /** How the border in the picture is cut: 0 in dots, or in a way that belongs to these two places. See CUTS. */
  uCut: { value: 0 },
}
/** Borders with an idea of their own. Everywhere else two prints meet in dots. */
export const CUTS = { salt: 1, falls: 2, wave: 3, wheel: 4, burn: 5, snow: 6 } as const

const OTHER = new Color()
/** The inks of a place, and on the way to others, 0..1, if it changes while he is there. */
export function setInks(slot: 'uInksA' | 'uInksB', i: Inks, to: readonly string[] = [], much = 0) {
  const list = [i.sky, i.hot, i.land, i.deep, i.key, '#fffaf0']
  for (const [n, c] of list.entries()) {
    const ink = shared[slot].value[n]?.set(c).convertLinearToSRGB()
    if (much > 0 && to[n]) ink?.lerp(OTHER.set(to[n]).convertLinearToSRGB(), much)
  }
}

const COMMON = /* glsl */ `
precision highp float;
uniform vec3 uInksA[6]; uniform vec3 uInksB[6]; uniform vec2 uSeam; uniform float uPitch; uniform vec2 uRes; uniform vec3 uPlates; uniform float uTime; uniform float uCut;
float dots(vec2 frag, float tone, float pitch, float a) {
  float c = cos(a), s = sin(a);
  vec2 p = mat2(c, -s, s, c) * frag / pitch;
  float d = length(fract(p) - 0.5) * 1.42;
  float r = sqrt(clamp(tone, 0.0, 1.0)) * 1.06;
  float aa = 1.5 / pitch;
  return 1.0 - smoothstep(r - aa, r + aa, d);
}
vec3 inkA(int i) { return i == 0 ? uInksA[0] : i == 1 ? uInksA[1] : i == 2 ? uInksA[2] : i == 3 ? uInksA[3] : i == 4 ? uInksA[4] : uInksA[5]; }
vec3 inkB(int i) { return i == 0 ? uInksB[0] : i == 1 ? uInksB[1] : i == 2 ? uInksB[2] : i == 3 ? uInksB[3] : i == 4 ? uInksB[4] : uInksB[5]; }
// Two prints meet in one upright cut through the picture, a band of dots, the same for the ground, the hills and the sky.
float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
float jag(float y) { float i = floor(y); return mix(grain(vec2(i, 3.0)), grain(vec2(i + 1.0, 3.0)), fract(y)); }
// How far this dot is past the cut, in heights of the screen. y is up, t runs.
float past(vec2 f) {
  vec2 q = vec2(f.x - uSeam.x * uRes.x, f.y) / uRes.y; float y = q.y;
  if (abs(q.x) > 0.34) return q.x;
  if (uCut < 1.5) { // the sand breaks up into plates of salt
    vec2 c = vec2(f.x, f.y) / uRes.y * 11.0; vec2 i = floor(c); float m = 9.0; vec2 w = c;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 o = i + vec2(a, b); o += 0.5 + 0.42 * sin(vec2(dot(o, vec2(12.7, 31.1)), dot(o, vec2(26.9, 18.3)))); float d = length(c - o); if (d < m) { m = d; w = o; } }
    return w.x / 11.0 - uSeam.x * uRes.x / uRes.y + (grain(w * 7.0) - 0.5) * 0.16;
  }
  if (uCut < 2.5) { // it comes down in strands, like water
    float n = floor(q.x * 44.0 + 100.0); float a = (fract(q.x * 44.0 + 100.0) - 0.5) * 2.0;
    return (n - 99.5) / 44.0 + (y - 0.5) * 0.46 + (grain(vec2(n, 1.0)) - 0.5) * 0.12 + sin(uTime * 2.0 + n * 2.4) * 0.014 - (1.0 - sqrt(1.0 - a * a * 0.98)) * 0.012;
  }
  if (uCut < 3.5) return q.x + 0.045 * sin(uTime * 0.9) + 0.03 * sin(y * 11.0 + uTime * 1.3) + 0.012 * sin(y * 29.0 - uTime * 2.1); // the last wave
  if (uCut < 4.5) return length(vec2(q.x + 1.0, y - 0.42)) - 1.0; // the rim of a wheel
  if (uCut < 5.5) return q.x + (jag(y * 9.0 - uTime * 0.25) - 0.5) * 0.12 + (jag(y * 31.0) - 0.5) * 0.035 + (jag(y * 80.0) - 0.5) * 0.012; // burnt paper
  { float s = 0.075; vec2 g = vec2(q.x, y + uTime * 0.05) / s; g.x += 0.5 * mod(floor(g.y), 2.0); vec2 w = (floor(g) + 0.5) * s; vec2 d = (fract(g) - 0.5); // flakes as big as fists
    float r = clamp((q.x + 0.12) * 4.2, 0.0, 1.0) * 0.78; return q.x > 0.13 ? q.x : r - length(d); }
}
bool second(vec2 f) { return uCut > 0.5 ? past(f) > 0.0 : dots(f, (f.x / uRes.x - uSeam.x) * uSeam.y + 0.5, uPitch * 1.6, 0.35) > 0.5; }
// What the cut itself looks like: foam, a studded rim, glowing edges.
vec3 rim(vec3 col, vec2 f) {
  if (uCut < 0.5) return col;
  float d = past(f); vec3 white = vec3(1.0, 0.985, 0.94);
  if (uCut < 1.5 || uCut > 5.5) return col;
  if (uCut < 2.5) return d > 0.0 && d < 0.02 ? white : col;
  if (uCut < 3.5) return (d < 0.0 && d > -0.016) || (d < -0.03 && d > -0.036) ? white : col;
  if (uCut < 4.5) {
    if (d > 0.0 || d < -0.075) return col;
    vec2 q = vec2((f.x - uSeam.x * uRes.x) / uRes.y + 1.0, f.y / uRes.y - 0.42); float a = atan(q.y, q.x) * 26.0 + uSeam.x * 22.0;
    float stud = length(vec2((fract(a) - 0.5) / 26.0, d + 0.0375)); return stud < 0.011 ? uInksA[1] : d > -0.008 || d < -0.067 ? uInksA[4] : white;
  }
  if (d < 0.0 && d > -0.05) { float g = 1.0 + d / 0.05; return d > -0.012 ? mix(uInksA[4], vec3(0.05, 0.03, 0.04), 0.5) : mix(col, vec3(1.0, 0.55, 0.12), dots(f, g, uPitch, 0.785)); }
  return col;
}
`

export function printMaterial(opt: { ground?: number } = {}) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      ...shared,
      uGround: { value: opt.ground ?? -1 },
      /** The one ink of a sheet of ground. Below 0: every corner brings its own. */
      uFlat: { value: -1 },
      /** Which of the two prints in the picture this belongs to: 0 or 1. Below 0: both. */
      uMine: { value: -1 },
      uGlow: { value: new Vector4(0, 0, 0, 0) },
      /** Things that move through a place end where the place ends: no train runs on through the next state's sky. */
      uHome: { value: new Vector2(-1e6, 1e6) },
    },
    vertexShader: /* glsl */ `
      attribute float ink; attribute float sway;
      uniform float uTime; uniform float uWind;
      varying vec3 vW; varying vec3 vN; varying float vInk; varying float vD;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 w = modelMatrix * p;
        float g = sin(uTime * 1.3 + w.x * 0.35 + w.z * 0.5) + 0.5 * sin(uTime * 2.7 + w.x * 0.9);
        w.x += sway * g * 0.16 * uWind; w.y += sway * abs(g) * -0.03 * uWind;
        vW = w.xyz; vN = normalize(mat3(modelMatrix) * n); vInk = ink;
        vec4 mv = viewMatrix * w; vD = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON}
      uniform vec3 uSun; uniform vec3 uSunB; uniform vec2 uFog; uniform vec2 uFogAmt; uniform vec2 uNight; uniform float uGround; uniform float uFlat; uniform float uMine; uniform vec3 uCam; uniform vec4 uGlow; uniform vec2 uHome;
      varying vec3 vW; varying vec3 vN; varying float vInk; varying float vD;
      float line(float x, float w) { float f = abs(fract(x) - 0.5); float a = fwidth(x); return 1.0 - smoothstep(w - a, w + a, f); }
      void main() {
        if (vW.x < uHome.x || vW.x > uHome.y) discard;
        vec2 f = gl_FragCoord.xy;
        bool b = second(f);
        if (uMine > -0.5 && (b ? 1.0 : 0.0) != uMine) discard;
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        float lit = dot(n, b ? uSunB : uSun);
        int k = int((uFlat > -0.5 ? uFlat : vInk) + 0.5);
        float tone = 0.0;
        if (uGround > -0.5) {
          int g = int(uGround + 0.5);
          float far = smoothstep(18.0, 70.0, vD);
          if (g == 1) { tone = line(vW.z * 0.55 + sin(vW.x * 0.12) * 0.5, 0.17) * (1.0 - far); }
          else if (g == 2) { float r = line(vW.x * 0.42 + vW.z * 0.05, 0.24); k = r > 0.5 && far < 0.95 ? 1 : k; tone = (1.0 - r) * 0.35 * (1.0 - far); }
          else if (g == 3) {
            float w = sin(vW.x * 0.7 + sin(vW.z * 0.8 + uTime * 0.35) * 1.4) * sin(vW.z * 2.1 / (1.0 + vD * 0.03) + uTime * 0.6 + vW.x * 0.12);
            float glint = smoothstep(0.62, 0.7, w); if (glint > 0.5) k = 0; tone = smoothstep(0.1, -0.9, w) * 0.42;
          }
          else if (g == 4) {
            vec2 c = vW.xz * 0.34; vec2 i = floor(c); float m = 9.0, m2 = 9.0;
            for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 q = i + vec2(x, y); vec2 o = q + 0.5 + 0.38 * sin(vec2(dot(q, vec2(12.7, 31.1)), dot(q, vec2(26.9, 18.3)))); float d = length(c - o); if (d < m) { m2 = m; m = d; } else if (d < m2) m2 = d; }
            tone = (1.0 - smoothstep(0.03, 0.08 + fwidth(c.x), m2 - m)) * 0.55 * (1.0 - far);
          }
          else if (g == 5) { tone = line(vW.z * 0.9 + sin(vW.x * 0.35 + vW.z * 0.2) * 0.9, 0.11) * 0.5 * (1.0 - far); }
          else if (g == 6) { float a = line(vW.x * 0.11 + sin(vW.z * 0.2) * 0.12, 0.03) + line(vW.z * 0.15, 0.04); if (a > 0.5) k = 3; else { float s = line(vW.x * 1.1, 0.1); tone = s * 0.4 * (1.0 - far); } }
          else if (g == 7) { tone = smoothstep(0.55, 1.0, sin(vW.x * 0.21 + sin(vW.z * 0.3) * 2.0) * 0.5 + 0.5) * 0.22; }
          else if (g == 8) { float a = line(vW.x * 0.5 + step(0.5, fract(vW.z * 0.25)) * 0.5, 0.025) + line(vW.z * 0.5, 0.025); tone = min(1.0, a) * 0.8 * (1.0 - far); }
          else if (g == 9) { // grass in the shade of leaves: soft islands, and blades here and there
            float w = sin(vW.x * 0.55 + sin(vW.z * 0.8) * 1.4) * sin(vW.z * 0.95 + sin(vW.x * 0.37) * 1.7); tone = smoothstep(0.12, 0.42, w) * 0.5 * (1.0 - far);
            vec2 c = vec2(vW.x * 2.6 + vW.z * 0.6, vW.z * 1.5); float on = step(0.72, grain(c)); vec2 q = fract(c) - 0.5; tone = max(tone, on * step(abs(q.x + q.y * 0.3), 0.07) * step(abs(q.y), 0.36) * (1.0 - far)); }
        } else {
          // shadow plate: solid in the dark, dots through the midtones, clean in the light
          tone = lit < -0.12 ? 1.0 : smoothstep(0.34, -0.12, lit) * 0.92;
          // white walls stay white: their shadow is a tint, never a screen of dark dots
          if (k == 5) tone = tone > 0.5 ? 1.0 : 0.0;
        }
        vec3 base = b ? inkB(k) : inkA(k);
        vec3 deep = b ? inkB(3) : inkA(3);
        vec3 key = b ? inkB(4) : inkA(4);
        vec3 sky = b ? inkB(0) : inkA(0);
        // the hot ink in shade is a deeper version of itself: gold must not turn to mud
        vec3 over = k == 1 ? mix(base * 0.7, deep, 0.2) : k == 3 ? mix(key, deep, 0.25) : k == 4 ? key : k == 5 ? mix(vec3(1.0, 0.98, 0.94), sky * 0.8 + deep * 0.2, 0.62) : mix(base * deep, deep, 0.42);
        float sh = dots(f + 0.5 * uPitch, tone, uPitch, 0.785) * uPlates.z;
        vec3 col = mix(base, over, k == 4 ? 0.0 : sh);
        // distance turns everything into flat paper layers
        float amt = b ? uFogAmt.y : uFogAmt.x;
        float fog = clamp((vD - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
        fog = 1.0 - pow(1.0 - fog, 1.6); float q = 5.0; float st = floor(fog * q) / q; float fr = fract(fog * q);
        fog = (st + dots(f, fr, uPitch, 1.2) / q) * amt;
        col = mix(col, sky, fog);
        float night = b ? uNight.y : uNight.x;
        float pool = uGlow.w > 0.0 ? clamp(1.0 - length(vW - uGlow.xyz) / uGlow.w, 0.0, 1.0) : 0.0;
        float warm = dots(f, pool * 1.35, uPitch, 0.785) * night;
        vec3 dim = mix(col, col * (deep * 0.7 + 0.24) + key * 0.12, night * (k == 1 ? 0.12 : 0.74));
        col = mix(dim, mix(col, (b ? inkB(1) : inkA(1)), 0.22) * 1.05, warm);
        // the plates arrive one by one when the world is first printed
        float p1 = dots(f, uPlates.x * 1.2, uPitch * 2.0, 0.2); float p2 = k == 1 ? uPlates.y : 1.0;
        col = mix(vec3(1.0, 0.98, 0.94), col, p1 * p2);
        col = rim(col, f);
        col *= 0.982 + 0.036 * grain(f * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
}

/**
 * The paper edge of a cut-out: the figure in one flat ink, moved a little on the screen. Drawn all round behind him it
 * keeps him readable in front of any photograph, a black stage as well as a white sky.
 */
export function edgeMaterial() {
  return new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uOff: { value: new Vector2() } },
    vertexShader: /* glsl */ `
      uniform vec2 uOff;
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.xy += uOff * gl_Position.w; }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0, 0.965, 0.875, 1.0); }',
  })
}

/** Sky: a flat ink, a lighter band at the horizon, the real sun or moon, and the seam where the next state begins. */
export function skyMaterial() {
  return new ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...shared,
      uSunPos: { value: new Vector3(0.5, 0.6, 0.16) },
      uSunPosB: { value: new Vector3(0.5, 0.6, 0.16) },
      uHorizon: { value: 0.4 },
      uMoon: { value: new Vector2(0, 0) },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: /* glsl */ `
      ${COMMON}
      uniform vec3 uSunPos; uniform vec3 uSunPosB; uniform float uHorizon; uniform vec2 uNight; uniform vec2 uMoon;
      void main() {
        vec2 f = gl_FragCoord.xy; vec2 uv = f / uRes; float asp = uRes.x / uRes.y;
        bool b = second(f);
        vec3 sky = b ? uInksB[0] : uInksA[0]; vec3 hot = b ? uInksB[1] : uInksA[1]; vec3 deep = b ? uInksB[3] : uInksA[3]; vec3 key = b ? uInksB[4] : uInksA[4]; vec3 land = b ? uInksB[2] : uInksA[2];
        vec3 s = b ? uSunPosB : uSunPos; float night = b ? uNight.y : uNight.x; float moon = b ? uMoon.y : uMoon.x;
        float up = clamp((uv.y - uHorizon) / (1.0 - uHorizon), 0.0, 1.0);
        vec3 top = mix(mix(sky, sky * mix(land, vec3(1.0), 0.55), 0.7), mix(key, deep, 0.35), night);
        vec3 low = mix(mix(sky, vec3(1.0, 0.985, 0.95), 0.32), mix(deep, sky, 0.22), night);
        float t = smoothstep(0.0, 0.95, up); float st = floor(t * 4.0) / 4.0;
        vec3 col = mix(low, top, st + dots(f, fract(t * 4.0), uPitch, 0.785) * 0.25);
        vec2 d = (uv - s.xy) * vec2(asp, 1.0) / min(1.0, asp * 1.25); float r = length(d);
        float edge = 1.2 / uRes.y;
        // rings of dots around the sun, like heat on a label
        float ring = smoothstep(s.z * 2.7, s.z, r) * (1.0 - night * 0.55);
        col = mix(col, mix(low, hot, 0.5), dots(f, ring * 0.62, uPitch, 0.785) * (moon > 0.5 ? 0.25 : 0.8) * uPlates.y);
        vec3 disc = moon > 0.5 ? vec3(1.0, 0.985, 0.93) : hot;
        col = mix(col, disc, (1.0 - smoothstep(s.z - edge, s.z + edge, r)) * uPlates.y);
        if (night > 0.3) { vec2 c = floor(f / (uPitch * 2.4)); float h = grain(c * 3.1 + 7.0); if (h > 0.985 && up > 0.12) { float tw = 0.6 + 0.4 * sin(uTime * 2.0 + h * 900.0); col = mix(col, vec3(1.0, 0.98, 0.9), step(length(fract(f / (uPitch * 2.4)) - 0.5), 0.12) * tw * night); } }
        float p1 = dots(f, uPlates.x * 1.2, uPitch * 2.0, 0.2);
        col = mix(vec3(1.0, 0.98, 0.94), col, p1);
        col = rim(col, f);
        col *= 0.985 + 0.03 * grain(f * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
}

/** A real photograph that arrives as print: dots in the state's inks grow, join, and turn into the picture itself. */
export function photoMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...shared,
      uMap: { value: null },
      uMapSize: { value: new Vector2(1, 1) },
      uFocal: { value: new Vector2(0.5, 0.5) },
      uShow: { value: 0 },
      uFrom: { value: new Vector2(0.5, 0.6) },
      uUseB: { value: 0 },
      uZoom: { value: 1 },
      /** Where the photograph stands, 0..1 of the screen: from the left, to the right, up from the bottom. */
      uBox: { value: new Vector3(0, 1, 0) },
      /** How much of the screen above it is left to the logo and the button, 0..1 from the top. */
      uRoof: { value: 0 },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      ${COMMON}
      uniform sampler2D uMap; uniform vec2 uMapSize; uniform vec2 uFocal; uniform float uShow; uniform vec2 uFrom; uniform float uUseB; uniform float uZoom; uniform vec3 uBox; uniform float uRoof;
      vec2 cover(vec2 uv) {
        uv = clamp((uv - uBox.xz) / vec2(uBox.y - uBox.x, 1.0 - uBox.z - uRoof), 0.0, 1.0);
        float sa = (uBox.y - uBox.x) * uRes.x / (uRes.y * (1.0 - uBox.z - uRoof)), ma = uMapSize.x / uMapSize.y; vec2 s = sa > ma ? vec2(1.0, ma / sa) : vec2(sa / ma, 1.0); s /= uZoom;
        vec2 c = clamp(vec2(uFocal.x, 1.0 - uFocal.y), s * 0.5, 1.0 - s * 0.5) + (uv - 0.5) * s; return vec2(c.x, 1.0 - c.y);
      }
      void main() {
        vec2 f = gl_FragCoord.xy; vec2 uv = f / uRes; float asp = uRes.x / uRes.y;
        float r = length((uv - uFrom) * vec2(asp, 1.0)) / length(vec2(max(asp, 1.0), 1.0));
        float local = clamp(uShow * 2.5 - r * 1.05, 0.0, 1.5); // spreads out from the sun
        // the picture runs out in dots where his world begins
        float soft = 34.0 / uRes.x * uPitch / 6.0;
        float edge = uBox.z > 0.0 ? smoothstep(uBox.z - 0.005, uBox.z + 0.075, uv.y) : 1.0;
        if (uRoof > 0.001) edge *= smoothstep(1.0 - uRoof + 0.004, 1.0 - uRoof - 0.03, uv.y);
        if (uBox.x > 0.001) edge *= smoothstep(uBox.x, uBox.x + soft, uv.x);
        if (uBox.y < 0.999) edge *= smoothstep(uBox.y, uBox.y - soft, uv.x);
        if (local <= 0.0 || edge <= 0.0) discard;
        vec3 pic = texture2D(uMap, cover(uv)).rgb;
        float pitch = uPitch * 1.7; vec2 cell = pitch * vec2(1.0); float c = 0.7071; vec2 g = mat2(c, -c, c, c) * f / cell; vec2 mid = mat2(c, c, -c, c) * ((floor(g) + 0.5) * cell);
        vec3 av = texture2D(uMap, cover(mid / uRes)).rgb; float lum = dot(av, vec3(0.3, 0.59, 0.11));
        vec3 key = uUseB > 0.5 ? uInksB[4] : uInksA[4]; vec3 hot = uUseB > 0.5 ? uInksB[1] : uInksA[1]; vec3 deep = uUseB > 0.5 ? uInksB[3] : uInksA[3]; vec3 sky = uUseB > 0.5 ? uInksB[0] : uInksA[0];
        float sat = max(av.r, max(av.g, av.b)) - min(av.r, min(av.g, av.b));
        vec3 paper = lum > 0.62 ? sky : mix(sky, sat > 0.3 && av.r > av.b ? hot : mix(sky, deep, 0.6), 0.85);
        float grow = smoothstep(0.0, 0.55, local);
        float ground = dots(f, grow * 1.5 * edge, pitch, 0.785);
        vec3 print = mix(paper, key, dots(f, (1.0 - lum) * 0.95, pitch, 0.785));
        float real = smoothstep(0.62, 1.12, local);
        float turn = dots(f, real * 1.55 * smoothstep(0.0, 0.8, edge), pitch, 0.785);
        gl_FragColor = vec4(mix(print, pic, turn), ground);
      }`,
  })
}
