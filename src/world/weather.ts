import { AdditiveBlending, BufferAttribute, BufferGeometry, NormalBlending, Points, ShaderMaterial, Vector3 } from 'three'
import type { Place } from './places'
import { shared } from './print'

const N = 420
const KIND = { snow: 1, rain: 2, dust: 3, sparks: 4, fog: 5, petals: 6, spray: 7 } as const

/** One small cloud of points does all the weather, moved on the graphics chip. */
export class Weather {
  points: Points<BufferGeometry, ShaderMaterial>
  private amt = 0
  private kind = 0
  constructor() {
    const g = new BufferGeometry()
    const p = new Float32Array(N * 3)
    for (let i = 0; i < p.length; i++) p[i] = Math.random()
    g.setAttribute('position', new BufferAttribute(p, 3))
    this.points = new Points(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...shared, uKind: { value: 0 }, uAmt: { value: 0 }, uAt: { value: new Vector3() } },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uKind; uniform vec3 uAt; uniform vec2 uRes; varying float vA; varying float vS;
          void main() {
            vec3 q = position; float sp = 0.6 + fract(q.x * 91.7) * 0.8; float fall = uKind < 1.5 ? 0.075 : uKind < 2.5 ? 0.9 : uKind < 3.5 ? 0.0 : uKind < 4.5 ? -0.11 : uKind < 5.5 ? 0.0 : uKind < 6.5 ? 0.05 : -0.17;
            float drift = uKind < 1.5 ? 0.03 : uKind < 2.5 ? 0.05 : uKind < 3.5 ? 0.12 : uKind < 4.5 ? 0.03 : uKind < 5.5 ? 0.02 : uKind < 6.5 ? 0.07 : 0.01;
            // Spray stands low over the pool under the falls, and nowhere else.
            bool low = uKind > 6.5;
            vec3 b = vec3(34.0, low ? 5.0 : uKind > 3.5 && uKind < 4.5 ? 11.0 : 15.0, low ? 9.0 : 26.0);
            float wx = q.x * b.x - uTime * drift * b.x * sp; wx = mod(wx - uAt.x, b.x) - b.x * 0.5;
            float wy = fract(q.y - uTime * fall * sp) * b.y; float wz = q.z * b.z - (low ? 24.0 : 18.0);
            wx += sin(uTime * sp + q.z * 20.0) * (uKind == 2.0 ? 0.0 : 0.5);
            vec4 mv = viewMatrix * vec4(uAt.x + wx, wy, wz, 1.0); gl_Position = projectionMatrix * mv;
            float size = uKind < 1.5 ? 0.13 : uKind < 2.5 ? 0.42 : uKind < 3.5 ? 0.08 : uKind < 4.5 ? 0.085 : uKind < 5.5 ? 6.0 : low ? 4.6 : 0.13;
            // A drop that falls right in front of the glass is still a thin line.
            gl_PointSize = min(size * uRes.y / -mv.z * 1.1, uKind > 1.5 && uKind < 2.5 ? uRes.y * 0.055 : 420.0); vA = uKind > 3.5 && uKind < 4.5 ? 1.0 - wy / b.y : low ? sin(wy / b.y * 3.14) : 1.0; vS = sp;
          }`,
        fragmentShader: /* glsl */ `
          precision highp float; uniform float uKind; uniform float uAmt; uniform vec3 uInksA[6]; uniform vec3 uInksB[6]; uniform float uPitch; varying float vA; varying float vS;
          void main() {
            vec2 c = gl_PointCoord - 0.5; float r = length(c); float a;
            if (uKind > 1.5 && uKind < 2.5) a = step(abs(c.x + c.y * 0.08), 0.035);
            else if ((uKind > 4.5 && uKind < 5.5) || uKind > 6.5) { vec2 g = fract(mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / uPitch) - 0.5; a = step(length(g) * 1.6, (0.5 - r) * 1.25 * (uKind > 6.5 ? vA : 1.0)) * (uKind > 6.5 ? 1.0 : 0.72); }
            else a = step(r, 0.42);
            vec3 col = uKind > 3.5 && uKind < 4.5 ? vec3(1.0, 0.62, 0.16) : uKind > 5.5 && uKind < 6.5 ? uInksB[2] : uKind > 2.5 && uKind < 3.5 ? uInksB[0] : vec3(1.0, 0.985, 0.95);
            a *= uAmt * (uKind > 6.5 ? 1.0 : vA); if (a < 0.02) discard; gl_FragColor = vec4(col, a);
          }`,
      }),
    )
    this.points.frustumCulled = false
    this.points.renderOrder = 50
  }
  update(w: Place['weather'], x: number, dt: number, _t: number, reduced: boolean) {
    const k = w ? KIND[w] : 0
    const want = k && k === this.kind ? 1 : 0
    this.amt += (want - this.amt) * Math.min(1, dt * 2)
    if (this.amt < 0.03 && k !== this.kind) this.kind = k
    const m = this.points.material
    m.blending = this.kind === 4 ? AdditiveBlending : NormalBlending
    const u = m.uniforms as Record<string, { value: unknown }>
    if (u.uKind) u.uKind.value = this.kind
    if (u.uAmt) u.uAmt.value = this.amt
    if (u.uAt) (u.uAt.value as Vector3).set(x, 0, 0)
    this.points.visible = this.amt > 0.03 && !(reduced && this.kind === 2)
    this.points.geometry.setDrawRange(0, this.kind === 5 ? 26 : this.kind === 7 ? 34 : this.kind === 3 ? 160 : N)
  }
}
