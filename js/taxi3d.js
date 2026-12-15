/* Taxi game in 3D: Thong Lo, one fixed neighbourhood. Roads and filler blocks are Kenney's city tiles (CC0, vendor/kenney);
   the places are procedural landmarks (BTS station on the line, bank, 24h shop, condo, market, bar, house); the taxi is pink.
   jungle.html keeps the rules and the map (TX_*, TX_PLACES, TX_CUT); this module only draws them. API: see CLAUDE.md, "3D". */
import * as THREE from '../vendor/three/three.module.js';
import { GLTFLoader } from '../vendor/three/addons/GLTFLoader.js';
import { mergeGeometries } from '../vendor/three/addons/BufferGeometryUtils.js';
import { gloss, mesh, studioEnv, makeRenderer, hash, taper } from './fs3d.js';

const TX3D = { ok: !!(window.FS3D && window.FS3D.ok), ready: false };
window.TX3D = TX3D;

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647, (seed - 1) / 2147483646);
const rr = (a, b) => a + (b - a) * rnd();
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/* headings as in the game: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x) */
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
/* roads are RW wide, blocks BW wide: nodes stay 2 apart (RW + BW = 2); G is the top of the pavement tiles */
const RW = 0.8, BW = 1.2, LANE = 0.05, ROAD_Y = 0.05, CAR_S = 1.62, G = 0.05;
const left = (h) => V3(DZ[h], 0, -DX[h]); // Thailand drives on the left
const ahead = (h) => V3(DX[h], 0, DZ[h]);
const K = {}, once = (k, f) => K[k] || (K[k] = f()); // shared geometries and materials, never disposed
const FONT_TH = '"Baloo Thai 2", "Baloo 2", sans-serif', FONT = '"Baloo 2", "Baloo Thai 2", Arial, sans-serif';

/* ---------- Kenney tiles (1 x 1, y up), merged into one mesh per map ---------- */
const NAMES = ['road-straight', 'road-corner', 'road-split', 'road-intersection', 'pavement', 'pavement-fountain', 'grass',
  'building-small-a', 'building-small-b', 'building-small-c', 'building-small-d', 'building-garage'];
const GEO = {};
let tileMat = null, loading = null;
/* the signs are drawn in the app's fonts: wait for them a little (offline they fall back to the system's) */
const fontsReady = () => (document.fonts && document.fonts.load ? Promise.race([
  Promise.all([document.fonts.load('700 40px "Baloo Thai 2"', 'ทองหล่อ'), document.fonts.load('800 40px "Baloo 2"', 'BANK')]),
  new Promise((r) => setTimeout(r, 2500))]).catch(() => {}) : Promise.resolve());
TX3D.load = function () {
  if (!TX3D.ok) return Promise.reject(new Error('WebGL unavailable'));
  if (loading) return loading;
  const L = new GLTFLoader();
  loading = Promise.all(NAMES.map((n) => L.loadAsync(new URL('../vendor/kenney/city/' + n + '.glb', import.meta.url).href).then((gl) => {
    const parts = [];
    gl.scene.updateMatrixWorld(true);
    gl.scene.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      Object.keys(g.attributes).forEach((a) => { if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a); });
      parts.push(g.index ? g : g.toNonIndexed());
      if (!tileMat && o.material.map) tileMat = new THREE.MeshPhysicalMaterial({ map: o.material.map, vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.3 });
    });
    GEO[n] = parts.length === 1 ? parts[0] : mergeGeometries(parts);
  })).concat([fontsReady()])).then(() => { TX3D.ready = true; }, (e) => { loading = null; throw e; });
  return loading;
};
/* base openings of each road tile at rotation 0 (seen from above, north up) */
const BASE = [['road-intersection', [0, 1, 2, 3]], ['road-split', [1, 2, 3]], ['road-corner', [2, 3]], ['road-straight', [0, 2]]];
/* rotation.y = k * 90deg turns side s into side (s - k) mod 4 */
function fit(open) {
  const want = open.join();
  for (const [name, base] of BASE) if (base.length === open.length)
    for (let k = 0; k < 4; k++) if (base.map((s) => (s - k + 4) % 4).sort().join() === want) return [name, k];
  return ['pavement', 0];
}
function put(list, name, x, z, k = 0, sx = 1, sy = 1, sz = 1, roof = null) {
  list.push([name, new THREE.Matrix4().compose(V3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), k * Math.PI / 2), V3(sx, sy, sz)), roof]);
}
/* everything in one mesh; roofs (up-facing, high) take the tile's tint through vertex colours */
function merged(list) {
  const geos = list.map(([n, m, roof]) => {
    const g = GEO[n].clone().applyMatrix4(m), p = g.attributes.position, nr = g.attributes.normal, col = new Float32Array(p.count * 3).fill(1);
    if (roof) { let top = 0; for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i)); for (let i = 0; i < p.count; i++) if (nr.getY(i) > 0.7 && p.getY(i) > top * 0.55) { col[i * 3] = roof.r; col[i * 3 + 1] = roof.g; col[i * 3 + 2] = roof.b; } }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  }), g = mergeGeometries(geos);
  geos.forEach((x) => x.dispose()); return g;
}
const ROOFS = [0xf0a07e, 0xf6d9a0, 0xa8dcc6, 0xf5a99c, 0xa9cdf0, 0xf7e49a, 0xd9c2f0].map((c) => new THREE.Color(c));
const QUIET = [0xfaf1de, 0xf1e6d2, 0xf7e3d0, 0xe6ecee, 0xf3ead8].map((c) => new THREE.Color(c));

/* ---------- small props ---------- */
function rbox(w, h, d, b) {
  const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * b) / 2); return g;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function palmProto() {
  return once('palm', () => {
    const curve = new THREE.CatmullRomCurve3([V3(0, 0, 0), V3(0.012, 0.3, 0.008), V3(0.045, 0.6, 0.02), V3(0.085, 0.84, 0.03)]);
    const trunk = taper(curve, (t) => 0.04 - 0.015 * t, 14, 7, (t, c) => c.setHSL(0.08, 0.42, Math.floor(t * 14) % 2 ? 0.33 : 0.41));
    const top = curve.getPoint(1), pos = [], col = [], idx = [], c = new THREE.Color(), n = 9;
    for (let f = 0; f < 8; f++) {
      const a = f / 8 * Math.PI * 2 + 0.35, ca = Math.cos(a), sa = Math.sin(a), len = f % 2 ? 0.44 : 0.38, base = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = i / n, r = len * t, y = 0.12 * Math.sin(Math.PI * t * 0.8) - 0.3 * t * t, w = 0.08 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05));
        const cx = top.x + ca * r, cz = top.z + sa * r, cy = top.y + y, px = -sa * w, pz = ca * w;
        pos.push(cx + px, cy - 0.025 * (w / 0.08), cz + pz, cx, cy + 0.012, cz, cx - px, cy - 0.025 * (w / 0.08), cz - pz);
        c.setHSL(0.29 + 0.03 * t, 0.62, 0.2 + 0.1 * t); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
      }
      for (let i = 0; i < n; i++) { const a0 = base + i * 3, a1 = a0 + 3; idx.push(a0, a1, a0 + 1, a1, a1 + 1, a0 + 1, a0 + 1, a1 + 1, a0 + 2, a1 + 1, a1 + 2, a0 + 2); }
    }
    const fr = new THREE.BufferGeometry();
    fr.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fr.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    fr.setIndex(idx); fr.computeVertexNormals();
    return { trunk, fr, tm: gloss(0xffffff, 0.6, 0.15, { vertexColors: true }), fm: gloss(0xffffff, 0.45, 0.45, { vertexColors: true, side: THREE.DoubleSide }) };
  });
}
function palm(deco, x, z, s, ry, y = 0.06) {
  const p = palmProto(), g = new THREE.Group(); mesh(p.trunk, p.tm, g); mesh(p.fr, p.fm, g);
  g.position.set(x, y, z); g.scale.setScalar(s); g.rotation.y = ry; deco.add(g);
}
function palms(deco, x, z, n) { for (let i = 0; i < n; i++) palm(deco, x + rr(-0.27, 0.27), z + rr(-0.27, 0.27), rr(0.8, 1.15), rr(0, 6.28)); }
/* one-way soi: two white arrows, one per lane, pointing along heading h */
function oneWay(deco, x, z, h) {
  const geo = once('arrow', () => {
    const s = new THREE.Shape(); s.moveTo(-0.024, -0.17); s.lineTo(0.024, -0.17); s.lineTo(0.024, 0.02); s.lineTo(0.06, 0.02); s.lineTo(0, 0.16); s.lineTo(-0.06, 0.02); s.lineTo(-0.024, 0.02); s.closePath();
    const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g;
  });
  const mat = once('arrowM', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  [-1, 1].forEach((s) => { const a = new THREE.Mesh(geo, mat); a.receiveShadow = true; a.rotation.y = -h * Math.PI / 2; a.position.copy(left(h).multiplyScalar(s * LANE)).add(V3(x, ROAD_Y + 0.002, z)); deco.add(a); });
}
function cone(g, x, z) {
  mesh(once('coneG', () => new THREE.ConeGeometry(0.036, 0.11, 14)), once('coneM', () => gloss(0xff7a1a, 0.35, 0.7)), g).position.set(x, 0.065, z);
  mesh(once('bandG', () => new THREE.CylinderGeometry(0.021, 0.026, 0.02, 14)), once('white', () => gloss(0xffffff, 0.3, 0.6)), g).position.set(x, 0.068, z);
  mesh(once('baseG', () => new THREE.BoxGeometry(0.08, 0.012, 0.08)), once('coneM', () => gloss(0xff7a1a, 0.35, 0.7)), g).position.set(x, 0.006, z);
}
/* closed road: a striped barrier across it, with cones */
function barrier(deco, x, z, horiz) {
  const g = new THREE.Group(); g.position.set(x, ROAD_Y, z); g.rotation.y = horiz ? Math.PI / 2 : 0; deco.add(g);
  const stripes = once('stripeM', () => gloss(0xffffff, 0.35, 0.7, { map: canvasTex(128, 16, (c) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 16); c.fillStyle = '#d62c2c';
    for (let i = -16; i < 144; i += 32) { c.beginPath(); c.moveTo(i, 16); c.lineTo(i + 16, 0); c.lineTo(i + 32, 0); c.lineTo(i + 16, 16); c.fill(); }
  }) }));
  mesh(once('barG', () => new THREE.BoxGeometry(0.5, 0.07, 0.035)), stripes, g).position.y = 0.16;
  [-0.23, 0.23].forEach((s) => {
    mesh(once('postG', () => new THREE.CylinderGeometry(0.016, 0.02, 0.2, 8)), once('white', () => gloss(0xffffff, 0.3, 0.6)), g).position.set(s, 0.1, 0);
    mesh(once('footG', () => new THREE.BoxGeometry(0.09, 0.016, 0.09)), once('grey', () => gloss(0x3a3a3a, 0.6, 0.1)), g).position.set(s, 0.008, 0);
  });
  const lamp = mesh(once('lampG', () => new THREE.SphereGeometry(0.02, 10, 8)), once('lampM', () => new THREE.MeshStandardMaterial({ color: 0xff3b1f, emissive: 0xff2a10, emissiveIntensity: 1.6 })), g); lamp.position.set(0, 0.215, 0);
  cone(g, -0.13, 0.16); cone(g, 0.13, 0.16); cone(g, 0, -0.17);
  /* the same "closed" sign as the 2D map, always facing the player */
  const sign = new THREE.Sprite(once('shutS', () => new THREE.SpriteMaterial({ depthTest: false, transparent: true, toneMapped: false, map: canvasTex(128, 80, (c) => {
    c.fillStyle = '#fff'; c.strokeStyle = '#c0392b'; c.lineWidth = 9; c.beginPath(); c.roundRect(6, 6, 116, 68, 12); c.fill(); c.stroke();
    c.lineWidth = 13; c.beginPath(); c.moveTo(30, 18); c.lineTo(52, 62); c.moveTo(62, 18); c.lineTo(84, 62); c.moveTo(94, 18); c.lineTo(110, 50); c.stroke();
  }) })));
  sign.scale.set(0.36, 0.225, 1); sign.position.set(x, 0.5, z); sign.renderOrder = 9; deco.add(sign);
}
/* dead end: a row of yellow bollards across the end of the road */
function bollards(deco, x, z, o) {
  const geo = once('bolG', () => new THREE.CylinderGeometry(0.022, 0.024, 0.1, 10)), mat = once('bolM', () => gloss(0xffcc1f, 0.35, 0.7));
  const ring = once('bolR', () => new THREE.CylinderGeometry(0.0235, 0.0235, 0.022, 10)), dark = once('grey', () => gloss(0x3a3a3a, 0.6, 0.1));
  [-0.17, 0, 0.17].forEach((s) => {
    const p = left(o).multiplyScalar(s).add(V3(x, ROAD_Y, z)).addScaledVector(ahead(o), 0.04);
    mesh(geo, mat, deco).position.set(p.x, p.y + 0.05, p.z); mesh(ring, dark, deco).position.set(p.x, p.y + 0.07, p.z);
  });
}
/* the BTS Skytrain: a viaduct on the north side, with a train that stops at the station */
function bts(span) {
  const g = new THREE.Group(), con = once('concrete', () => gloss(0xe0dbd2, 0.75, 0.08));
  mesh(new THREE.BoxGeometry(span, 0.13, 0.52), con, g).position.y = 1.12;
  [-0.24, 0.24].forEach((z) => { mesh(new THREE.BoxGeometry(span, 0.07, 0.04), con, g).position.set(0, 1.215, z); });
  for (let x = -span / 2 + 1; x < span / 2; x += 2) {
    mesh(new THREE.CylinderGeometry(0.085, 0.1, 1.06, 12), con, g).position.set(x, 0.53, 0);
    mesh(rbox(0.24, 0.1, 0.58, 0.02), con, g).position.set(x, 1.02, 0);
  }
  const train = new THREE.Group(), white = gloss(0xf5f7f9, 0.28, 0.85), green = gloss(0x36a852, 0.35, 0.7), blue = gloss(0x1f3f8f, 0.35, 0.7), win = gloss(0x1c2733, 0.08, 1);
  for (let k = 0; k < 3; k++) {
    const car = new THREE.Group(); car.position.x = (k - 1) * 1.22; train.add(car);
    mesh(rbox(1.16, 0.3, 0.34, 0.05), white, car).position.y = 0.17;
    mesh(new THREE.BoxGeometry(1.1, 0.045, 0.346), green, car).position.y = 0.1;
    mesh(new THREE.BoxGeometry(1.1, 0.02, 0.346), blue, car).position.y = 0.133;
    mesh(new THREE.BoxGeometry(1.02, 0.085, 0.348), win, car).position.y = 0.225;
  }
  train.position.y = 1.2; g.add(train);
  return { g, train };
}
/* x of the train at time t (s): it brakes into the station at x0, waits, then pulls out; off screen the rest of the time */
function trainX(t, x0, far) {
  const u = t % 20;
  if (u < 6) { const v = u / 6; return x0 - far * (1 - v) * (1 - v); }
  if (u < 9.5) return x0;
  if (u < 15.5) { const v = (u - 9.5) / 6; return x0 + far * v * v; }
  return x0 + far + 40;
}

/* ---------- landmarks: modelled from coloured parts, then baked into a few meshes (one per material) ---------- */
const PAINT = new Map();
/* a flat colour, baked into the vertex colours of one shared material */
function paint(c) { let m = PAINT.get(c); if (!m) { m = new THREE.MeshBasicMaterial({ color: c }); m.userData.paint = 1; PAINT.set(c, m); } return m; }
const VC = new THREE.MeshBasicMaterial(); VC.userData.paint = 2; // keeps the geometry's own vertex colours
const UNIT = new THREE.BoxGeometry(1, 1, 1);
/* a w x h x d box standing on height y, centred on x, z */
function box(g, w, h, d, c, x, y, z, ry = 0) { const m = new THREE.Mesh(UNIT, typeof c === 'number' ? paint(c) : c); m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); m.rotation.y = ry; g.add(m); return m; }
function cyl(g, r0, r1, h, c, x, y, z, seg = 12) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), paint(c)); m.position.set(x, y + h / 2, z); g.add(m); return m; }
function ball(g, r, c, x, y, z, seg = 8) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(4, seg * 0.75 | 0)), paint(c)); m.position.set(x, y, z); g.add(m); return m; }
function part(g, geo, c, x, y, z) { const m = new THREE.Mesh(geo, typeof c === 'number' ? paint(c) : c); m.position.set(x, y, z); g.add(m); return m; }
function plane(g, w, h, mat, x, y, z, ry = 0) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; }
/* a printed sign, or a lit one (neon, shop windows) that keeps its colours whatever the light */
const signMat = (w, h, draw) => gloss(0xffffff, 0.5, 0.3, { map: canvasTex(w, h, draw) });
const litMat = (w, h, draw) => new THREE.MeshBasicMaterial({ map: canvasTex(w, h, draw), toneMapped: false });
const glassMat = () => once('glassM', () => new THREE.MeshPhysicalMaterial({ color: 0xcfeaf7, transparent: true, opacity: 0.32, roughness: 0.05, clearcoat: 1, depthWrite: false }));
let paintM = null;
function bake(root) {
  if (!paintM) paintM = gloss(0xffffff, 0.55, 0.3, { vertexColors: true });
  root.updateMatrixWorld(true);
  const by = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), kind = o.material.userData.paint;
    g.applyMatrix4(o.matrixWorld);
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv' && !(a === 'color' && kind === 2)) g.deleteAttribute(a);
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (kind === 1) { const c = o.material.color, col = new Float32Array(n * 3); for (let i = 0; i < n * 3; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    const mat = kind ? paintM : o.material;
    if (!by.has(mat)) by.set(mat, []);
    by.get(mat).push(g);
  });
  const out = new THREE.Group();
  by.forEach((list, mat) => {
    const geo = list.length > 1 ? mergeGeometries(list) : list[0];
    if (list.length > 1) list.forEach((x) => x.dispose());
    const m = new THREE.Mesh(geo, mat); m.castShadow = mat === paintM; m.receiveShadow = !mat.transparent; out.add(m);
  });
  return out;
}
/* a hipped roof w x d, h high: a ridge along x */
function hipRoof(w, d, h) {
  const x = w / 2, z = d / 2, r = Math.max(0, x - z), A = [-x, 0, z], B = [x, 0, z], C = [x, 0, -z], D = [-x, 0, -z], E = [-r, h, 0], F = [r, h, 0], pos = [];
  [A, B, F, A, F, E, C, D, E, C, E, F, B, C, F, D, A, E].forEach((p) => pos.push(p[0], p[1], p[2]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
/* a market umbrella: n panels in two colours with a short valance */
function umbrellaGeo(R, h, c1, c2, n = 8, drop = 0.03) {
  const pos = [], col = [], A = new THREE.Color(c1), B = new THREE.Color(c2);
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, c = i % 2 ? A : B;
    const x0 = Math.cos(a0) * R, z0 = Math.sin(a0) * R, x1 = Math.cos(a1) * R, z1 = Math.sin(a1) * R;
    pos.push(0, h, 0, x1, 0, z1, x0, 0, z0, x0, 0, z0, x1, 0, z1, x1, -drop, z1, x0, 0, z0, x1, -drop, z1, x0, -drop, z0);
    for (let k = 0; k < 9; k++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); return g;
}
function text(c, s, x, y, font, color, align = 'center') { c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y); }
function scooter(g, x, z, ry, col) {
  const s = new THREE.Group(); s.position.set(x, G, z); s.rotation.y = ry; g.add(s);
  for (const wx of [-0.055, 0.055]) part(s, new THREE.CylinderGeometry(0.024, 0.024, 0.016, 12).rotateX(Math.PI / 2), 0x222224, wx, 0.024, 0);
  box(s, 0.075, 0.046, 0.038, col, 0.022, 0.03, 0); box(s, 0.06, 0.014, 0.032, 0x1d1d1f, 0.026, 0.076, 0);
  box(s, 0.05, 0.01, 0.032, col, -0.025, 0.028, 0); box(s, 0.014, 0.085, 0.024, col, -0.055, 0.03, 0); box(s, 0.012, 0.012, 0.078, 0x2b2b2b, -0.058, 0.115, 0);
}
function tree(g, x, z, s = 1) {
  cyl(g, 0.018 * s, 0.026 * s, 0.2 * s, 0x7a5232, x, G, z, 8);
  [[0, 0.24, 0, 0.1], [0.06, 0.2, 0.03, 0.075], [-0.05, 0.21, -0.03, 0.08], [0.01, 0.3, -0.02, 0.07]].forEach(([dx, y, dz, r], i) => ball(g, r * s, i % 2 ? 0x4fae46 : 0x3d9a3c, x + dx * s, G + y * s, z + dz * s, 10));
}
/* the BTS station, built around the line (the group sits at the viaduct's x of the stop, z of the line) */
function station() {
  const g = new THREE.Group(), con = 0xe3ded5, roof = 0xf5f6f7, blue = 0x2457a6, L = 3.9;
  box(g, 3.3, 0.26, 0.86, con, 0, 0.62, 0);                           // ticket hall under the platforms
  box(g, 3.36, 0.035, 0.92, 0xd2ccc1, 0, 0.88, 0);
  box(g, 3.2, 0.075, 0.012, 0x34536f, 0, 0.66, 0.432);                // window strip
  box(g, 3.36, 0.03, 0.02, blue, 0, 0.84, 0.45);                      // blue band
  for (const s of [-1, 1]) box(g, L, 0.15, 0.27, con, 0, 1.05, s * 0.385); // platforms, either side of the track
  for (const s of [-1, 1]) box(g, L, 0.2, 0.012, glassMat(), 0, 1.2, s * 0.515); // glass screens
  for (const x of [-1.8, -0.6, 0.6, 1.8]) for (const s of [-1, 1]) cyl(g, 0.017, 0.017, 0.42, 0xc9ced4, x, 1.2, s * 0.6, 8);
  /* the curved roof over the platforms: solid on the far side, glazed on the near side so the train shows when it stops */
  const R = 1.4, a = Math.asin(0.66 / R), arc = (a0, a1, len, th = 0.045) => { // angles from the top; + is the road side
    const sh = new THREE.Shape(); sh.absarc(0, 0, R + 0.004, Math.PI / 2 + a0, Math.PI / 2 + a1, false); sh.absarc(0, 0, R - th, Math.PI / 2 + a1, Math.PI / 2 + a0, true);
    const rg = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 12 }); rg.translate(0, 0, -len / 2); rg.rotateY(Math.PI / 2); return rg;
  };
  part(g, arc(-a, -0.12 * a, L + 0.1), roof, 0, 0.32, 0);
  part(g, arc(-0.12 * a, a, L + 0.1, 0.02), glassMat(), 0, 0.32, 0);
  for (let x = -1.95; x <= 1.96; x += 0.65) part(g, arc(-0.13 * a, a, 0.03, 0.05), 0xe9ecef, x, 0.32, 0); // glazing ribs
  for (const s of [-1, 1]) box(g, L + 0.12, 0.035, 0.04, blue, 0, 0.32 + Math.sqrt(R * R - 0.66 * 0.66) - 0.03, s * 0.66);
  for (const x of [-1.25, 1.25]) cyl(g, 0.1, 0.11, 0.62, con, x, 0, 0, 14); // piers
  /* stairs down to the pavement on the road side, their feet by the taxi stop */
  for (const s of [-1, 1]) {
    const n = 12, x0 = 0.3, x1 = 1.42, y1 = 0.64, z = 0.505, w = 0.15, run = (x1 - x0) / n;
    for (let i = 0; i < n; i++) box(g, run + 0.003, (y1 - G) * (i + 1) / n, w, con, s * (x0 + run * (i + 0.5)), G, z);
    const len = Math.hypot(x1 - x0, y1 - G), ang = Math.atan2(y1 - G, x1 - x0);
    const wall = box(g, len, 0.075, 0.018, 0xd4cec3, s * (x0 + x1) / 2, (G + y1) / 2 - 0.01, z + w / 2 + 0.005); wall.rotation.z = s * ang;
    const rail = box(g, len, 0.014, 0.022, blue, s * (x0 + x1) / 2, (G + y1) / 2 + 0.07, z + w / 2 + 0.005); rail.rotation.z = s * ang;
  }
  /* station name: "ทองหล่อ Thong Lo", with a train, high on the roof edge (the stop's pin floats in front of the hall) */
  box(g, 1.42, 0.22, 0.03, 0xd9dde2, 0, 1.5, 0.655);
  plane(g, 1.36, 0.2, signMat(544, 80, (c) => {
    c.fillStyle = '#1f4f9e'; c.beginPath(); c.roundRect(0, 0, 544, 80, 14); c.fill(); c.fillStyle = '#fff';
    c.beginPath(); c.roundRect(22, 16, 58, 40, 10); c.fill(); c.fillStyle = '#1f4f9e'; c.fillRect(30, 24, 18, 13); c.fillRect(54, 24, 18, 13);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(36, 63, 6, 0, 7); c.arc(66, 63, 6, 0, 7); c.fill();
    text(c, 'ทองหล่อ', 196, 44, '700 50px ' + FONT_TH, '#fff'); text(c, 'Thong Lo', 410, 42, '800 46px ' + FONT, '#fff');
  }), 0, 1.61, 0.672);
  return g;
}
function bank() {
  const g = new THREE.Group(), stone = 0xe4dccb, cream = 0xf3ecdd, navy = 0x2b5597, white = 0xfdfbf6;
  box(g, 1.0, 0.035, 0.92, stone, 0, G, -0.02);                       // plinth
  box(g, 0.9, 0.36, 0.56, cream, 0, G + 0.035, -0.17);                // hall
  box(g, 0.97, 0.05, 0.63, white, 0, G + 0.395, -0.17);               // cornice
  box(g, 0.86, 0.045, 0.52, navy, 0, G + 0.445, -0.17);               // roof
  for (const x of [-0.39, 0.39]) box(g, 0.075, 0.2, 0.012, 0x34506e, x, G + 0.12, 0.112);
  box(g, 0.7, 0.085, 0.3, stone, 0, G + 0.035, 0.26);                 // portico floor
  box(g, 0.58, 0.055, 0.06, stone, 0, G + 0.035, 0.44); box(g, 0.58, 0.028, 0.06, stone, 0, G + 0.035, 0.5); // steps
  for (const x of [-0.27, -0.09, 0.09, 0.27]) {
    cyl(g, 0.028, 0.033, 0.25, white, x, G + 0.13, 0.34, 14);
    box(g, 0.075, 0.018, 0.075, white, x, G + 0.12, 0.34); box(g, 0.075, 0.02, 0.075, white, x, G + 0.375, 0.34);
  }
  box(g, 0.1, 0.18, 0.012, 0x6b4a2b, 0, G + 0.12, 0.112);             // door
  box(g, 0.72, 0.055, 0.32, white, 0, G + 0.395, 0.26);               // entablature
  const s = new THREE.Shape(); s.moveTo(-0.38, 0); s.lineTo(0.38, 0); s.lineTo(0, 0.15); s.closePath();
  const ped = new THREE.ExtrudeGeometry(s, { depth: 0.32, bevelEnabled: false }); ped.translate(0, 0, -0.16);
  part(g, ped, white, 0, G + 0.45, 0.26);
  plane(g, 0.68, 0.046, signMat(512, 36, (c) => {
    c.fillStyle = '#fdfbf6'; c.fillRect(0, 0, 512, 36);
    text(c, 'ธนาคาร', 150, 20, '700 30px ' + FONT_TH, '#1d3f7a'); text(c, 'BANK', 360, 19, '800 30px ' + FONT, '#1d3f7a');
  }), 0, G + 0.4225, 0.4205);
  /* a gold baht coin on the roof */
  const coin = new THREE.Group(); coin.position.set(0, G + 0.645, -0.2); g.add(coin);
  part(coin, new THREE.CylinderGeometry(0.145, 0.145, 0.04, 40).rotateX(Math.PI / 2), 0xd9a521, 0, 0, 0);
  part(coin, new THREE.CircleGeometry(0.145, 40), new THREE.MeshPhysicalMaterial({ map: canvasTex(128, 128, (c) => {
    const gr = c.createRadialGradient(50, 46, 6, 64, 64, 66); gr.addColorStop(0, '#fff4b0'); gr.addColorStop(0.55, '#f4c63a'); gr.addColorStop(1, '#c58c10');
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128); c.lineWidth = 6; c.strokeStyle = '#b37d0b'; c.beginPath(); c.arc(64, 64, 52, 0, 7); c.stroke();
    text(c, '฿', 64, 68, '800 78px ' + FONT_TH, '#9a6406');
  }), metalness: 0.35, roughness: 0.3, clearcoat: 0.8 }), 0, 0, 0.0205);
  for (const x of [-0.07, 0.07]) box(g, 0.025, 0.04, 0.025, 0xa7adb3, x, G + 0.485, -0.2);
  /* the Thai flag in front */
  cyl(g, 0.008, 0.011, 0.64, 0xdfe3e8, 0.44, G, 0.44, 8);
  plane(g, 0.17, 0.11, gloss(0xffffff, 0.6, 0.1, { side: THREE.DoubleSide, map: canvasTex(60, 36, (c) => {
    [['#d62b2b', 0, 6], ['#fff', 6, 6], ['#253b8f', 12, 12], ['#fff', 24, 6], ['#d62b2b', 30, 6]].forEach(([f, y, h]) => { c.fillStyle = f; c.fillRect(0, y, 60, h); });
  }) }), 0.44 + 0.087, G + 0.57, 0.44);
  return g;
}
function shop() {
  const g = new THREE.Group(), teal = 0x10a39a, wall = 0xf5f5f0;
  box(g, 0.9, 0.31, 0.62, wall, 0, G, -0.13);                         // z -0.44..0.18
  box(g, 0.92, 0.09, 0.64, teal, 0, G + 0.225, -0.13);                // lit fascia all round
  box(g, 0.95, 0.03, 0.67, 0xd4d6d1, 0, G + 0.31, -0.13);             // roof
  for (const x of [-0.25, -0.06]) box(g, 0.13, 0.075, 0.11, 0xc3c8cd, x, G + 0.34, -0.3); // air-con units
  plane(g, 0.84, 0.072, litMat(384, 32, (c) => {
    c.fillStyle = '#10a39a'; c.fillRect(0, 0, 384, 32); text(c, 'MINI MART · 24 H', 192, 17, '800 25px ' + FONT, '#fff');
  }), 0, G + 0.27, 0.192);
  plane(g, 0.8, 0.18, litMat(256, 64, (c) => {                         // the lit shop window: shelves and a glass door
    c.fillStyle = '#f3fbff'; c.fillRect(0, 0, 256, 64);
    const cols = ['#e8433b', '#2f86d6', '#f2c230', '#3bb36a', '#f07a2a', '#8e5ac8', '#ff7eb6'];
    for (let r = 0; r < 3; r++) { for (let x = 3, k = r; x < 250; x += 7, k += 3) { c.fillStyle = cols[k % cols.length]; c.fillRect(x, 6 + r * 18, 5, 10); } c.fillStyle = '#b8c4cc'; c.fillRect(0, 16 + r * 18, 256, 3); }
    c.fillStyle = '#e4f3fb'; c.fillRect(104, 0, 48, 64); c.strokeStyle = '#7d8b96'; c.lineWidth = 3; c.strokeRect(104, 1.5, 48, 62);
    c.beginPath(); c.moveTo(128, 0); c.lineTo(128, 64); c.stroke(); c.fillStyle = '#7d8b96'; [52, 204].forEach((x) => c.fillRect(x - 1, 0, 3, 64));
  }), 0, G + 0.1, 0.182);
  /* the "24" pole sign at the corner */
  cyl(g, 0.016, 0.019, 0.5, 0x9ba1a7, 0.44, G, 0.41, 8);
  box(g, 0.23, 0.23, 0.045, teal, 0.44, G + 0.44, 0.41);
  plane(g, 0.2, 0.2, litMat(128, 128, (c) => {
    c.fillStyle = '#10a39a'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(10, 10, 108, 108, 22); c.fill();
    text(c, '24', 64, 60, '800 70px ' + FONT, '#0c8a82'); text(c, 'HOURS', 64, 103, '800 21px ' + FONT, '#0c8a82');
  }), 0.44, G + 0.555, 0.4335);
  box(g, 0.1, 0.07, 0.07, 0xf4f6f8, -0.36, G, 0.25); box(g, 0.106, 0.016, 0.076, 0x1f78d1, -0.36, G + 0.07, 0.25); // ice chest
  scooter(g, -0.13, 0.37, 0.25, 0xd8322b); scooter(g, 0.1, 0.38, -0.15, 0x2c2c30);
  return g;
}
function bar() {
  const g = new THREE.Group(), dark = 0x3b3047, wood = 0x9a6a3c;
  box(g, 0.86, 0.34, 0.46, dark, 0, G, -0.26);                        // z -0.49..-0.03
  box(g, 0.9, 0.03, 0.5, 0x2a2233, 0, G + 0.34, -0.26);
  const warm = (w, h) => litMat(w, h, (c) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffcf7a'); gr.addColorStop(1, '#e8892a'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(60,30,10,.35)'; c.fillRect(w / 2 - 1, 0, 2, h); });
  plane(g, 0.15, 0.21, warm(32, 48), -0.24, G + 0.105, -0.026); plane(g, 0.32, 0.13, warm(64, 32), 0.14, G + 0.15, -0.026);
  /* the neon sign standing on the roof edge */
  box(g, 0.66, 0.25, 0.035, 0x18121e, 0, G + 0.35, -0.07);
  plane(g, 0.62, 0.22, litMat(256, 92, (c) => {
    c.fillStyle = '#18121e'; c.fillRect(0, 0, 256, 92); c.lineJoin = 'round'; c.lineCap = 'round';
    c.shadowColor = '#ff3fc8'; c.shadowBlur = 14; text(c, 'BAR', 160, 50, '800 66px ' + FONT, '#ff7ce0');
    c.shadowColor = '#38e8ff'; c.strokeStyle = '#a6f6ff'; c.lineWidth = 6; c.beginPath();
    c.moveTo(22, 18); c.lineTo(78, 18); c.lineTo(50, 50); c.closePath(); c.moveTo(50, 50); c.lineTo(50, 76); c.moveTo(36, 78); c.lineTo(64, 78); c.stroke();
    c.fillStyle = '#9cff5a'; c.shadowColor = '#9cff5a'; c.beginPath(); c.arc(56, 27, 6, 0, 7); c.fill();
  }), 0, G + 0.475, -0.0515);
  box(g, 0.86, 0.02, 0.48, wood, 0, G, 0.22);                         // terrace deck, z -0.02..0.46
  for (const [x, z] of [[-0.26, 0.17], [0.04, 0.31], [0.3, 0.15]]) {
    cyl(g, 0.01, 0.014, 0.13, 0x2a2a2a, x, G + 0.02, z, 8); cyl(g, 0.055, 0.055, 0.014, 0x6b4426, x, G + 0.15, z, 14);
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.5; cyl(g, 0.02, 0.02, 0.085, 0xd0392f, x + Math.cos(a) * 0.088, G + 0.02, z + Math.sin(a) * 0.088, 10); }
  }
  /* string lights over the terrace */
  for (const x of [-0.41, 0.41]) cyl(g, 0.009, 0.009, 0.37, 0x2a2a2a, x, G + 0.02, 0.45, 6);
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false }), wire = 0x262626;
  [[[-0.41, 0.33, -0.03], [0.41, 0.39, 0.45]], [[0.41, 0.33, -0.03], [-0.41, 0.39, 0.45]], [[-0.41, 0.39, 0.45], [0.41, 0.39, 0.45]]].forEach(([a, b]) => {
    const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(V3(a[0] + (b[0] - a[0]) * t, G + a[1] + (b[1] - a[1]) * t - 0.07 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t)); }
    const cv = new THREE.CatmullRomCurve3(pts); part(g, new THREE.TubeGeometry(cv, 16, 0.0035, 4), wire, 0, 0, 0);
    for (let i = 1; i < 9; i++) { const p = cv.getPoint(i / 9); part(g, once('bulbG', () => new THREE.SphereGeometry(0.013, 8, 6)), bulb, p.x, p.y - 0.012, p.z); }
  });
  for (const [x, y] of [[0.37, 0], [0.37, 0.05], [0.29, 0]]) box(g, 0.075, 0.05, 0.06, 0x2f8f3a, x, G + 0.02 + y, 0.02); // crates
  return g;
}
function market() {
  const g = new THREE.Group(), UMB = [[0xe53935, 0xffffff], [0x1e63c6, 0xffffff], [0x2e9e48, 0xffe35a], [0xff8a1c, 0xffffff], [0xd63384, 0xffffff], [0x1e63c6, 0xffe35a]];
  const FRUIT = [0xff9a1f, 0x7cc142, 0xe5322d, 0xf2d33b, 0xe0457b, 0x9fd36a, 0x8b4fc0, 0xffd27a];
  box(g, 1.08, 0.012, 1.04, 0xbdb5a6, 0, G, -0.02);                    // worn concrete
  [-0.35, -0.02, 0.3].forEach((z, r) => [-0.36, 0, 0.36].forEach((x, c) => {
    const k = r * 3 + c, u = UMB[(k * 5) % UMB.length], h = 0.3 + (k % 2) * 0.035;
    box(g, 0.25, 0.1, 0.15, 0xb4874f, x, G + 0.012, z);
    box(g, 0.28, 0.014, 0.18, 0xe2c08a, x, G + 0.112, z);
    for (let i = 0; i < 8; i++) ball(g, 0.024, FRUIT[(k * 3 + (i >> 1)) % FRUIT.length], x - 0.09 + (i % 4) * 0.06, G + 0.148, z - 0.035 + (i >> 2) * 0.07, 7);
    cyl(g, 0.006, 0.006, h, 0x8d9299, x, G + 0.126, z - 0.05, 6);
    part(g, umbrellaGeo(0.165, 0.07, u[0], u[1]), VC, x, G + 0.126 + h, z - 0.05).rotation.y = k * 0.4;
  }));
  /* the gate on the street side */
  for (const x of [-0.51, 0.51]) box(g, 0.045, 0.5, 0.045, 0xc62828, x, G, 0.5);
  box(g, 1.08, 0.12, 0.04, 0xc62828, 0, G + 0.42, 0.5);
  plane(g, 0.98, 0.1, signMat(512, 52, (c) => {
    c.fillStyle = '#c62828'; c.fillRect(0, 0, 512, 52);
    text(c, 'ตลาด', 190, 28, '700 44px ' + FONT_TH, '#ffd54a'); text(c, 'MARKET', 340, 27, '800 30px ' + FONT, '#fff');
  }), 0, G + 0.48, 0.521);
  return g;
}
function house() {
  const g = new THREE.Group(), wall = 0xfdf5e6, fence = 0xf0e4c8;
  box(g, 1.1, 0.08, 0.03, fence, 0, G, -0.535);                       // garden wall
  for (const x of [-0.535, 0.535]) box(g, 0.03, 0.08, 1.1, fence, x, G, 0);
  box(g, 0.52, 0.08, 0.03, fence, -0.29, G, 0.535); box(g, 0.24, 0.08, 0.03, fence, 0.43, G, 0.535);
  box(g, 0.3, 0.07, 0.012, 0x3b4148, 0.16, G, 0.535);                 // sliding gate
  box(g, 0.28, 0.008, 0.5, 0xd8d2c6, 0.16, G + 0.006, 0.28);          // driveway
  box(g, 0.6, 0.34, 0.42, wall, -0.1, G, -0.25);                      // the house, z -0.46..-0.04
  box(g, 0.62, 0.022, 0.44, 0xffffff, -0.1, G + 0.165, -0.25);
  part(g, hipRoof(0.76, 0.58, 0.24), 0xd4622f, -0.1, G + 0.34, -0.25);
  for (const x of [-0.29, -0.1, 0.09]) box(g, 0.09, 0.085, 0.012, 0x2f5577, x, G + 0.215, -0.035);
  box(g, 0.085, 0.15, 0.012, 0x8a5530, -0.24, G, -0.035); box(g, 0.16, 0.09, 0.012, 0x2f5577, 0.03, G + 0.05, -0.035);
  box(g, 0.24, 0.015, 0.2, 0xfafafa, 0.16, G + 0.21, 0.07); for (const x of [0.06, 0.26]) cyl(g, 0.008, 0.008, 0.21, 0xfafafa, x, G, 0.16, 6); // carport
  scooter(g, 0.16, 0.1, 1.57, 0x2d6cdf);
  tree(g, 0.36, -0.33, 1.05);
  for (const [x, z] of [[-0.42, 0.06], [-0.3, 0.1], [0.42, 0.2], [0.43, 0.42], [-0.16, 0.44]]) ball(g, 0.045, 0x5cae4a, x, G + 0.035, z, 9);
  /* the spirit house by the gate, on its pillar, with garlands */
  cyl(g, 0.016, 0.02, 0.16, 0xf2efe8, -0.42, G, 0.38, 8);
  box(g, 0.085, 0.012, 0.085, 0xd8a426, -0.42, G + 0.16, 0.38);
  box(g, 0.055, 0.05, 0.055, 0xc8282b, -0.42, G + 0.172, 0.38);
  part(g, new THREE.ConeGeometry(0.052, 0.07, 4).rotateY(Math.PI / 4), 0xe2b230, -0.42, G + 0.257, 0.38);
  for (let i = 0; i < 4; i++) ball(g, 0.011, 0xff9d1c, -0.42 + Math.cos(i * 1.57) * 0.03, G + 0.178, 0.38 + Math.sin(i * 1.57) * 0.03, 6);
  return g;
}
/* the condo tower: lobby on the -x side (the road), the camera sees its -x and +z faces */
function condo() {
  const g = new THREE.Group(), white = 0xf6f4ee, glass = 0x5b8fae, accent = 0xff7f5c, fl = 8, fh = 0.21, top = G + 0.2;
  box(g, 1.04, 0.2, 1.74, 0xd9d4ca, 0, G, 0);                         // podium
  plane(g, 1.1, 0.13, litMat(256, 32, (c) => {
    c.fillStyle = '#ffe3a8'; c.fillRect(0, 0, 256, 32); c.fillStyle = '#9a7a52'; for (let x = 0; x <= 256; x += 32) c.fillRect(x - 1.5, 0, 3, 32);
  }), -0.521, G + 0.085, 0.1, -Math.PI / 2);
  box(g, 0.2, 0.02, 0.56, white, -0.6, G + 0.17, 0.1);                // drop-off canopy
  for (const z of [-0.14, 0.34]) cyl(g, 0.01, 0.01, 0.17, 0xbfc4c9, -0.68, G, z, 6);
  box(g, 0.84, fl * fh, 1.5, glass, 0, top, 0);
  for (let i = 0; i <= fl; i++) box(g, 0.94, 0.026, 1.6, white, 0, top + i * fh - 0.013, 0); // balconies
  for (const [x, z] of [[-0.45, -0.78], [-0.45, 0.78], [0.45, -0.78], [0.45, 0.78]]) box(g, 0.07, fl * fh, 0.07, white, x, top, z);
  box(g, 0.14, fl * fh, 0.022, accent, 0.18, top, 0.801); box(g, 0.022, fl * fh, 0.14, accent, -0.471, top, -0.3);
  const R = top + fl * fh;
  box(g, 0.9, 0.08, 1.56, white, 0, R, 0);
  box(g, 0.36, 0.012, 0.62, 0x46b8e6, -0.12, R + 0.08, 0.25);         // rooftop pool
  box(g, 0.3, 0.04, 0.5, 0x5fae4f, 0.18, R + 0.08, -0.4);
  for (const [x, z] of [[0.05, -0.12], [0.33, -0.12], [0.05, -0.68], [0.33, -0.68]]) box(g, 0.02, 0.16, 0.02, white, x, R + 0.08, z);
  box(g, 0.3, 0.02, 0.58, white, 0.19, R + 0.24, -0.4);
  plane(g, 0.6, 0.075, signMat(320, 40, (c) => { c.fillStyle = '#3a4650'; c.fillRect(0, 0, 320, 40); text(c, 'CONDO', 160, 22, '800 32px ' + FONT, '#fff'); }), 0, R + 0.04, 0.781);
  return g;
}
const BUILD = { bts: station, bank, shop, bar, market, house, condo };
const SCALE = { bank: 1.1, shop: 1.12, bar: 1.1, market: 1.06 };

/* ---------- the taxi: a pink Bangkok sedan, built facing +x then turned to face north ---------- */
function taxiCar() {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g); g.rotation.y = Math.PI / 2; g.scale.setScalar(CAR_S);
  const pink = gloss(0xff4d97, 0.24, 1, { clearcoatRoughness: 0.06 }), glass = gloss(0x1f2c3b, 0.05, 1, { clearcoatRoughness: 0.03 });
  const rubber = gloss(0x24211f, 0.75, 0.05), chrome = gloss(0xe6ebf0, 0.22, 0.8), dark = gloss(0x34312e, 0.55, 0.2), W = 0.2;
  const s = new THREE.Shape();
  s.moveTo(-0.212, 0.04); s.lineTo(0.205, 0.04); s.quadraticCurveTo(0.228, 0.042, 0.228, 0.07); s.lineTo(0.222, 0.097);
  s.quadraticCurveTo(0.2, 0.108, 0.12, 0.112); s.lineTo(-0.16, 0.116); s.quadraticCurveTo(-0.214, 0.114, -0.222, 0.094); s.lineTo(-0.224, 0.06); s.quadraticCurveTo(-0.222, 0.04, -0.212, 0.04);
  const body = new THREE.ExtrudeGeometry(s, { depth: W - 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 3, curveSegments: 6 });
  body.translate(0, 0, -(W - 0.03) / 2); mesh(body, pink, g);
  const c = new THREE.Shape();
  c.moveTo(-0.17, 0.11); c.lineTo(0.095, 0.11); c.quadraticCurveTo(0.055, 0.168, 0.025, 0.176); c.lineTo(-0.112, 0.176); c.quadraticCurveTo(-0.15, 0.17, -0.17, 0.11);
  const cab = new THREE.ExtrudeGeometry(c, { depth: W - 0.07, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 6 });
  cab.translate(0, 0, -(W - 0.07) / 2); mesh(cab, glass, g);
  mesh(rbox(0.15, 0.018, W - 0.04, 0.007), pink, g).position.set(-0.044, 0.188, 0);
  mesh(new THREE.BoxGeometry(0.016, 0.07, W - 0.045), pink, g).position.set(-0.035, 0.145, 0); // B-pillar
  /* roof sign, readable from the front and the back */
  const signT = canvasTex(256, 72, (x) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 72); x.fillStyle = '#d62032'; x.font = 'bold 42px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('TAXI-METER', 128, 32); x.fillStyle = '#2348a0'; x.fillRect(0, 60, 256, 12);
  });
  const signF = gloss(0xffffff, 0.3, 0.6, { map: signT }), signW = gloss(0xffffff, 0.3, 0.6);
  const sign = mesh(new THREE.BoxGeometry(0.036, 0.044, 0.15), [signF, signF, signW, signW, signW, signW], g); sign.position.set(-0.04, 0.218, 0);
  /* wheels, lights, bumpers */
  const wg = once('wheelG', () => new THREE.CylinderGeometry(0.05, 0.05, 0.042, 18).rotateX(Math.PI / 2)), hg = once('hubG', () => new THREE.CylinderGeometry(0.026, 0.026, 0.045, 12).rotateX(Math.PI / 2));
  [[0.14, 1], [0.14, -1], [-0.145, 1], [-0.145, -1]].forEach(([x, sd]) => { mesh(wg, rubber, g).position.set(x, 0.05, sd * 0.088); mesh(hg, chrome, g).position.set(x, 0.05, sd * 0.09); });
  const head = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff1c0, emissiveIntensity: 1.1 }), tail = new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0xd01010, emissiveIntensity: 0.9 });
  const lg = new THREE.SphereGeometry(0.02, 12, 8);
  [-0.062, 0.062].forEach((z) => {
    const h = mesh(lg, head, g); h.position.set(0.228, 0.08, z); h.scale.set(0.5, 0.75, 1.3);
    const t = mesh(lg, tail, g); t.position.set(-0.226, 0.086, z); t.scale.set(0.5, 0.7, 1.4);
  });
  mesh(rbox(0.03, 0.03, W + 0.004, 0.008), dark, g).position.set(0.222, 0.05, 0);
  mesh(rbox(0.03, 0.03, W + 0.004, 0.008), dark, g).position.set(-0.218, 0.05, 0);
  /* the red "vacant" light behind the windscreen */
  mesh(new THREE.BoxGeometry(0.012, 0.012, 0.03), tail, g).position.set(0.07, 0.124, 0.045);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return root;
}
function pinMesh() {
  const g = new THREE.Group(), red = gloss(0xe8412c, 0.22, 0.9, { clearcoatRoughness: 0.1 });
  mesh(new THREE.ConeGeometry(0.095, 0.3, 24).rotateX(Math.PI).translate(0, 0.15, 0), red, g);
  mesh(new THREE.SphereGeometry(0.15, 28, 18), red, g).position.y = 0.34;
  return g;
}
function badgeTex(ic) {
  return canvasTex(128, 128, (x) => {
    x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fill(); x.lineWidth = 9; x.strokeStyle = '#e8412c'; x.stroke();
    x.font = '62px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ic, 64, 70);
  });
}

/* ---------- the neighbourhood ---------- */
const edgeOf = (m, a, b) => m.e[a < b ? a + '-' + b : b + '-' + a];
function nb(N, n, h) { const x = n % N + DX[h], y = Math.floor(n / N) + DZ[h]; return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x; }
const LOW = [['building-small-a', 0.72], ['building-small-d', 0.7], ['building-garage', 0.95]];
const TALL = [['building-small-b', 1], ['building-small-c', 1], ['building-small-a', 1.15], ['building-small-d', 1.1]];
/* inside the map buildings stay low so they never hide the taxi; the rings around are taller */
function block(list, deco, x, z, kind, w = BW, d = BW) {
  const r = rnd(), pal = kind === 'tall' ? ROOFS : QUIET;
  const roof = pal[Math.floor(rnd() * pal.length)];
  if (kind === 'tall') { const [n, s] = TALL[Math.floor(rnd() * TALL.length)]; put(list, n, x, z, 0, w, s, d, roof); return; }
  if (kind === 'park' || (kind === 'low' && r >= 0.72 && r < 0.92)) { put(list, 'grass', x, z, 0, w, 1, d); palms(deco, x, z, kind === 'park' ? 1 + Math.floor(rnd() * 2) : 2); return; }
  if (kind === 'low' && r >= 0.92) { put(list, 'pavement-fountain', x, z, Math.floor(rnd() * 4), w, 1, d); return; }
  const [n, s] = LOW[Math.floor(rnd() * LOW.length)]; put(list, n, x, z, 0, w, s, d, roof);
}
/* centre and width of tile row/column i: even = road (RW), odd = block (BW), then two rings of blocks */
function cw(i, T, off) {
  if (i >= 0 && i < T) return [i - off, i % 2 ? BW : RW];
  const o = i < 0 ? -1 : 1, k = i < 0 ? -1 - i : i - T; // 0 or 1 ring away
  return [o * (off + 1 + k * BW), BW];
}
/* where a place's building stands: block centre (the station: on the line above its stop; the condo also takes the tile next to it) */
function placeAt(p, N) {
  const off = N - 1;
  if (p.k === 'bts') return V3((p.n % N) * 2 - off, 0, -N);
  return V3(2 * p.b[0] + 1 - off, 0, 2 * p.b[1] + 1 - off - (p.k === 'condo' ? 0.4 : 0));
}
/* the fixed part: road tiles from the links that exist, filler blocks, landmarks; one-way arrows and closures come per ride */
function buildCity(m, N, deco, places) {
  const list = [], T = 2 * N - 1, off = N - 1, used = new Map();
  let stX = null;
  for (const p of places) {
    if (p.k === 'bts') { stX = placeAt(p, N).x; continue; }
    const i = 2 * p.b[0] + 1, j = 2 * p.b[1] + 1; used.set(i + ',' + j, p.k);
    if (p.k === 'condo') { used.set(i + ',' + (j - 1), 'condo'); used.set(i + ',' + (j + 1), 'plaza'); } // keep the tower's foot in view
  }
  for (let j = -2; j <= T + 1; j++) for (let i = -2; i <= T + 1; i++) {
    const [x, w] = cw(i, T, off), [z, d] = cw(j, T, off), lm = used.get(i + ',' + j);
    if (lm === 'plaza') { put(list, 'grass', x, z, 0, w, 1, d); palm(deco, x + 0.25, z, 0.9, rr(0, 6.28)); continue; }
    if (lm) { put(list, lm === 'house' ? 'grass' : 'pavement', x, z, 0, w, 1, d); continue; }
    if (i < 0 || j < 0 || i >= T || j >= T) {
      if (j === -1) { put(list, 'pavement', x, z, 0, w, 1, d); if ((stX === null || Math.abs(x - stX) > 2.4) && rnd() < 0.35) palm(deco, x + rr(-0.3, 0.3), z + 0.38, rr(0.7, 0.85), rr(0, 6.28)); }
      else block(list, deco, x, z, j >= T ? (rnd() < 0.5 ? 'park' : 'low') : 'tall', w, d);
      continue;
    }
    if (i % 2 === 0 && j % 2 === 0) {
      const n = (j / 2) * N + i / 2, open = [];
      for (let h = 0; h < 4; h++) { const b = nb(N, n, h); if (b >= 0 && edgeOf(m, n, b)) open.push(h); }
      if (open.length === 1) {
        const o = open[0], k = o % 2, dd = ahead(o).multiplyScalar(RW / 4);
        put(list, 'road-straight', x + dd.x, z + dd.z, k, RW, 1, RW / 2); put(list, 'pavement', x - dd.x, z - dd.z, k, RW, 1, RW / 2); bollards(deco, x, z, o);
      } else { const [name, k] = fit(open); put(list, name, x, z, k, RW, 1, RW); }
    } else if (i % 2 && j % 2) block(list, deco, x, z, j === 1 ? 'shop' : 'low');
    else {
      const horiz = i % 2 === 1, a = horiz ? (j / 2) * N + (i - 1) / 2 : ((j - 1) / 2) * N + i / 2, b = horiz ? a + 1 : a + N;
      if (!edgeOf(m, a, b)) { block(list, deco, x, z, 'park', w, d); continue; } // a missing link: a pocket park
      put(list, 'road-straight', x, z, horiz ? 1 : 0, RW, 1, BW);
    }
  }
  return { geo: merged(list), stX };
}
function buildPlaces(places, N) {
  const root = new THREE.Group();
  for (const p of places) {
    const f = BUILD[p.k]; if (!f) continue;
    const g = f(), at = placeAt(p, N); g.position.copy(at); g.scale.setScalar(SCALE[p.k] || 1);
    if (p.k === 'condo' && p.b[0] < 0) g.rotation.y = Math.PI; // on the west side the lobby faces east
    root.add(g);
  }
  return bake(root);
}
/* this ride's one-way arrows and closed roads */
function rideDeco(m, N, deco) {
  const off = N - 1;
  for (const k in m.e) {
    const e = m.e[k]; if (e.s !== 'one' && e.s !== 'shut') continue;
    const ax = e.a % N, ay = Math.floor(e.a / N), bx = e.b % N, by = Math.floor(e.b / N), x = ax + bx - off, z = ay + by - off, horiz = ay === by;
    if (e.s === 'one') oneWay(deco, x, z, horiz ? (e.to === e.b ? 1 : 3) : (e.to === e.b ? 2 : 0));
    else barrier(deco, x, z, horiz);
  }
}
/* camera: the map stays north-up, seen from the south; fit the play grid (and the station's roof) in the canvas */
function frame(cam, aspect, N, extra) {
  const R = N - 1 + RW / 2 + 0.22, pts = [V3(-R, 0, -R), V3(R, 0, -R), V3(-R, 0, R + 0.15), V3(R, 0, R + 0.15), V3(-R, 1.05, -N), V3(R, 1.05, -N)].concat(extra || []);
  const el = THREE.MathUtils.degToRad(49), tgt = V3(0, 0, 0.3);
  cam.aspect = aspect; cam.updateProjectionMatrix();
  const at = (D) => { cam.position.set(tgt.x, tgt.y + D * Math.sin(el), tgt.z + D * Math.cos(el)); cam.lookAt(tgt); cam.updateMatrixWorld(); };
  const box = () => { let lo = 9, hi = -9, w = 0; pts.forEach((p) => { const v = p.clone().project(cam); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); w = Math.max(w, Math.abs(v.x)); }); return [lo, hi, w]; };
  let D = 20;
  for (let pass = 0; pass < 4; pass++) {
    let a = 3, b = 80;
    for (let it = 0; it < 30; it++) { D = (a + b) / 2; at(D); const [lo, hi, w] = box(); if (w <= 0.99 && lo >= -0.98 && hi <= 0.99) b = D; else a = D; }
    D = b; at(D); const c0 = box(), m0 = (c0[0] + c0[1]) / 2; tgt.z += 0.1; at(D); const c1 = box(), m1 = (c1[0] + c1[1]) / 2; tgt.z -= 0.1;
    if (Math.abs(m1 - m0) > 1e-6) tgt.z -= m0 / ((m1 - m0) / 0.1);
  }
  at(D);
  return { p: cam.position.clone(), t: tgt.clone() };
}
/* the arrival close-up: what to look at, how close (fraction of the normal distance) */
const ZOOM = { bts: [0.75, 0.5, 0.55], condo: [0.9, 0.6, 0.6], def: [0.18, 0.42, 0.62] }; // [height, distance, share of the way from the stop to the building]

class TaxiView {
  constructor(el) {
    this.el = el; this.canvas = document.createElement('canvas'); this.canvas.className = 'tx3dc'; el.appendChild(this.canvas);
    const w = Math.max(10, el.clientWidth), h = Math.max(10, el.clientHeight);
    this.r = makeRenderer(this.canvas, w, h, true); this.r.toneMappingExposure = 0.92;
    const s = this.scene = new THREE.Scene(); s.environment = studioEnv(this.r); s.environmentIntensity = 0.32;
    s.add(new THREE.HemisphereLight(0xdcefff, 0x8a7a58, 0.62));
    const sun = new THREE.DirectionalLight(0xffeccc, 2.7); sun.position.set(-5, 11, 6); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, near: 1, far: 40 }); s.add(sun);
    const fill = new THREE.DirectionalLight(0xcfe3ff, 0.4); fill.position.set(6, 6, -4); s.add(fill);
    const ground = mesh(new THREE.PlaneGeometry(80, 80), gloss(0x93c77a, 0.95, 0), s, false); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.004;
    this.cam = new THREE.PerspectiveCamera(30, w / h, 0.5, 120); this.size = [w, h]; this.N = 0; this.extra = [];
    this.car = taxiCar(); s.add(this.car);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, map: canvasTex(128, 128, (x) => {
      const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,236,120,.95)'); gr.addColorStop(0.55, 'rgba(255,214,60,.55)'); gr.addColorStop(1, 'rgba(255,200,40,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    }) }));
    halo.position.y = 0.012; halo.renderOrder = 2; this.car.add(halo);
    this.pin = pinMesh(); s.add(this.pin);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8412c, transparent: true, opacity: 0.85, depthWrite: false }));
    s.add(this.ring);
    this.badge = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, toneMapped: false })); this.badge.renderOrder = 10; this.badge.scale.setScalar(0.62); s.add(this.badge);
    this.badges = {}; this.anim = null; this.fx = null; this.zoom = null; this.stX = null; this.loop = this.loop.bind(this); this.on = false; this.last = 0;
  }
  nodeP(n) { const N = this.N; return V3((n % N) * 2 - (N - 1), ROAD_Y, Math.floor(n / N) * 2 - (N - 1)); }
  pose(n, h) { return this.nodeP(n).add(left(h).multiplyScalar(LANE)); }
  show(o) {
    if (this.canvas.parentNode !== this.el) this.el.appendChild(this.canvas);
    const m = o.m, places = o.places || [], links = Object.keys(m.e).sort();
    const cityKey = JSON.stringify([o.N, links, places.map((p) => [p.k, p.n, p.b])]);
    if (cityKey !== this.cityKey) {
      this.cityKey = cityKey; seed = hash(cityKey); this.N = o.N;
      [this.city, this.deco, this.lm].forEach((x) => { if (x) this.scene.remove(x); });
      if (this.city) this.city.geometry.dispose();
      if (this.lm) this.lm.traverse((x) => { if (x.isMesh) x.geometry.dispose(); });
      this.deco = new THREE.Group(); this.scene.add(this.deco);
      const c = buildCity(m, o.N, this.deco, places); this.stX = c.stX;
      this.city = new THREE.Mesh(c.geo, tileMat); this.city.castShadow = this.city.receiveShadow = true; this.scene.add(this.city);
      this.lm = buildPlaces(places, o.N); this.scene.add(this.lm);
      if (this.bts) this.scene.remove(this.bts.g);
      this.bts = bts(4 * o.N + 4); this.bts.g.position.z = -o.N; this.scene.add(this.bts.g);
      this.extra = this.stX === null ? [] : [V3(this.stX - 2, 1.76, -o.N), V3(this.stX + 2, 1.76, -o.N), V3(this.stX, 1.74, 0.67 - o.N)];
      this.home = frame(this.cam, this.size[0] / this.size[1], o.N, this.extra);
    }
    const rideKey = JSON.stringify(links.map((k) => k + (m.e[k].s || '') + (m.e[k].to === undefined ? '' : m.e[k].to)));
    if (rideKey !== this.rideKey) {
      this.rideKey = rideKey;
      if (this.ride) this.scene.remove(this.ride);
      this.ride = new THREE.Group(); rideDeco(m, o.N, this.ride); this.scene.add(this.ride);
    }
    this.dest = this.nodeP(m.dest); this.pin.position.copy(this.dest); this.ring.position.copy(this.dest).setY(0.066);
    this.place = o.place && o.place.b ? o.place : null;
    const ic = (o.place && o.place.ic) || '📍';
    if (!this.badges[ic]) this.badges[ic] = badgeTex(ic);
    this.badge.material.map = this.badges[ic]; this.badge.material.needsUpdate = true; this.badge.visible = true;
    this.zoom = null; this.cam.position.copy(this.home.p); this.cam.lookAt(this.home.t);
    this.anim = null; this.fx = null; this.place0(o.n, o.ang); this.start();
  }
  place0(n, ang) {
    this.cn = n; this.cang = ang; this.ch = ((Math.round(ang / 90) % 4) + 4) % 4;
    this.car.position.copy(this.pose(n, this.ch)); this.car.rotation.set(0, -ang * Math.PI / 180, 0);
  }
  finish() { if (this.anim) { this.anim.f(1); this.anim = null; } }
  drive(n, ang) {
    this.finish();
    const h = ((Math.round(ang / 90) % 4) + 4) % 4, h0 = this.ch, n0 = this.cn, yaw0 = -this.cang * Math.PI / 180, yaw1 = -ang * Math.PI / 180;
    if (n === n0 && h === h0) return;
    const P0 = this.pose(n0, h0), P2 = this.pose(n, h), turn = h !== h0, car = this.car;
    const C = P0.clone().addScaledVector(ahead(h0), 0.16), P1 = this.pose(n0, h).addScaledVector(ahead(h), 0.16), q = new THREE.Vector3();
    const ease = (u) => u * u * (3 - 2 * u);
    this.cn = n; this.ch = h; this.cang = ang;
    this.anim = {
      t0: performance.now(), dur: turn ? 560 : 400, f: (u) => {
        if (turn && u < 0.45) {
          const v = ease(u / 0.45), a = 1 - v;
          q.set(0, 0, 0).addScaledVector(P0, a * a).addScaledVector(C, 2 * a * v).addScaledVector(P1, v * v);
          car.position.copy(q); car.rotation.y = yaw0 + (yaw1 - yaw0) * v;
        } else {
          const v = turn ? (u - 0.45) / 0.55 : u, w = turn ? 1 - (1 - v) * (1 - v) : ease(v);
          car.position.copy(turn ? P1 : P0).lerp(P2, w); car.rotation.y = yaw1;
        }
        car.position.y = ROAD_Y + (u < 1 ? 0.006 * Math.sin(u * Math.PI * 6) : 0);
      },
    };
    this.start();
  }
  /* the taxi tries to go toward heading h and can't */
  bump(h) {
    this.finish();
    const P0 = this.pose(this.cn, this.ch), yaw0 = -this.cang * Math.PI / 180, d = (h - this.ch + 4) % 4, dy = [0, -0.45, -0.55, 0.45][d], car = this.car, dir = ahead(h);
    this.anim = {
      t0: performance.now(), dur: 520, f: (u) => {
        const k = Math.sin(Math.PI * u);
        car.position.copy(P0).addScaledVector(dir, 0.1 * k); car.position.y = ROAD_Y;
        car.rotation.y = yaw0 + dy * k + (u < 1 ? 0.07 * Math.sin(u * Math.PI * 7) * (1 - u) : 0);
      },
    };
    this.start();
  }
  hop(n = 1, hgt = 0.07) {
    this.finish();
    const car = this.car, y0 = ROAD_Y;
    this.anim = { t0: performance.now(), dur: 360 * n, f: (u) => { car.position.y = y0 + hgt * Math.abs(Math.sin(Math.PI * n * u)); } };
    this.start();
  }
  /* arrived: the taxi hops, the pin spins and the camera moves in on the place's building */
  done(ok) {
    if (!ok) { this.bump(this.ch); return; }
    this.hop(2, 0.09); this.fx = { t0: performance.now(), dur: 900 };
    if (this.place) {
      const z = ZOOM[this.place.k] || ZOOM.def, b = placeAt(this.place, this.N);
      this.zoom = { t0: performance.now() + 350, dur: 1300, at: this.dest.clone().lerp(b, z[2]).setY(z[0]), k: z[1] };
    }
    this.start();
  }
  resize() {
    const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight);
    if (w !== this.size[0] || h !== this.size[1]) {
      this.size = [w, h]; this.r.setSize(w, h, true);
      if (this.N) { this.home = frame(this.cam, w / h, this.N, this.extra); if (!this.zoom) { this.cam.position.copy(this.home.p); this.cam.lookAt(this.home.t); } }
    }
  }
  start() { if (!this.on) { this.on = true; requestAnimationFrame(this.loop); } }
  stop() { this.on = false; }
  loop(t) {
    if (!this.on) return;
    if (!this.el.isConnected || this.el.offsetParent === null || document.hidden) { this.on = false; return; }
    requestAnimationFrame(this.loop);
    if (t - this.last < 33) return; this.last = t;
    this.frameAt(performance.now());
  }
  frameAt(now) {
    this.resize();
    if (this.anim) { const u = Math.min(1, (now - this.anim.t0) / this.anim.dur); this.anim.f(u); if (u >= 1) this.anim = null; }
    let jump = 0, spin = 0;
    if (this.fx) { const u = Math.min(1, (now - this.fx.t0) / this.fx.dur); jump = 0.35 * Math.sin(Math.PI * u); spin = u * Math.PI * 2; if (u >= 1) this.fx = null; }
    if (this.zoom && this.home) {
      const z = this.zoom, u = Math.max(0, Math.min(1, (now - z.t0) / z.dur)), e = u * u * (3 - 2 * u), t = this.home.t.clone().lerp(z.at, e);
      this.cam.position.copy(t).add(this.home.p.clone().sub(this.home.t).multiplyScalar(1 - e * (1 - z.k))); this.cam.lookAt(t);
      this.badge.visible = u <= 0;
    }
    if (this.dest) {
      const y = this.dest.y + 0.12 + 0.05 * Math.sin(now / 380) + jump;
      this.pin.position.y = y; this.pin.rotation.y = spin; this.badge.position.set(this.dest.x, y + 0.82, this.dest.z);
      this.ring.scale.setScalar(1 + 0.2 * (0.5 + 0.5 * Math.sin(now / 300)));
    }
    if (this.bts) this.bts.train.position.x = this.stX === null ? (now / 1000 % 15) * 1.75 - 2 * this.N - 4 : trainX(now / 1000, this.stX, 2 * this.N + 6);
    this.r.render(this.scene, this.cam);
  }
}

const views = new Map();
const each = (f) => views.forEach(f);
/* draw the map o = {m, N, n, ang, place, places} in el; false when the 3D is not ready (keep the SVG then) */
TX3D.show = function (el, o) {
  if (!TX3D.ok || !TX3D.ready || !tileMat) return false;
  let v = views.get(el); if (!v) { v = new TaxiView(el); views.set(el, v); }
  v.show(o); return true;
};
TX3D.car = (n, ang) => each((v) => v.drive(n, ang));
TX3D.bump = (h) => each((v) => v.bump(h));
TX3D.hop = () => each((v) => v.hop());
TX3D.done = (ok) => each((v) => v.done(ok));
TX3D.stop = () => each((v) => v.stop());
/* for tests: render one frame now (the loop skips frames in hidden tabs) */
TX3D.render = () => each((v) => v.frameAt(performance.now()));
TX3D.view = () => views.values().next().value;
if (TX3D.ok) {
  const go = () => TX3D.load().then(() => window.dispatchEvent(new Event('tx3d-ready')), () => {});
  setTimeout(() => { if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 2000 }); else go(); }, 1200);
}
