/* Bangkok street props shared by the 3D scenes: shophouses, signs, wires, bulbs, lanterns, stools, plants, carts.
   Units are metres. Static groups go through bake() (one mesh per material) to keep phones fast. */
import * as THREE from '../vendor/three/three.module.js';
import { mergeGeometries } from '../vendor/three/addons/BufferGeometryUtils.js';
import { surf, canvasTex, glowThrough, interior, neon, beam } from './fx3d.js';

const K = new Map(), once = (k, f) => { if (!K.has(k)) K.set(k, f()); return K.get(k); };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const FONT = '"Baloo Thai 2","Noto Sans Thai",Thonburi,sans-serif';
/* small seeded random: same street every time */
function rng(seed) { let s = seed; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s - 1) / 2147483646; }; }
function add(parent, geo, mat, x = 0, y = 0, z = 0, shadow = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; if (parent) parent.add(m); return m; }
/* a box whose texture keeps its real size (t = metres per texture repeat) */
function box(w, h, d, t = 1) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dim[f][0] / t, uv.getY(k) * dim[f][1] / t); } return g;
}
const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n);
const plain = (c, r = 0.6, m = 0) => once('p' + c + r + m, () => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
/* merge every static mesh of a group by material; meshes with userData.live (or lights, sprites, shaders) stay as they are */
function bake(g) {
  g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), by = new Map(), gone = [];
  g.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material) || m.material.isShaderMaterial || m.material.transparent || m.children.length || m.userData.live || m.userData.pick) return;
    let p = m, live = false; while (p && p !== g) { if (p.userData.live) live = true; p = p.parent; } if (live) return;
    const k = m.material.uuid + m.castShadow; if (!by.has(k)) by.set(k, { mat: m.material, cast: m.castShadow, list: [] });
    let q = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); for (const a in q.attributes) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a);
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
    const mx = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); q.applyMatrix4(mx);
    if (mx.determinant() < 0) { for (const a of ['position', 'normal', 'uv']) { const A = q.attributes[a], n = A.itemSize; for (let i = 0; i < A.count; i += 3) for (let j = 0; j < n; j++) { const s = A.array[(i + 1) * n + j]; A.array[(i + 1) * n + j] = A.array[(i + 2) * n + j]; A.array[(i + 2) * n + j] = s; } } }
    by.get(k).list.push(q); gone.push(m);
  });
  gone.forEach((m) => m.parent.remove(m));
  by.forEach((e) => { const m = new THREE.Mesh(mergeGeometries(e.list), e.mat); m.castShadow = e.cast; m.receiveShadow = !(e.mat.emissiveMap && e.mat.side === THREE.DoubleSide); g.add(m); }); return g;
}

const M = {
  wood: () => once('wood', () => surf('planks', { color: 0x8a5230, n: 5, seed: 3 })),
  darkwood: () => once('darkwood', () => surf('planks', { color: 0x4f2d1c, n: 5, seed: 4 })),
  steel: () => plain(0xb9c3c9, 0.28, 0.85), iron: () => plain(0x2c2f33, 0.5, 0.5),
  shutter: () => once('shutter', () => surf('metal', { color: 0x8d9aa0, n: 10, rust: 0.6 })),
  tin: () => once('tin', () => surf('metal', { color: 0x5f8f8a, n: 8 })),
  leaf: () => once('leaf', () => new THREE.MeshStandardMaterial({ color: 0x3c8a3a, roughness: 0.45, side: THREE.DoubleSide, emissive: 0x16380c, emissiveIntensity: 0.6 })),
};
const TINTS = [0xc9a37a, 0x7fae9f, 0xd0806a, 0xb9b09c, 0x8fa3c0, 0xd9b45c];
/* a striped cloth awning, light shining through: hangs from y = 0 along x, reaches +z */
function awning(w, d, c1, c2, glow = 0) {
  const tex = once('aw' + c1 + c2, () => canvasTex(256, 128, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? c2 : c1; c.fillRect(i * 32, 0, 32, 128); } c.globalAlpha = 0.045; for (let i = 0; i < 500; i++) { c.fillStyle = i % 2 ? '#000' : '#fff'; c.fillRect((i * 73) % 256, (i * 37) % 128, 9, 1); } })), g = new THREE.Group();
  const mat = glowThrough(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide }), 0xffffff, glow);
  const top = new THREE.PlaneGeometry(w, d, 24, 4), p = top.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.04 * Math.sin((p.getY(i) / d + 0.5) * Math.PI));
  add(g, top, mat, 0, -d * 0.22, d * 0.45).rotation.x = -Math.PI / 2 + 0.45; g.traverse((m) => { m.receiveShadow = false; });
  const fr = new THREE.PlaneGeometry(w, 0.22, 48, 1), q = fr.attributes.position; for (let i = 0; i < q.count; i++) if (q.getY(i) < 0) q.setY(i, -0.11 - 0.07 * Math.abs(Math.sin(q.getX(i) * Math.PI * 8 / w))); add(g, fr, mat, 0, -d * 0.434 - 0.1, d * 0.9).receiveShadow = false; return g;
}
/* what stands in front of a shop: crates, a cool box, a gas bottle, a rice sack, a basket of fruit */
function goods(k, r) {
  const g = new THREE.Group();
  if (k === 0) for (let j = 0; j < 2 + Math.floor(r(0, 2)); j++) { const c = plain([0xc8372a, 0x2f6fb5, 0x2f8a4a][Math.floor(r(0, 3))], 0.5); [0, 1, 2].forEach((i) => add(g, box(0.46, 0.055, 0.34), c, 0, 0.05 + j * 0.29 + i * 0.09, 0)); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => add(g, box(0.05, 0.27, 0.05), c, a * 0.21, 0.14 + j * 0.29, b * 0.15)); for (let i = 0; i < 6; i++) add(g, cyl(0.035, 0.035, 0.25, 8), plain([0x3f7a3a, 0x7a4421][i % 2], 0.15), -0.14 + (i % 3) * 0.14, 0.16 + j * 0.29, i < 3 ? -0.08 : 0.08); }
  else if (k === 1) { add(g, box(0.62, 0.36, 0.38), plain([0x2f6fb5, 0xd8402c][Math.floor(r(0, 2))], 0.4), 0, 0.2, 0); add(g, box(0.65, 0.08, 0.41), plain(0xf2f0ea, 0.4), 0, 0.42, 0); add(g, box(0.18, 0.02, 0.05), M.iron(), 0, 0.47, 0); }
  else if (k === 2) { const c = plain(0x4a8a5a, 0.35, 0.2); add(g, cyl(0.16, 0.16, 0.5, 18), c, 0, 0.3, 0); const t = add(g, new THREE.SphereGeometry(0.16, 18, 10, 0, 6.3, 0, 1.57), c, 0, 0.55, 0); t.scale.y = 0.6; add(g, cyl(0.09, 0.09, 0.1, 14), M.iron(), 0, 0.7, 0); }
  else if (k === 3) { const s = add(g, new THREE.CapsuleGeometry(0.17, 0.34, 6, 16), plain(0xe6dcc0, 0.9), 0, 0.28, 0); s.scale.set(1.15, 1, 0.8); add(g, cyl(0.05, 0.12, 0.1, 10), plain(0xe6dcc0, 0.9), 0, 0.6, 0); }
  else { add(g, cyl(0.26, 0.2, 0.26, 18), once('bask', () => surf('cloth', { color: 0xb98a4a, n: 14 })), 0, 0.13, 0); for (let i = 0; i < 14; i++) { const a = i * 2.4, q = 0.19 * Math.sqrt(i / 14); add(g, new THREE.SphereGeometry(0.065, 12, 10), plain([0xf08a24, 0xe8b83a, 0xd8402c][i % 3], 0.45), Math.cos(a) * q, 0.31 - q * 0.2, Math.sin(a) * q); } }
  return g;
}
/* parked scooter, facing +x */
function scooter(c = 0xc8372a) {
  const g = new THREE.Group(), b = plain(c, 0.25, 0.1), k = plain(0x17181b, 0.6), sh = new THREE.Shape(); [[-0.72, 0.62], [-0.3, 0.44], [0.1, 0.3], [0.34, 0.34], [0.5, 0.86], [0.42, 0.9], [0.24, 0.46], [0, 0.42], [-0.18, 0.66], [-0.74, 0.76]].forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); sh.closePath();
  add(g, new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 3 }), b, 0, 0, -0.08); [-0.55, 0.62].forEach((x) => { add(g, new THREE.TorusGeometry(0.21, 0.055, 10, 26), k, x, 0.265, 0); add(g, cyl(0.1, 0.1, 0.07, 16), M.steel(), x, 0.265, 0).rotation.x = Math.PI / 2; }); add(g, new THREE.CapsuleGeometry(0.1, 0.5, 6, 14), k, -0.42, 0.78, 0).rotation.z = Math.PI / 2 + 0.06; add(g, cyl(0.022, 0.022, 0.62, 8), M.steel(), 0.56, 0.58, 0).rotation.z = 0.22; add(g, cyl(0.016, 0.016, 0.62, 8), k, 0.44, 1.0, 0).rotation.x = Math.PI / 2; add(g, new THREE.SphereGeometry(0.085, 14, 10), b, 0.5, 0.93, 0); add(g, new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xffe0a0, emissiveIntensity: 0.5 }), 0.57, 0.92, 0); [-1, 1].forEach((s) => add(g, new THREE.SphereGeometry(0.05, 10, 8), k, 0.42, 1.14, s * 0.27)); return g;
}
/* a shophouse, front on z = 0 facing +z, centred on x; o: {w, floors, tint, shop: 'open'|'shut', sign, signC, r (rng), night 0..1} */
function shophouse(o) {
  const g = new THREE.Group(), w = o.w || 4, fl = o.floors || 3, H = 3.1, r = o.r || rng(7), nt = o.night || 0, h = fl * H, tint = o.tint === undefined ? TINTS[Math.floor(r(0, 6))] : o.tint;
  const wall = once('wall' + tint, () => surf('plaster', { color: tint })), trim = once('trim', () => surf('plaster', { color: 0xd8d0bd }));
  add(g, box(w, h, 3, 2.4), wall, 0, h / 2, -1.5); [-1, 1].forEach((s) => add(g, box(0.2, h, 0.2, 1.4), trim, s * (w / 2 - 0.1), h / 2, 0.06));
  for (let f = 1; f <= fl; f++) add(g, box(w + 0.1, 0.16, 0.34, 1.4), trim, 0, f * H, 0.08);
  /* ground floor */
  if (o.shop === 'open') { const p = add(g, new THREE.PlaneGeometry(w - 0.7, 2.3), interior({ aspect: (w - 0.7) / 2.3, depth: 1.3, wall: [0xd98a45, 0x9fc4b8, 0xe0b070][Math.floor(r(0, 3))], back: 0xf3c27a, lit: 0.8 + 1.2 * nt, seed: r(0, 9) }), 0, 1.2, 0.05, false); p.receiveShadow = false; for (let i = 0; i < 4; i++) { const q = goods(Math.floor(r(0, 5)), r); q.position.set((i - 1.5) * (w - 1.1) / 4 + r(-0.1, 0.1), 0, 0.5); q.rotation.y = r(-0.3, 0.3); g.add(q); } }
  else add(g, box(w - 0.6, 2.4, 0.06, 1.2), M.shutter(), 0, 1.22, 0.04);
  /* sign board above the shop */
  if (o.sign) { const c = o.signC || '#b3261e', tex = canvasTex(512, 96, (x) => { x.fillStyle = c; x.fillRect(0, 0, 512, 96); x.strokeStyle = 'rgba(255,235,190,.8)'; x.lineWidth = 5; x.strokeRect(8, 8, 496, 80); x.fillStyle = '#fff2cc'; x.font = '700 58px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(o.sign, 256, 52); }); add(g, box(w - 0.5, 0.62, 0.12, 99), M.iron(), 0, 2.86, 0.16); add(g, new THREE.PlaneGeometry(w - 0.56, 0.56), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1 + 0.95 * nt, roughness: 0.5 }), 0, 2.86, 0.225, false); }
  if (r() < 0.7) { const cs = [['#c8402c', '#f5e6c4'], ['#2c7a62', '#f5e6c4'], ['#2f5fa8', '#eef2f5']][Math.floor(r(0, 3))], a = awning(w - 0.3, 1.3, cs[0], cs[1], 0.05 + 0.3 * nt); a.position.set(0, 2.62, 0.12); g.add(a); }
  /* upper floors: windows, balconies, air conditioners, plants */
  for (let f = 1; f < fl; f++) for (let i = 0; i < 2; i++) {
    const x = (i - 0.5) * w * 0.48, y = f * H + 1.55, lit = r() < 0.25 + 0.4 * nt; add(g, box(1.3, 1.5, 0.12, 1), trim, x, y, 0.02);
    add(g, new THREE.PlaneGeometry(1.08, 1.28), interior({ aspect: 0.85, depth: 0.8, wall: r() < 0.3 ? 0x6fc2c0 : 0xd99a55, back: 0xe8b46a, lit: lit ? 0.4 + 1.6 * nt : 0.16, seed: r(0, 9) }), x, y, 0.09, false); add(g, box(0.05, 1.28, 0.05), M.darkwood(), x, y, 0.11); add(g, box(1.08, 0.05, 0.05), M.darkwood(), x, y + 0.2, 0.11);
    if (r() < 0.45) { const ac = add(g, box(0.72, 0.5, 0.32, 9), plain(0xd5d5cc, 0.5), x + 0.1, y - 1.05, 0.28); add(g, new THREE.TorusGeometry(0.17, 0.02, 6, 20), M.iron(), ac.position.x - 0.12, ac.position.y, 0.45); }
    else if (r() < 0.6) { const pl = plant(0.5, r); pl.position.set(x, f * H + 0.1, 0.25); g.add(pl); }
  }
  if (r() < 0.6) for (let i = 0; i <= 16; i++) add(g, cyl(0.014, 0.014, 0.8, 5), M.iron(), (i / 16 - 0.5) * (w - 0.4), H + 0.5, 0.62, false).parent && i === 0 && add(g, box(w - 0.4, 0.04, 0.04), M.iron(), 0, H + 0.9, 0.62), i === 1 && add(g, box(w - 0.3, 0.08, 0.7, 1.4), trim, 0, H + 0.08, 0.3);
  return g;
}
function plant(s = 0.6, r = rng(5), pot = true) {
  const g = new THREE.Group(); if (pot) add(g, cyl(s * 0.24, s * 0.17, s * 0.36, 14), plain(0xa4532f, 0.8), 0, s * 0.18, 0);
  const lf = once('leafG', () => { const q = new THREE.PlaneGeometry(0.16, 1, 2, 6), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5; p.setXYZ(i, p.getX(i) * Math.sin(Math.PI * Math.min(0.98, t * 0.9 + 0.08)), t * 0.92, Math.abs(p.getX(i)) * 0.5 + t * t * 0.55); } q.computeVertexNormals(); return q; });
  for (let i = 0; i < 13; i++) { const m = add(g, lf, M.leaf(), 0, pot ? s * 0.34 : 0, 0); m.rotation.set(0, i * 2.4, 0); m.scale.setScalar(s * r(0.7, 1.15)); m.rotateX(r(-0.1, 0.55)); } return g;
}
function stool(c = 0xd2402f) { const g = new THREE.Group(), m = plain(c, 0.38); add(g, cyl(0.16, 0.17, 0.035, 20), m, 0, 0.44, 0); add(g, new THREE.TorusGeometry(0.165, 0.014, 6, 24), m, 0, 0.42, 0).rotation.x = Math.PI / 2; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78, l = add(g, box(0.05, 0.44, 0.03), m, Math.cos(a) * 0.15, 0.22, Math.sin(a) * 0.15); l.rotation.set(-Math.sin(a) * -0.14, 0, Math.cos(a) * 0.14); } return g; }
/* paper lantern hanging from the origin, lit from inside */
function lantern(s = 0.4, c = 0xe8462a, power = 1.6) {
  const g = new THREE.Group(), pts = []; for (let i = 0; i <= 36; i++) { const t = i / 36, a = Math.PI * (0.1 + 0.8 * t); pts.push(new THREE.Vector2(0.5 * Math.sin(a) * (1 + 0.025 * Math.cos(t * 75)), (t - 0.5) * 1.1)); }
  const tex = once('lan' + c, () => canvasTex(128, 128, (x) => { const gr = x.createLinearGradient(0, 0, 0, 128), k = '#' + new THREE.Color(c).getHexString(); x.fillStyle = k; x.fillRect(0, 0, 128, 128); gr.addColorStop(0, 'rgba(60,0,0,.55)'); gr.addColorStop(0.45, 'rgba(255,220,140,.75)'); gr.addColorStop(1, 'rgba(60,0,0,.45)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }));
  const b = add(g, new THREE.LatheGeometry(pts, 28), glowThrough(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }), 0xffffff, power), 0, -0.75, 0, false); b.userData.live = true;
  [-0.22, -1.29].forEach((y) => add(g, cyl(0.17, 0.17, 0.07, 18), M.iron(), 0, y, 0)); add(g, cyl(0.008, 0.008, 0.22, 5), M.iron(), 0, -0.1, 0); add(g, cyl(0.012, 0.035, 0.3, 8), plain(0xd9a43c, 0.6), 0, -1.48, 0); g.scale.setScalar(s); return g;
}
/* a wire with bulbs from a to b; the bulbs glow (power > 1 feeds the bloom) */
function bulbs(a, b, n = 9, sag = 0.18, power = 5, size = 0.035) {
  const g = new THREE.Group(), c = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(V3(0, -sag * 2, 0)), b), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.72, 0.36).multiplyScalar(power) });
  add(g, new THREE.TubeGeometry(c, 24, size * 0.16, 4), M.iron(), 0, 0, 0, false); for (let i = 0; i < n; i++) { const p = c.getPoint((i + 0.5) / n); add(g, once('bulb' + size, () => new THREE.SphereGeometry(size, 12, 10)), m, p.x, p.y - size * 1.6, p.z, false); add(g, once('sock' + size, () => cyl(size * 0.4, size * 0.4, size, 8)), M.iron(), p.x, p.y - size * 0.4, p.z, false); } g.userData.mat = m; return g;
}
/* the tangle of black cables over every soi: from a to b */
function wires(a, b, n = 7, r = rng(9)) { const g = new THREE.Group(); for (let i = 0; i < n; i++) { const o = V3(r(-0.2, 0.2), r(-0.35, 0.35), 0), c = new THREE.QuadraticBezierCurve3(a.clone().add(o), a.clone().lerp(b, 0.5).add(V3(0, -r(0.4, 1.3), 0)), b.clone().add(o)); add(g, new THREE.TubeGeometry(c, 18, r(0.012, 0.028), 4), M.iron(), 0, 0, 0, false); } return g; }
function pole(h = 7) { const g = new THREE.Group(); add(g, box(0.2, h, 0.2, 1.4), once('conc', () => surf('plaster', { color: 0x9a968c })), 0, h / 2, 0); add(g, box(1.4, 0.1, 0.1), M.iron(), 0, h - 0.5, 0); add(g, cyl(0.2, 0.2, 0.6, 14), plain(0x7d858a, 0.5, 0.3), 0.32, h - 1.3, 0); return g; }
/* neon sign, vertical or not, readable from +z */
function neonSign(text, color, w, h, power = 2.6, vertical = false) {
  const g = new THREE.Group(), P = 220, cw = Math.round(w * P), ch = Math.round(h * P), chars = vertical ? Array.from(new Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(text) : text, (s) => s.segment || s) : [text], fs = vertical ? Math.min(cw * 0.7, ch / chars.length * 0.72) : Math.min(ch * 0.62, cw * 1.55 / Math.max(3, text.length));
  add(g, box(w, h, 0.08), plain(0x17181c, 0.6), 0, 0, -0.06); const n = neon(cw, ch, [...chars.map((t, i) => ({ t, font: '700 ' + Math.round(fs) + 'px ' + FONT, color, x: cw / 2, y: ch * (i + 0.5) / chars.length, lw: fs * 0.07 })), { color, lw: 5, draw: (c) => { c.beginPath(); c.roundRect(10, 10, cw - 20, ch - 20, 14); c.stroke(); } }], w, h, power); n.userData.live = true; g.add(n); g.userData.neon = n; return g;
}
/* parked tuk-tuk, facing +z */
function tuktuk(c = 0x2f6fc0) {
  const g = new THREE.Group(), b = plain(c, 0.3, 0.1), y = plain(0xf0c23c, 0.35), k = plain(0x1b1c1f, 0.7);
  add(g, box(1.3, 0.12, 2.3), b, 0, 0.42, -0.1); add(g, box(1.3, 0.62, 0.1), b, 0, 0.72, -1.2); [-1, 1].forEach((s) => { add(g, box(0.08, 0.42, 1.2), y, s * 0.62, 0.66, -0.6); add(g, cyl(0.02, 0.02, 1.1, 8), M.steel(), s * 0.56, 1.25, 0.6).rotation.x = -0.12; add(g, cyl(0.02, 0.02, 1.1, 8), M.steel(), s * 0.6, 1.3, -1.12); const w = add(g, cyl(0.26, 0.26, 0.14, 20), k, s * 0.58, 0.26, -0.8); w.rotation.z = Math.PI / 2; });
  const sh = new THREE.Shape(); sh.moveTo(0.35, 0.44); sh.lineTo(1.12, 0.44); sh.quadraticCurveTo(1.24, 0.5, 1.18, 0.78); sh.quadraticCurveTo(1.1, 1.02, 0.78, 1.1); sh.lineTo(0.62, 1.1); sh.lineTo(0.5, 0.52); const nose = add(g, new THREE.ExtrudeGeometry(sh, { depth: 0.62, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.12, bevelSegments: 4 }), b, 0.31, 0, 0); nose.rotation.y = -Math.PI / 2; add(g, box(1.12, 0.62, 0.03), once('glassy', () => new THREE.MeshStandardMaterial({ color: 0xcfe8ea, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.25 })), 0, 1.45, 0.66, false); add(g, box(0.34, 0.14, 0.02), plain(0xf4f1e6, 0.5), 0, 0.62, 1.31); [-1, 1].forEach((q) => add(g, new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff9a2c, emissive: 0xff7a10, emissiveIntensity: 0.8 }), q * 0.34, 0.9, 1.2, false)); const fw = add(g, cyl(0.25, 0.25, 0.13, 20), k, 0, 0.25, 1.05); fw.rotation.z = Math.PI / 2;
  add(g, box(1.45, 0.08, 2.1), y, 0, 1.84, -0.25); add(g, box(1.3, 0.04, 1.95), b, 0, 1.9, -0.25); add(g, box(1.1, 0.12, 0.5), plain(0x9b2430, 0.4), 0, 0.72, -0.85); add(g, box(1.1, 0.5, 0.1), plain(0x9b2430, 0.4), 0, 1.0, -1.1);
  add(g, new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.55).multiplyScalar(2.2) }), 0, 0.86, 1.26, false); return g;
}
/* food cart with an umbrella, facing +z */
function cart(r = rng(3), c = ['#c8402c', '#f5e6c4']) {
  const g = new THREE.Group(); add(g, box(1.5, 0.7, 0.8, 1), M.tin(), 0, 0.7, 0); add(g, box(1.6, 0.05, 0.9), M.steel(), 0, 1.07, 0); [-1, 1].forEach((s) => { const w = add(g, new THREE.TorusGeometry(0.28, 0.035, 8, 24), M.iron(), s * 0.78, 0.3, -0.1); w.rotation.y = Math.PI / 2; add(g, cyl(0.02, 0.02, 1.1, 8), M.steel(), s * 0.7, 1.6, 0.35); });
  add(g, box(1.5, 0.5, 0.02), once('glassy', () => new THREE.MeshStandardMaterial({ color: 0xcfe8ea, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.25 })), 0, 1.35, 0.36, false); for (let i = 0; i < 9; i++) add(g, new THREE.SphereGeometry(r(0.06, 0.1), 12, 10), plain([0xe08a2c, 0xb5452c, 0xe8c04a, 0x6fa03c][i % 4], 0.5), (i - 4) * 0.15, 1.16, r(-0.1, 0.25)); add(g, cyl(0.17, 0.15, 0.26, 20), M.steel(), 0.45, 1.22, -0.2);
  const u = new THREE.ConeGeometry(1.5, 0.5, 8, 1, true), t = once('umb' + c, () => canvasTex(256, 16, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = c[i % 2]; x.fillRect(i * 32, 0, 32, 16); } })); add(g, u, glowThrough(new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8 }), 0xffffff, 0.35), 0, 2.45, -0.1); add(g, cyl(0.025, 0.025, 1.5, 8), M.steel(), 0, 1.8, -0.1); return g;
}
export { goods, scooter, rng, add, box, cyl, plain, bake, M, awning, shophouse, plant, stool, lantern, bulbs, wires, pole, neonSign, tuktuk, cart, FONT, beam };
