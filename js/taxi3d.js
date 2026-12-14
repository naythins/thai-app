/* Taxi game in 3D: a Bangkok block built from Kenney's city tiles (CC0, vendor/kenney) and a pink taxi.
   jungle.html keeps the rules (TX_*, txDo...); this module only draws them. API: see CLAUDE.md, "3D". */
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
/* roads are RW wide, blocks BW wide: nodes stay 2 apart (RW + BW = 2) */
const RW = 0.8, BW = 1.2, LANE = 0.05, ROAD_Y = 0.05, CAR_S = 1.62;
const left = (h) => V3(DZ[h], 0, -DX[h]); // Thailand drives on the left
const ahead = (h) => V3(DX[h], 0, DZ[h]);
const K = {}, once = (k, f) => K[k] || (K[k] = f()); // shared geometries and materials, never disposed

/* ---------- Kenney tiles (1 x 1, y up), merged into one mesh per map ---------- */
const NAMES = ['road-straight', 'road-corner', 'road-split', 'road-intersection', 'pavement', 'pavement-fountain', 'grass',
  'building-small-a', 'building-small-b', 'building-small-c', 'building-small-d', 'building-garage'];
const GEO = {};
let tileMat = null, loading = null;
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
  }))).then(() => { TX3D.ready = true; }, (e) => { loading = null; throw e; });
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
/* the BTS Skytrain: a viaduct on the north side, with a train that passes now and then */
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

/* ---------- one map ---------- */
const edgeOf = (m, a, b) => m.e[a < b ? a + '-' + b : b + '-' + a];
function nb(N, n, h) { const x = n % N + DX[h], y = Math.floor(n / N) + DZ[h]; return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x; }
const LOW = [['building-small-a', 0.72], ['building-small-d', 0.7], ['building-garage', 0.95]];
const TALL = [['building-small-b', 1], ['building-small-c', 1], ['building-small-a', 1.15], ['building-small-d', 1.1]];
/* inside the map buildings stay low so they never hide the taxi; the rings around are taller */
function block(list, deco, x, z, kind, w = BW, d = BW) {
  const r = rnd();
  const roof = ROOFS[Math.floor(rnd() * ROOFS.length)];
  if (kind === 'tall') { const [n, s] = TALL[Math.floor(rnd() * TALL.length)]; put(list, n, x, z, 0, w, s, d, roof); return; }
  if (kind === 'park' || (kind === 'low' && r >= 0.72 && r < 0.92)) { put(list, 'grass', x, z, 0, w, 1, d); palms(deco, x, z, kind === 'park' ? 1 + Math.floor(rnd() * 2) : 2); return; }
  if (r >= 0.92) { put(list, 'pavement-fountain', x, z, Math.floor(rnd() * 4), w, 1, d); return; }
  const [n, s] = LOW[Math.floor(rnd() * LOW.length)]; put(list, n, x, z, 0, w, s, d, roof);
}
/* tiles: nodes sit on even tiles, roads between them on odd/even tiles, blocks on odd/odd tiles, plus two rings around */
/* centre and width of tile row/column i: even = road (RW), odd = block (BW), then two rings of blocks */
function cw(i, T, off) {
  if (i >= 0 && i < T) return [i - off, i % 2 ? BW : RW];
  const o = i < 0 ? -1 : 1, k = i < 0 ? -1 - i : i - T; // 0 or 1 ring away
  return [o * (off + 1 + k * BW), BW];
}
function buildCity(m, N, deco) {
  const list = [], T = 2 * N - 1, off = N - 1;
  for (let j = -2; j <= T + 1; j++) for (let i = -2; i <= T + 1; i++) {
    const [x, w] = cw(i, T, off), [z, d] = cw(j, T, off);
    if (i < 0 || j < 0 || i >= T || j >= T) {
      if (j === -1) { put(list, 'pavement', x, z, 0, w, 1, d); if (rnd() < 0.3) palm(deco, x + rr(-0.3, 0.3), z + 0.38, rr(0.7, 0.85), rr(0, 6.28)); }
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
    } else if (i % 2 && j % 2) block(list, deco, x, z, 'low');
    else {
      const horiz = i % 2 === 1, a = horiz ? (j / 2) * N + (i - 1) / 2 : ((j - 1) / 2) * N + i / 2, b = horiz ? a + 1 : a + N, e = edgeOf(m, a, b);
      if (!e) { block(list, deco, x, z, 'low', w, d); continue; }
      put(list, 'road-straight', x, z, horiz ? 1 : 0, RW, 1, BW);
      if (e.s === 'one') oneWay(deco, x, z, horiz ? (e.to === b ? 1 : 3) : (e.to === b ? 2 : 0));
      if (e.s === 'shut') barrier(deco, x, z, horiz);
    }
  }
  return merged(list);
}
/* camera: the map stays north-up, seen from the south; fit the play grid in the canvas */
function frame(cam, aspect, N) {
  const R = N - 1 + RW / 2 + 0.22, pts = [V3(-R, 0, -R), V3(R, 0, -R), V3(-R, 0, R + 0.15), V3(R, 0, R + 0.15), V3(-R, 1.05, -N), V3(R, 1.05, -N)];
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
}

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
    this.cam = new THREE.PerspectiveCamera(30, w / h, 0.5, 120); this.size = [w, h]; this.N = 0;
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
    this.badges = {}; this.anim = null; this.fx = null; this.loop = this.loop.bind(this); this.on = false; this.last = 0;
  }
  nodeP(n) { const N = this.N; return V3((n % N) * 2 - (N - 1), ROAD_Y, Math.floor(n / N) * 2 - (N - 1)); }
  pose(n, h) { return this.nodeP(n).add(left(h).multiplyScalar(LANE)); }
  show(o) {
    if (this.canvas.parentNode !== this.el) this.el.appendChild(this.canvas);
    const m = o.m, key = JSON.stringify([o.N, m.start, m.dest, m.h, Object.keys(m.e).sort().map((k) => k + (m.e[k].s || '') + (m.e[k].to === undefined ? '' : m.e[k].to))]);
    if (key !== this.key) {
      this.key = key; seed = hash(key);
      if (this.city) { this.scene.remove(this.city); this.city.geometry.dispose(); }
      if (this.deco) this.scene.remove(this.deco);
      if (this.N !== o.N) {
        this.N = o.N; frame(this.cam, this.size[0] / this.size[1], o.N);
        if (this.bts) this.scene.remove(this.bts.g);
        this.bts = bts(4 * o.N + 4); this.bts.g.position.z = -o.N; this.scene.add(this.bts.g);
      }
      this.deco = new THREE.Group(); this.scene.add(this.deco);
      this.city = new THREE.Mesh(buildCity(m, o.N, this.deco), tileMat); this.city.castShadow = this.city.receiveShadow = true; this.scene.add(this.city);
      this.dest = this.nodeP(m.dest); this.pin.position.copy(this.dest); this.ring.position.copy(this.dest).setY(0.066);
    }
    const ic = (o.place && o.place.ic) || '📍';
    if (!this.badges[ic]) this.badges[ic] = badgeTex(ic);
    this.badge.material.map = this.badges[ic]; this.badge.material.needsUpdate = true;
    this.anim = null; this.fx = null; this.place(o.n, o.ang); this.start();
  }
  place(n, ang) {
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
  done(ok) {
    if (ok) { this.hop(2, 0.09); this.fx = { t0: performance.now(), dur: 900 }; } else this.bump(this.ch);
  }
  resize() {
    const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight);
    if (w !== this.size[0] || h !== this.size[1]) { this.size = [w, h]; this.r.setSize(w, h, true); if (this.N) frame(this.cam, w / h, this.N); }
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
    if (this.dest) {
      const y = this.dest.y + 0.12 + 0.05 * Math.sin(now / 380) + jump;
      this.pin.position.y = y; this.pin.rotation.y = spin; this.badge.position.set(this.dest.x, y + 0.82, this.dest.z);
      this.ring.scale.setScalar(1 + 0.2 * (0.5 + 0.5 * Math.sin(now / 300)));
    }
    if (this.bts) { const tt = (now / 1000) % 15; this.bts.train.position.x = -2 * this.N - 4 + tt * 1.75; }
    this.r.render(this.scene, this.cam);
  }
}

const views = new Map();
const each = (f) => views.forEach(f);
/* draw the map o = {m, N, n, ang, place} in el; false when the 3D is not ready (keep the SVG then) */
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
