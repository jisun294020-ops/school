// 낙서(선 묶음)를 3D 장난감으로 부풀리고 움직이는 코드. 좌표: 바닥 y=0, 화면 세로가 10칸.
const INK = '#1c1b22', TAU = Math.PI * 2, VH = 10, FLOOR = 8, T3 = window.THREE;
const PENS = [['검정', INK], ['빨강', '#e8332a'], ['노랑', '#ffb800'], ['초록', '#21a04a'], ['파랑', '#2b6be4'], ['보라', '#8a3fd1'], ['분홍', '#ff6fa5']];
const CALM = matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const hex = (c, d) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c || '') ? c : d;
const FX = {
  fire: ['#ff3d0a', '#ff9a00', '#ffd640'], water: ['#1f7fe8', '#66bdff'], ice: ['#7fd6ff', '#d5f4ff'], electric: ['#ffc400', '#fff04d'], star: ['#ffb800', '#ff6fa5', '#2b6be4'],
  heart: ['#ff3f7f', '#ff8db5'], smoke: ['#c9ccd6', '#f2f3f7'], leaf: ['#21a04a', '#8ccf4d'], note: ['#8a3fd1', '#2b6be4'], ink: [INK, '#3b3946'], bubble: ['#8fdcff', '#ffc0da'], zzz: ['#2b6be4', '#8a3fd1'], food: ['#ff8a1f', '#e8332a', '#ffd02e']
};

// ── 선 데이터 ──
// AI가 보낸 한 획(100x100 칸)
function toStroke(o) {
  let p = [];
  if (Array.isArray(o.e) && o.e.length >= 3) {
    const [x, y, rx, ry = rx] = o.e.map(v => num(v));
    for (let i = 0; i <= 24; i++) p.push(x + Math.cos(i / 24 * TAU - 1.6) * rx, y + Math.sin(i / 24 * TAU - 1.6) * ry);
  } else if (Array.isArray(o.p)) p = o.p.flat().map(v => num(v));
  if (p.length % 2) p.pop();
  if (p.length < 4) return null;
  return { c: hex(o.c, INK), f: hex(o.f, null), w: clamp(num(o.w, 3), 1, 10) / 100, k: !!o.k, part: String(o.part || 'body').slice(0, 12), p: p.slice(0, 240).map(v => clamp(v, -30, 130) / 100 - .5) };
}
function bbox(strokes) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const s of strokes) for (let i = 0; i < s.p.length; i += 2) { a = Math.min(a, s.p[i]); c = Math.max(c, s.p[i]); b = Math.min(b, s.p[i + 1]); d = Math.max(d, s.p[i + 1]); }
  return { x: a, y: b, w: c - a, h: d - b, cx: (a + c) / 2, cy: (b + d) / 2 };
}
const kindOf = p => (/^(leg|arm|wing|tail|head|eye)/.exec(p || '') || ['body'])[0];
function isClosed(s) {
  const p = s.p, n = p.length; if (n < 8) return false;
  const b = bbox([s]), gap = Math.hypot(p[0] - p[n - 2], p[1] - p[n - 1]); let len = 0;
  for (let i = 2; i < n; i += 2) len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return gap < Math.max(b.w, b.h) * .24 && Math.min(b.w, b.h) > .02 && len > (b.w + b.h) * 1.1;
}
// 부위 추측: AI 답이 없을 때 사용
function guessParts(strokes) {
  const ar = s => { const b = bbox([s]); return b.w * b.h + Math.max(b.w, b.h) * .05; };
  const main = [...strokes].sort((p, q) => ar(q) - ar(p))[0], m = bbox([main]); let leg = 0, arm = 0, eye = 0;
  for (const s of strokes) {
    s.part = 'body'; if (s === main) continue; const b = bbox([s]);
    if (Math.max(b.w, b.h) < .16 && b.cy < m.cy && b.cx > m.x && b.cx < m.x + m.w && b.cy > m.y) { s.part = 'eye'; eye++; }
    else if (b.y + b.h > m.y + m.h + .03 && b.cy > m.cy && ar(s) < ar(main) * .5) s.part = 'leg' + (++leg);
    else if ((b.x < m.x - .03 || b.x + b.w > m.x + m.w + .03) && ar(s) < ar(main) * .5) s.part = 'arm' + (++arm);
  }
  return { leg, arm, eye };
}

// ── 3D 재료 ──
const col = c => new T3.Color(c).convertSRGBToLinear(), mats = {};
const tint = (c, k) => '#' + new T3.Color(c).lerp(new T3.Color('#fff'), k).getHexString();
function vinyl(c) { return mats[c] ||= new T3.MeshPhysicalMaterial({ color: col(c), roughness: .3, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: .55 }); }

// 획을 촘촘한 점으로
function dense(s) {
  const p = s.p, pts = [];
  for (let i = 0; i < p.length; i += 2) { const q = pts[pts.length - 1]; if (!q || Math.hypot(p[i] - q.x, p[i + 1] - q.y) > .012) pts.push(new T3.Vector3(p[i], p[i + 1], 0)); }
  if (pts.length < 2) pts.push(new T3.Vector3(p[0] + .015, p[1] + .015, 0));
  const closed = isClosed(s); if (closed && pts.length > 3 && pts[0].distanceTo(pts[pts.length - 1]) < .04) pts.pop();
  let out;
  if (s.k) { out = []; const L = closed ? pts.length : pts.length - 1; for (let i = 0; i < L; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], n = Math.max(1, Math.round(a.distanceTo(b) / .035)); for (let j = 0; j < n; j++) out.push(a.clone().lerp(b, j / n)); } if (!closed) out.push(pts[pts.length - 1]); }
  else { const cv = new T3.CatmullRomCurve3(pts, closed, 'centripetal'), n = clamp(Math.round(cv.getLength() / .03), 8, 110); out = cv.getSpacedPoints(n); if (closed) out.pop(); }
  return { pts: out, closed };
}
// 닫힌 모양을 풍선처럼 부풀린 높이 지도
function puff(poly) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, area = 0;
  poly.forEach((q, i) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); const r = poly[(i + 1) % poly.length]; area += q.x * r.y - r.x * q.y; });
  const c = Math.max(x1 - x0, y1 - y0) / 50; x0 -= c * 1.5; y0 -= c * 1.5;
  const nx = Math.ceil((x1 - x0) / c) + 3, ny = Math.ceil((y1 - y0) / c) + 3, inn = new Uint8Array(nx * ny), u = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * c, y = y0 + j * c; let k = false;
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const A = poly[a], B = poly[b]; if ((A.y > y) !== (B.y > y) && x < (B.x - A.x) * (y - A.y) / (B.y - A.y) + A.x) k = !k; }
    if (k && i && j && i < nx - 1 && j < ny - 1) inn[j * nx + i] = 1;
  }
  for (let it = 0; it < 95; it++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const n = j * nx + i; if (inn[n]) u[n] += 1.87 * ((u[n - 1] + u[n + 1] + u[n - nx] + u[n + nx] + 4 * c * c) / 4 - u[n]); }
  const own = u.map(v => Math.sqrt(Math.max(0, v)) * .62), z = own.slice();
  const at = (x, y) => { const i = (x - x0) / c, j = (y - y0) / c, a = Math.floor(i), b = Math.floor(j); if (a < 0 || b < 0 || a >= nx - 1 || b >= ny - 1) return 0; const s = i - a, t = j - b, n = b * nx + a; return (z[n] * (1 - s) + z[n + 1] * s) * (1 - t) + (z[n + nx] * (1 - s) + z[n + nx + 1] * s) * t; };
  return { x0, y0, c, nx, ny, inn, z, own, at, poly, area: Math.abs(area) / 2 };
}
function puffGeo(F, under, back) {
  const { nx, ny, inn, own: z, c, x0, y0, poly } = F, id = new Int32Array(nx * ny).fill(-1), P = [], I = [];
  const add = n => {
    if (id[n] >= 0) return id[n]; let x = x0 + (n % nx) * c, y = y0 + Math.floor(n / nx) * c, h = z[n];
    if (!inn[n]) { let best = 1e9, bx = x, by = y; for (let a = 0; a < poly.length; a++) { const A = poly[a], B = poly[(a + 1) % poly.length], dx = B.x - A.x, dy = B.y - A.y, k = clamp(((x - A.x) * dx + (y - A.y) * dy) / (dx * dx + dy * dy || 1), 0, 1), qx = A.x + dx * k, qy = A.y + dy * k, d = (qx - x) ** 2 + (qy - y) ** 2; if (d < best) { best = d; bx = qx; by = qy; } } x = bx; y = by; h = 0; }
    P.push(x, -y, back ? -h : under(x, y) + h); return id[n] = P.length / 3 - 1;
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const n = j * nx + i, q = [n, n + 1, n + nx + 1, n + nx]; if (!q.some(k => inn[k])) continue; const [a, b, d, e] = q.map(add); back ? I.push(a, b, d, a, d, e) : I.push(a, d, b, a, e, d); }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

class Actor {
  constructor(strokes, x = 0, y = 0, size = 1) {
    Object.assign(this, { strokes, x, y, z: 0, size, rot: 0, yaw: 0, tilt: 0, sx: 1, sy: 1, depth: 1, w: 1, h: 1, walk: 0, gait: 'walk', seed: Math.random() * 99, status: '', shiver: 0, spin: 0, worn: [], fields: [], look: null });
    this.root = new T3.Group(); this.body = new T3.Group(); this.root.add(this.body); World.scene.add(this.root); World.actors.add(this); this.meshes = []; this.parts = {};
  }
  // 좌표를 캐릭터 중심 기준으로 맞춘다. 보이는 자리는 그대로.
  settle() {
    const b = bbox(this.strokes), m = Math.max(b.w, b.h, .04);
    this.x += b.cx * this.size; this.y -= b.cy * this.size; this.size *= m; this.w = b.w / m; this.h = b.h / m;
    for (const s of this.strokes) { s.w /= m; s.p = s.p.map((v, i) => (v - (i % 2 ? b.cy : b.cx)) / m); }
    this.build(); return this;
  }
  clear() { for (const m of this.meshes) { m.geometry.dispose(); m.parent && m.parent.remove(m); } this.meshes = []; this.fields = []; this.parts = {}; while (this.body.children.length) this.body.remove(this.body.children[0]); this.eyes = null; }
  build() {
    const had = this.eyes && this.eyes.userData; this.clear();
    const core = this.strokes.filter(s => kindOf(s.part) === 'body'), b = bbox(core.length ? core : this.strokes), g = {};
    this.strokes.forEach(s => (g[s.part] ||= []).push(s));
    let legs = 0, arms = 0, n = 0;
    for (const [name, ss] of Object.entries(g)) {
      let best = 1e9, j = [b.cx, b.cy]; const kind = kindOf(name);
      for (const s of ss) for (let i = 0; i < s.p.length; i += 2) { const d = (s.p[i] - b.cx) ** 2 + (s.p[i + 1] - b.cy) ** 2; if (d < best) { best = d; j = [s.p[i], s.p[i + 1]]; } }
      const G = new T3.Group(), z = kind === 'leg' ? (legs++ % 2 ? .05 : -.03) : kind === 'arm' ? (arms++ % 2 ? .05 : -.02) : kind === 'tail' ? -.08 : 0;
      G.position.set(j[0], -j[1], z); this.body.add(G); this.parts[name] = { g: G, x: j[0], y: -j[1], n: n++, kind, z };
      if (/leg|arm|wing|tail/.test(kind)) { const dx = b.cx - j[0], dy = j[1] - b.cy, l = Math.hypot(dx, dy) || 1, k = Math.min(.13, l * .7) / l, s = ss[0], r = clamp(s.w * .64, .011, .075), m = new T3.Mesh(new T3.TubeGeometry(new T3.LineCurve3(new T3.Vector3(), new T3.Vector3(dx * k, dy * k, 0)), 1, r, 9), vinyl(s.c)), c = new T3.Mesh(new T3.SphereGeometry(r * 1.02, 10, 8), vinyl(s.c)); m.castShadow = true; G.add(m, c); this.meshes.push(m, c); }
    }
    const info = this.strokes.map(s => { const d = dense(s); return { s, d, F: d.closed || s.f ? puff(d.pts) : null }; });
    this.fields = info.filter(i => i.F); [...this.fields].sort((p, q) => q.F.area - p.F.area).forEach(q => this.stack(q)); info.forEach(i => this.stroke(i)); this.face = [b.cx, b.y + b.h * .3];
    if (had) this.addEyes(had.x, had.y, had.r);
  }
  // 이 획 밑에 깔린 더 큰 면들의 표면 높이
  under(s, F) {
    const big = this.fields.filter(q => q.s !== s && (!F || q.F.area > F.area * 1.1) && (kindOf(q.s.part) === 'body' || q.s.part === s.part || kindOf(q.s.part) === 'head'));
    return (x, y) => { let h = 0; for (const q of big) h = Math.max(h, q.F.at(x, y)); return h; };
  }
  stack({ s, F }) { const un = this.under(s, F); for (let n = 0; n < F.z.length; n++) if (F.inn[n]) F.z[n] = F.own[n] + un(F.x0 + n % F.nx * F.c, F.y0 + Math.floor(n / F.nx) * F.c); }
  stroke({ s, d, F }) {
    const under = this.under(s, F);
    const P = this.parts[s.part], par = P ? P.g : this.body, ox = P ? P.x : 0, oy = P ? P.y : 0, out = [];
    const put = (geo, mat) => { geo.translate(-ox, -oy, 0); const m = new T3.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; par.add(m); this.meshes.push(m); out.push(m); return m; };
    const r = clamp(s.w * .64, .011, .075); let zs = d.pts.map(q => { const h = under(q.x, q.y); return h ? h + r * .3 : 0; });
    for (let k = 0; k < 2; k++) zs = zs.map((v, i) => (v * 2 + (zs[i - 1] ?? v) + (zs[i + 1] ?? v)) / 4);
    const v = d.pts.map((q, i) => new T3.Vector3(q.x, -q.y, zs[i])), cv = new T3.CatmullRomCurve3(v, d.closed);
    const tube = put(new T3.TubeGeometry(cv, clamp(v.length * 2, 10, 170), r, 9, d.closed), vinyl(s.c)); tube.userData.curve = cv; tube.userData.n = tube.geometry.index.count;
    if (!d.closed) for (const q of [v[0], v[v.length - 1]]) { const c = new T3.SphereGeometry(r, 10, 8); c.translate(q.x, q.y, q.z); const m = put(c, vinyl(s.c)); m.userData.cap = q === v[0] ? 0 : 1; }
    if (F) { const c = d.pts.reduce((a, q) => [a[0] + q.x / d.pts.length, a[1] + q.y / d.pts.length], [0, 0]), nested = under(c[0], c[1]) > .01, mat = vinyl(s.f || (s.c === INK ? '#ffffff' : tint(s.c, .14)));
      put(puffGeo(F, under, false), mat).userData.fill = 1; if (!nested) put(puffGeo(F, under, true), mat).userData.fill = 1; }
    return out;
  }
  // AI가 그리는 획을 눈앞에서 하나씩 긋는다
  async drawLive(s) {
    const d = dense(s), i = { s, d, F: d.closed || s.f ? puff(d.pts) : null }; this.strokes.push(s); if (i.F) { this.fields.push(i); this.stack(i); }
    const ms = this.stroke(i), tube = ms[0], caps = ms.filter(m => m.userData.cap !== undefined), fills = ms.filter(m => m.userData.fill); fills.forEach(m => m.scale.z = .001); fills.forEach(m => m.visible = false); caps.forEach(c => c.visible = false);
    await tween(clamp(d.pts.length * 9, 110, 420), k => {
      tube.geometry.setDrawRange(0, Math.floor(tube.userData.n * k / 6) * 6); if (caps[0]) caps[0].visible = true;
      const q = tube.userData.curve.getPoint(clamp(k, 0, 1)); tube.localToWorld(q); World.pencilAt(q);
    }, x => x);
    caps.forEach(c => c.visible = true); fills.forEach(m => m.visible = true); if (fills.length) tween(260, k => fills.forEach(m => m.scale.z = Math.max(.001, k)), back);
  }
  addEyes(x, y, r) {
    const E = new T3.Group(); let h = 0; for (const q of this.fields) h = Math.max(h, q.F.at(x, y)); E.position.set(x, -y, h); E.userData = { x, y, r };
    E.balls = [-1, 1].map(k => { const b = new T3.Group(), w = new T3.Mesh(new T3.SphereGeometry(r, 24, 18), vinyl('#ffffff')), p = new T3.Mesh(new T3.SphereGeometry(r * .56, 18, 14), vinyl('#16151b')), l = new T3.Mesh(new T3.SphereGeometry(r * .15, 8, 6), new T3.MeshBasicMaterial({ color: '#fff' })); p.position.z = r * .56; l.position.set(r * .2, r * .24, r * 1.04); w.castShadow = true; b.add(w, p, l); b.position.x = k * r * 1.02; E.add(b); return b; });
    this.body.add(E); this.eyes = E; return E;
  }
  wear(it, slot) {
    const at = { hand: [this.w * .46, 0, .16], head: [this.face[0], this.h / 2 + .08, .04], body: [0, -.04, .3], feet: [0, -this.h / 2 + .06, .2] }[slot] || [this.w * .46, 0, .16];
    World.actors.delete(it); it.root.position.set(at[0] + this.worn.length * .04, at[1], at[2] + this.worn.length * .04); it.root.rotation.set(0, 0, 0); it.root.scale.setScalar(slot === 'hand' ? .62 : .5); it.body.position.set(0, 0, 0); it.body.scale.setScalar(1); this.body.add(it.root); this.worn.push(it);
    if (this.worn.length > 4) { const o = this.worn.shift(); o.root.parent.remove(o.root); }
  }
  get stand() { return this.h * this.size / 2 + (this.gait === 'fly' ? this.size * .3 : 0); }
  get top() { return this.y + this.h * this.size / 2; }
  update(t, dt) {
    const R = this.root, sl = this.status === 'frozen' ? 0 : this.status === 'asleep' ? .3 : 1, k = CALM ? .25 : 1; this.spin += dt * this.walk * 6;
    const hop = this.walk && this.gait === 'hop' ? Math.abs(Math.sin(t * 9)) * .5 : this.walk && this.gait === 'walk' ? Math.abs(Math.sin(t * 13)) * .1 : 0, fly = this.gait === 'fly' ? Math.sin(t * 3 + this.seed) * .16 * sl : 0;
    const br = Math.sin(t * 3 + this.seed) * .022 * sl * k, j = this.shiver * k;
    R.position.set(this.x + rnd(-j, j), this.y - this.h * this.size / 2 + hop + fly, this.z);
    R.rotation.set(this.tilt, this.yaw + Math.sin(t * .9 + this.seed) * .13 * sl * k, this.rot + (this.gait === 'slither' ? Math.sin(t * 8) * .09 * this.walk : 0));
    const q = this.size; R.scale.set(q * this.sx * (1 - br), q * this.sy * (1 + br), q * Math.max(.02, this.depth)); this.body.position.y = this.h / 2;
    for (const p of Object.values(this.parts)) {
      const ph = p.n * 2.4; let r = 0, rx = 0;
      if (p.kind === 'leg') { r = Math.sin(t * 13 + p.n * Math.PI) * .42 * this.walk + Math.sin(t * 2 + ph) * .03; rx = Math.cos(t * 13 + p.n * Math.PI) * .3 * this.walk; }
      if (p.kind === 'arm') { r = Math.sin(t * (3.4 + this.walk * 7) + ph) * (.2 + this.walk * .3); rx = Math.sin(t * 2.7 + ph) * .25; }
      if (p.kind === 'wing') { p.g.rotation.y = Math.sin(t * 15) * .75 * sl * (Math.sign(p.x) || 1); r = Math.sin(t * 15) * .15; }
      if (p.kind === 'tail') r = Math.sin(t * 6) * .3;
      if (p.kind === 'head') { r = Math.sin(t * 2.2) * .05; rx = Math.sin(t * 1.7) * .06; }
      if (p.kind === 'eye') p.g.scale.y = this.status === 'asleep' || (t + this.seed) % 3.4 < .13 ? .12 : 1;
      p.g.rotation.z = r * sl * k; p.g.rotation.x = rx * sl * k;
    }
    if (this.eyes) { const blink = this.status === 'asleep' || (t + this.seed) % 3.4 < .13; this.eyes.scale.setScalar(this.eyePop ?? 1); for (const b of this.eyes.balls) { b.scale.y = blink ? .1 : 1; if (this.look) { const dx = this.look.x - this.x, dy = this.look.y - this.y, d = Math.hypot(dx, dy) || 1; b.rotation.y = dx / d * .6 - R.rotation.y; b.rotation.x = -dy / d * .5; } } }
  }
  // 획 하나하나가 부품처럼 튀어 흩어진다
  explode() {
    World.scene.updateMatrixWorld(true); const c = new T3.Vector3(this.x, this.y, this.z);
    for (const m of [...this.meshes, ...(this.eyes ? this.eyes.balls : []), ...this.worn.map(w => w.root)]) {
      World.scene.attach(m); const g = m.geometry; let o = new T3.Vector3(); if (g) { g.computeBoundingBox(); g.boundingBox.getCenter(o); g.translate(-o.x, -o.y, -o.z); m.localToWorld(o); m.position.copy(o); } else o.copy(m.position);
      const v = o.sub(c).multiplyScalar(2.2); World.debris.push({ m, v: new T3.Vector3(v.x + rnd(-2.4, 2.4), rnd(3, 9), v.z + rnd(-1, 4)), r: new T3.Vector3(rnd(-7, 7), rnd(-7, 7), rnd(-7, 7)), life: 4 });
    }
    this.meshes = []; this.eyes = null; this.gone();
  }
  gone() { World.actors.delete(this); this.clear(); this.root.parent && this.root.parent.remove(this.root); }
  data() { return { p: this.strokes.map(s => ({ ...s, p: s.p.map(v => +v.toFixed(3)), w: +s.w.toFixed(4) })), eyes: this.eyes ? this.eyes.userData : null, gait: this.gait }; }
  static from(d, x, y, size) { const a = new Actor(d.p.map(s => ({ ...s, p: [...s.p] })), x, y, size).settle(); a.gait = d.gait || 'walk'; if (d.eyes) a.addEyes(d.eyes.x, d.eyes.y, d.eyes.r); return a; }
}

// ── 시간 ──
const tws = [], io = x => x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2, out = x => 1 - (1 - x) ** 3, inn = x => x * x * x, back = x => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
const elastic = x => x === 0 || x === 1 ? x : 2 ** (-9 * x) * Math.sin((x * 9 - .75) * TAU / 3) + 1;
const tween = (ms, fn, ease = io) => new Promise(r => tws.push({ t: 0, ms, fn, ease, r }));
const wait = ms => tween(ms, () => { });
function go(o, to, ms, ease = io, arc = 0) { const from = {}; if (arc && !('y' in to)) to = { ...to, y: o.y }; for (const k in to) from[k] = o[k]; return tween(ms, (k, raw) => { for (const p in to) o[p] = mix(from[p], to[p], k); if (arc) o.y += Math.sin(raw * Math.PI) * arc; }, ease); }

// ── 무대 ──
const World = {
  actors: new Set(), debris: [], bits: {}, slow: 1, t: 0, shake: 0, cam: { yaw: 0, pitch: 0, dist: 1, tx: 0, ty: 0 }, VW: 14, onFrame: null,
  init(cv) {
    const R = this.R = new T3.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
    R.outputEncoding = T3.sRGBEncoding; R.toneMapping = T3.LinearToneMapping; R.toneMappingExposure = 1; R.shadowMap.enabled = true; R.shadowMap.type = T3.PCFSoftShadowMap; R.physicallyCorrectLights = false;
    this.ratio = Math.min(devicePixelRatio || 1, 2); R.setPixelRatio(this.ratio);
    const S = this.scene = new T3.Scene(); S.background = new T3.Color('#ffffff'); this.camera = new T3.PerspectiveCamera(35, 1, .5, 90); this.D = 5 / Math.tan(35 * Math.PI / 360);
    // 스튜디오 조명판이 비치는 반사
    const E = new T3.Scene(); E.background = col('#dfe8f4'); const panel = (x, y, z, w, h, k, c = '#fff') => { const m = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ color: col(c).multiplyScalar(k), side: T3.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); E.add(m); };
    panel(-6, 7, 6, 5, 5, 7); panel(8, 3, 4, 2, 8, 4, '#ffe9c9'); panel(-9, 0, -2, 3, 9, 2.4, '#bcd8ff'); panel(0, -8, 0, 20, 20, .55, '#f4efe6');
    const pm = new T3.PMREMGenerator(R); S.environment = pm.fromScene(E, .03).texture;
    S.add(new T3.HemisphereLight('#e6f0ff', '#e9dccb', .2)); const L = this.sun = new T3.DirectionalLight('#fff4e2', .82); L.position.set(-7, 14, 10); L.castShadow = true; L.shadow.mapSize.set(2048, 2048); L.shadow.radius = 5; L.shadow.bias = -.0006; L.shadow.normalBias = .07; S.add(L, L.target);
    this.glow = new T3.PointLight('#ff7a1a', 0, 14, 1.6); this.glow.position.set(0, 2, 2); S.add(this.glow);
    this.paper(); this.props(); this.pencil = this.makePencil('#ffb800', 1); this.pencil.visible = false; S.add(this.pencil); this.makeBits();
  },
  // 바닥에서 벽으로 휘어 올라가는 모눈종이
  paper() {
    const c = document.createElement('canvas'), n = c.width = c.height = 1024, g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(120,130,150,${Math.random() * .05})`; g.fillRect(Math.random() * n, Math.random() * n, rnd(1, 4), 1); }
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 4 ? '#c7daf3' : '#8fb6e8'; const w = i % 4 ? 3 : 4; g.fillRect(i * 128, 0, w, n); g.fillRect(0, i * 128, n, w); }
    const tx = this.tex = new T3.CanvasTexture(c); tx.encoding = T3.sRGBEncoding; tx.wrapS = tx.wrapT = T3.RepeatWrapping; tx.anisotropy = 8;
    const prof = [], r = 5; for (let z = 14; z > -3; z -= 1) prof.push([z, 0]); for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI / 2; prof.push([-3 - Math.sin(a) * r, r - Math.cos(a) * r]); } for (let y = 6; y < 34; y += 2) prof.push([-8, y]);
    const P = [], U = [], I = []; let len = 0; prof.forEach(([z, y], i) => { if (i) len += Math.hypot(z - prof[i - 1][0], y - prof[i - 1][1]); P.push(-45, y, z, 45, y, z); U.push(-45 / 6.4, len / 6.4, 45 / 6.4, len / 6.4); if (i) { const a = i * 2 - 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); } });
    const q = new T3.BufferGeometry(); q.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new T3.Float32BufferAttribute(U, 2)); q.setIndex(I); q.computeVertexNormals();
    const m = new T3.Mesh(q, new T3.MeshStandardMaterial({ map: tx, color: col('#f3f5f9'), roughness: .95, envMapIntensity: .62 })); m.receiveShadow = true; this.scene.add(m);
  },
  makePencil(c, s) {
    const G = new T3.Group(), add = (geo, m, y) => { const k = new T3.Mesh(geo, m); k.position.y = y; k.castShadow = true; G.add(k); }, flat = (c, metal) => new T3.MeshPhysicalMaterial({ color: col(c), roughness: metal ? .25 : .4, metalness: metal || 0, clearcoat: metal ? 0 : .8, flatShading: !metal });
    add(new T3.ConeGeometry(.075, .2, 6), flat('#222'), .1); G.children[0].rotation.x = Math.PI; const w = new T3.CylinderGeometry(.24, .07, .5, 6); add(w, flat('#f2c894'), .42); add(new T3.CylinderGeometry(.24, .24, 3, 6), flat(c), 2.16); add(new T3.CylinderGeometry(.25, .25, .34, 20), flat('#cfd4dc', .9), 3.8); add(new T3.CylinderGeometry(.23, .23, .4, 20), flat('#ff7fa8'), 4.15); G.scale.setScalar(s); return G;
  },
  pencilAt(p) { const q = this.pencil; q.visible = true; q.position.copy(p); q.position.z += .05; q.rotation.set(.5, 0, -.55 + Math.sin(this.t * 24) * .05); this.pencilT = .5; },
  props() {
    this.sides = [-1, 1].map(k => { const G = new T3.Group(); this.scene.add(G); return G; }); const [L, Rr] = this.sides, sh = m => (m.castShadow = m.receiveShadow = true, m);
    const crayon = (c, x, z, r, h) => { const G = new T3.Group(), a = sh(new T3.Mesh(new T3.CylinderGeometry(.42, .42, h, 28), vinyl(c))), b = sh(new T3.Mesh(new T3.CylinderGeometry(.13, .38, .7, 28), vinyl(c))), w = sh(new T3.Mesh(new T3.CylinderGeometry(.435, .435, h * .72, 28), new T3.MeshStandardMaterial({ color: col(tint(c, .62)), roughness: .8 }))); a.position.y = w.position.y = h / 2; b.position.y = h + .35; G.add(a, b, w); G.position.set(x, 0, z); G.rotation.z = r; return G; };
    L.add(crayon('#e8332a', 0, -3.4, .05, 4.6), crayon('#ffb800', -1.1, -2.8, .12, 3.6), crayon('#2b6be4', 1.05, -4.1, -.05, 5.6)); const p = this.makePencil('#21a04a', 1.3); p.rotation.set(-Math.PI / 2 + .04, 0, .55); p.position.set(-1.2, .3, 2.6); L.add(p);
    const er = new T3.Group(), box = (c, x, w) => { const sH = new T3.Shape(), h = .95, r = .2; sH.moveTo(r, 0); sH.lineTo(w - r, 0); sH.quadraticCurveTo(w, 0, w, r); sH.lineTo(w, h - r); sH.quadraticCurveTo(w, h, w - r, h); sH.lineTo(r, h); sH.quadraticCurveTo(0, h, 0, h - r); sH.lineTo(0, r); sH.quadraticCurveTo(0, 0, r, 0); const m = sh(new T3.Mesh(new T3.ExtrudeGeometry(sH, { depth: 1.3, bevelSize: .06, bevelThickness: .06, bevelSegments: 4 }), vinyl(c))); m.position.x = x; er.add(m); }; box('#ff8fb3', 0, 1.5); box('#6fa8ff', 1.2, 1.7); er.rotation.y = -.5; er.position.set(-1.3, .06, -3.6); Rr.add(er, crayon('#8a3fd1', .9, -4.3, .06, 5.2), crayon('#21a04a', 1.9, -3.4, -.12, 3.8));
    const ball = sh(new T3.Mesh(new T3.SphereGeometry(.62, 40, 30), vinyl('#ff6fa5'))); ball.position.set(.9, .62, -1.5); Rr.add(ball);
    this.clouds = [[-4.4, 8.3, -6, 2.9], [3.4, 8.9, -6.4, 2.2]].map(([x, y, z, s], i) => { const a = new Actor([toStroke({ c: '#8fc2f5', f: '#ffffff', w: 2.4, p: [10, 66, 4, 50, 18, 38, 26, 22, 44, 24, 56, 12, 74, 20, 78, 36, 96, 44, 92, 64, 74, 70, 40, 70, 10, 66] })], x, y, s).settle(); this.actors.delete(a); a.meshes.forEach(m => m.castShadow = false); a.z = z; a.t0 = i * 3; return a; });
  },
  size(w, h) {
    this.w = w; this.hpx = h; this.VW = VH * w / h; this.R.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); const e = this.VW / 2, k = clamp(this.VW / 16, .55, 1);
    this.sides[0].position.x = -e - .1 * k; this.sides[1].position.x = e + .1 * k; this.sides.forEach(s => s.scale.setScalar(k)); this.pencil.scale.setScalar(clamp(k, .65, 1)); this.clouds.forEach((q, i) => q.x = this.VW * (i ? .5 : -.52)); const c = this.sun.shadow.camera, q = Math.max(9, e + 3); c.left = -q; c.right = q; c.top = 13; c.bottom = -8; c.near = 1; c.far = 45; c.updateProjectionMatrix();
  },
  toWorld(px, py) { return { x: (px / this.w - .5) * this.VW, y: FLOOR - py / this.hpx * VH }; },
  toScreen(x, y, z = 0) { const v = new T3.Vector3(x, y, z).project(this.camera); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.hpx }; },
  makeBits() {
    const ex = (f, d = .3) => { const s = new T3.Shape(); f(s); const g = new T3.ExtrudeGeometry(s, { depth: d, bevelSize: .1, bevelThickness: .1, bevelSegments: 2 }); g.center(); return g; };
    const star = ex(s => { for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? .42 : .95; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } }), heart = ex(s => { s.moveTo(0, -.8); s.bezierCurveTo(-1.5, .3, -.6, 1.2, 0, .45); s.bezierCurveTo(.6, 1.2, 1.5, .3, 0, -.8); });
    const bolt = ex(s => { s.moveTo(.3, 1); s.lineTo(-.5, -.1); s.lineTo(-.05, -.1); s.lineTo(-.3, -1); s.lineTo(.5, .15); s.lineTo(.05, .15); }), z = ex(s => { [[-.6, .7], [.6, .7], [.6, .4], [-.15, -.4], [.6, -.4], [.6, -.7], [-.6, -.7], [-.6, -.4], [.15, .4], [-.6, .4]].forEach((p, i) => s[i ? 'lineTo' : 'moveTo'](...p)); });
    const drop = new T3.SphereGeometry(.7, 14, 10), dp = drop.attributes.position; for (let i = 0; i < dp.count; i++) { const y = dp.getY(i); if (y > 0) { const k = 1 - y * .9; dp.setXYZ(i, dp.getX(i) * k, y * 1.9, dp.getZ(i) * k); } } drop.computeVertexNormals();
    const note = ex(s => { s.absarc(-.3, -.6, .36, 0, TAU); }, .2), leaf = new T3.SphereGeometry(.8, 10, 8); leaf.scale(1, .45, .15); const ph = o => new T3.MeshPhysicalMaterial({ roughness: .25, clearcoat: 1, ...o }), lit = new T3.MeshBasicMaterial({ toneMapped: false });
    const def = { fire: [drop, lit], water: [drop, ph({ roughness: .05 })], ice: [new T3.OctahedronGeometry(.8), ph({ roughness: .05, flatShading: true })], electric: [bolt, lit], star: [star, ph()], heart: [heart, ph()], smoke: [new T3.SphereGeometry(.9, 14, 10), new T3.MeshStandardMaterial({ roughness: 1 })], leaf: [leaf, ph()], note: [note, ph()], ink: [new T3.SphereGeometry(.7, 12, 9), ph({ roughness: .08 })], bubble: [new T3.SphereGeometry(.8, 18, 14), ph({ transparent: true, opacity: .45, roughness: .02 })], zzz: [z, ph()], food: [new T3.SphereGeometry(.7, 12, 9), ph()], paper: [new T3.PlaneGeometry(1.3, .8), new T3.MeshStandardMaterial({ side: T3.DoubleSide, roughness: .5 })] };
    for (const k in def) { const m = new T3.InstancedMesh(def[k][0], def[k][1], 220); m.frustumCulled = false; m.castShadow = k !== 'fire' && k !== 'electric' && k !== 'bubble'; m.count = 0; m.setColorAt(0, new T3.Color()); this.scene.add(m); this.bits[k] = { m, q: [] }; }
  },
  emit(k, x, y, z, o = {}) {
    const B = this.bits[k] || this.bits.star, n = CALM ? Math.ceil((o.n || 1) / 3) : o.n || 1, sp = o.sp ?? 1, C = k === 'paper' ? PENS.slice(1).map(p => p[1]) : FX[k] || FX.star;
    for (let i = 0; i < n && B.q.length < 220; i++) { const life = o.life || rnd(.7, 1.3); B.q.push({ x: x + rnd(-1, 1) * (o.r || .15), y: y + rnd(-1, 1) * (o.r || .15), z: z + rnd(-1, 1) * (o.r || .15), vx: (o.vx || 0) + rnd(-sp, sp), vy: (o.vy || 0) + rnd(-sp, sp), vz: (o.vz || 0) + rnd(-sp, sp) * .7, g: o.g ?? { fire: -3, smoke: -1.2, bubble: -1.5, heart: -1, zzz: -1, note: -1, electric: 0, leaf: 3, paper: 4 }[k] ?? 9, s: (o.s || .17) * rnd(.6, 1.35), life, max: life, r: rnd(0, 6), vr: rnd(-6, 6), c: col(pick(C)), d: k === 'paper' || k === 'leaf' ? 1.6 : k === 'fire' ? 1 : .3 }); }
  },
  boom(c = '#ff7a1a', x = 0, y = 2, k = 3) { this.glow.color.set(c); this.glow.position.set(x, y, 2.4); this.glow.intensity = k; },
  ring(x, z, c = INK) { const m = new T3.Mesh(new T3.TorusGeometry(1, .07, 10, 60), new T3.MeshBasicMaterial({ color: col(c), transparent: true })); m.rotation.x = -Math.PI / 2; m.position.set(x, .06, z); this.scene.add(m); tween(520, k => { m.scale.set(k * 3.4 + .2, k * 3.4 + .2, 1 - k * .7); m.material.opacity = 1 - k; }, out).then(() => { this.scene.remove(m); m.geometry.dispose(); }); },
  async word(txt, x, y, { color = '#e8332a', size = 2.4, burst = true, ms = 900, z = 2.4 } = {}) {
    if (document.fonts) await Promise.race([document.fonts.load('40px Dokdo', txt).catch(() => { }), new Promise(r => setTimeout(r, 400))]);
    const c = document.createElement('canvas'); c.width = 768; c.height = 512; const g = c.getContext('2d'); g.translate(384, 256); g.lineJoin = 'round';
    if (burst) { g.beginPath(); for (let i = 0; i < 28; i++) { const a = i / 28 * TAU, r = i % 2 ? .66 + Math.random() * .08 : .94 + Math.random() * .06; g.lineTo(Math.cos(a) * r * 365, Math.sin(a) * r * 240); } g.closePath(); g.fillStyle = '#ffd02e'; g.fill(); g.lineWidth = 14; g.strokeStyle = INK; g.stroke(); }
    let f = 210; g.font = `${f}px Dokdo,Gaegu,sans-serif`; const w = g.measureText(txt).width; if (w > 500) { f *= 500 / w; g.font = `${f}px Dokdo,Gaegu,sans-serif`; } g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 34; g.strokeStyle = '#fff'; g.strokeText(txt, 0, 8); g.fillStyle = color; g.fillText(txt, 0, 8);
    const t = new T3.CanvasTexture(c); t.encoding = T3.sRGBEncoding; const s = new T3.Sprite(new T3.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false })); s.renderOrder = 9; const C = this.cam, near = (this.D * C.dist - z) / this.D; size *= Math.min(1, near * 1.08); const hw = Math.max(0, this.VW / 2 * near - size * .72), hh = 5 * near; x = clamp(x, C.tx - hw, C.tx + hw); y = clamp(y, C.ty + 3 - hh, C.ty + 3 + hh * .72 - size * .5); s.position.set(x, y, z); this.scene.add(s); const r0 = rnd(-.16, .16);
    return tween(ms, (k, q) => { const p = q < .28 ? elastic(q / .28) : 1; s.scale.set(size * 1.5 * p, size * p, 1); s.material.rotation = r0; s.material.opacity = clamp((1 - q) * 5, 0, 1); s.position.y = y + q * .5; }, x => x).then(() => { this.scene.remove(s); t.dispose(); s.material.dispose(); });
  },
  frame(dt) {
    dt = clamp(dt, 0, .05); this.slow += (1 - this.slow) * Math.min(1, dt * 5); const d = dt * (this.slow > .95 ? 1 : this.slow); this.t += d; const t = this.t;
    for (let i = tws.length - 1; i >= 0; i--) { const w = tws[i]; w.t += d * 1000 * (window.GAME_SPEED || 1); const q = Math.min(1, w.t / w.ms); if (q >= 1) tws.splice(i, 1); try { w.fn(w.ease(q), q); } catch (e) { console.error(e); } if (q >= 1) w.r(); }
    for (const a of this.actors) { a.update(t, d); const st = a.status; if (st && !CALM && Math.random() < d * 5) { const k = { asleep: 'zzz', love: 'heart', dizzy: 'star', burn: 'fire', shrunk: 'bubble', frozen: 'ice' }[st]; k && this.emit(k, a.x + rnd(-.5, .5) * a.size * a.w, a.top - .1, a.z + .4, { vy: 1, sp: .3, s: .13, g: -.4 }); } }
    this.clouds.forEach((c, i) => { c.update(t * .5 + c.t0, d); c.root.position.x += Math.sin(t * .15 + i * 2) * .8; });
    const M = new T3.Matrix4(), Q = new T3.Quaternion(), E = new T3.Euler(), P = new T3.Vector3(), S = new T3.Vector3();
    for (const k in this.bits) { const B = this.bits[k]; let n = 0; for (let i = B.q.length - 1; i >= 0; i--) { const b = B.q[i]; b.life -= d; if (b.life <= 0) { B.q.splice(i, 1); continue; } b.vy -= b.g * d; const f = 1 - b.d * d; b.vx *= f; b.vz *= f; b.vy *= f; b.x += b.vx * d; b.y += b.vy * d; b.z += b.vz * d; if (b.y < .06 && b.vy < 0) { b.y = .06; b.vy *= -.35; b.vx *= .7; b.vz *= .7; } b.r += b.vr * d; }
      for (const b of B.q) { const z = b.s * Math.min(1, b.life / b.max * 2.4); P.set(b.x, b.y, b.z); k === 'fire' || k === 'water' ? E.set(0, 0, Math.atan2(-b.vx, Math.abs(b.vy) + .5) * .7) : k === 'zzz' || k === 'heart' || k === 'electric' ? E.set(0, 0, Math.sin(b.r) * .4) : E.set(b.r, b.r * .7, b.r * .4); M.compose(P, Q.setFromEuler(E), S.setScalar(z)); B.m.setMatrixAt(n, M); B.m.setColorAt(n++, b.c); } B.m.count = n; B.m.instanceMatrix.needsUpdate = true; if (B.m.instanceColor) B.m.instanceColor.needsUpdate = true; }
    for (let i = this.debris.length - 1; i >= 0; i--) { const q = this.debris[i], m = q.m; q.life -= d; q.v.y -= 15 * d; m.position.addScaledVector(q.v, d); m.rotation.x += q.r.x * d; m.rotation.y += q.r.y * d; m.rotation.z += q.r.z * d; if (m.position.y < .12 && q.v.y < 0) { m.position.y = .12; q.v.y *= -.42; q.v.x *= .7; q.v.z *= .7; q.r.multiplyScalar(.5); } if (q.life < .6) m.scale.multiplyScalar(1 - d * 6); if (q.life <= 0) { this.scene.remove(m); this.debris.splice(i, 1); } }
    this.glow.intensity *= 1 - Math.min(1, d * 4); if ((this.pencilT -= d) < 0) this.pencil.visible = false;
    const c = this.cam, sh = CALM ? 0 : this.shake, D = this.D * c.dist, cy = 3 + c.ty; this.shake *= 1 - Math.min(1, d * 6);
    this.camera.position.set(c.tx + Math.sin(c.yaw) * Math.cos(c.pitch) * D + rnd(-sh, sh), Math.max(.25, cy + Math.sin(c.pitch) * D + rnd(-sh, sh)), Math.cos(c.yaw) * Math.cos(c.pitch) * D); this.camera.lookAt(c.tx, cy, 0);
    this.onFrame && this.onFrame(t, d); this.R.render(this.scene, this.camera);
    this.perf(dt);
  },
  // 느린 기기에서는 화질을 한 단계씩 낮춰 부드럽게
  perf(dt) { this.pn = (this.pn || 0) + 1; this.pt = (this.pt || 0) + dt; if (this.pn < 70) return; const avg = this.pt / this.pn; this.pn = this.pt = 0; if (avg > .034 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - .5); this.R.setPixelRatio(this.ratio); this.size(this.w, this.hpx); } },
  shot(o, ms = 900, ease = io) { return go(this.cam, { yaw: 0, pitch: 0, dist: 1, tx: 0, ty: 0, ...o }, CALM ? 1 : ms, ease); }
};
