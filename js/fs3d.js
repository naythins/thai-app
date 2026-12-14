/* Speak Thai — 3D for the street games: dishes rendered to images on demand, customers drawn live.
   Uses three.js r187 (vendor/three, MIT). Exposes window.FS3D; the game keeps its SVG drawings when FS3D is missing or ok is false. */
import * as THREE from '../vendor/three/three.module.js';

const FS3D = { ok: false };
window.FS3D = FS3D;

/* ---------- small helpers ---------- */
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647, (seed - 1) / 2147483646);
const rr = (a, b) => a + (b - a) * rnd();
const pick = (a) => a[Math.floor(rnd() * a.length)];
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 2147483640 + 1; }
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/* glossy toy-like materials */
function gloss(color, rough = 0.42, coat = 0.35, extra = {}) {
  return new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: rough, metalness: 0, clearcoat: coat, clearcoatRoughness: 0.3 }, extra));
}
function mesh(geo, material, parent, cast = true) { const m = new THREE.Mesh(geo, material); m.castShadow = cast; m.receiveShadow = true; if (parent) parent.add(m); return m; }
function dispose(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}
/* a tube whose radius changes along a curve, coloured per vertex */
function taper(curve, rad, n, m, colFn) {
  const fr = curve.computeFrenetFrames(n, false), pos = [], col = [], idx = [], c = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const t = i / n, P = curve.getPointAt(t), N = fr.normals[i], B = fr.binormals[i], r = rad(t);
    colFn(t, c);
    for (let j = 0; j <= m; j++) {
      const v = j / m * Math.PI * 2, cx = Math.cos(v), sy = Math.sin(v);
      pos.push(P.x + r * (cx * N.x + sy * B.x), P.y + r * (cx * N.y + sy * B.y), P.z + r * (cx * N.z + sy * B.z));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
/* a lumpy little blob (chicken, egg bits, peanuts) */
function lump(r, detail = 1, sx = 1, sy = 0.7, sz = 1, j = 0.22) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) { const f = 1 + rr(-j, j); p.setXYZ(k, p.getX(k) * sx * f, p.getY(k) * sy * f, p.getZ(k) * sz * f); }
  g.computeVertexNormals(); return g;
}
/* soft studio light baked into an environment map: this is what makes things shine */
function studioEnv(renderer) {
  const s = new THREE.Scene(), plane = (w, h, c, p, r) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(p[0], p[1], p[2]); m.rotation.set(r[0], r[1], r[2]); s.add(m); };
  s.add(new THREE.Mesh(new THREE.BoxGeometry(30, 18, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.26, 0.22), side: THREE.BackSide })));
  plane(14, 10, new THREE.Color(5.5, 5.2, 4.8), [0, 8.9, 0], [Math.PI / 2, 0, 0]);
  plane(8, 8, new THREE.Color(3.2, 2.5, 1.9), [-14.9, 4, 0], [0, Math.PI / 2, 0]);
  plane(8, 6, new THREE.Color(1.5, 1.9, 2.6), [14.9, 3, 4], [0, -Math.PI / 2, 0]);
  plane(10, 4, new THREE.Color(2.4, 2.4, 2.4), [0, 4, -14.9], [0, 0, 0]);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(s, 0.04).texture; pm.dispose();
  s.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return env;
}
function makeRenderer(canvas, w, h, shadows) {
  const opts = { antialias: true, alpha: true, preserveDrawingBuffer: !canvas, powerPreference: 'low-power' }; if (canvas) opts.canvas = canvas;
  const r = new THREE.WebGLRenderer(opts);
  r.setPixelRatio(canvas ? Math.min(2, window.devicePixelRatio || 1) : 1);
  r.setSize(w, h, !!canvas);
  r.setClearColor(0x000000, 0);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  r.outputColorSpace = THREE.SRGBColorSpace;
  if (shadows) { r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; }
  return r;
}
function lights(scene, shadow) {
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x5a3c22, 0.55));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.0); key.position.set(-14, 28, 16);
  if (shadow) { key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0005; Object.assign(key.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 }); }
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(4, 14, -22); scene.add(rim);
}

/* ---------- vessels ---------- */
function plate(g) {
  const prof = [[0, 0.05], [8.6, 0.05], [10.2, 0.35], [12.2, 1.5], [12.9, 1.95], [13.1, 2.0], [12.6, 1.85], [11.6, 1.15], [9.2, 0.62], [0, 0.6]].map((p) => new THREE.Vector2(p[0], p[1]));
  mesh(new THREE.LatheGeometry(prof, 72), gloss(0xffffff, 0.25, 0.6), g);
  const rim = mesh(new THREE.TorusGeometry(12.62, 0.13, 6, 120), gloss(0x2f6fb5, 0.3), g, false); rim.rotation.x = -Math.PI / 2; rim.position.y = 1.86;
}
function bananaLeaf(g) {
  const s = new THREE.Shape(); s.moveTo(-10, 0); s.bezierCurveTo(-6, 5.2, 6, 5.2, 10, 0); s.bezierCurveTo(6, -5.2, -6, -5.2, -10, 0);
  const geo = new THREE.ShapeGeometry(s, 24); geo.rotateX(-Math.PI / 2);
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = '#3f9a3a'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#2b7a2a'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 64); x.lineTo(256, 64); x.stroke();
  x.lineWidth = 1.5; for (let i = 0; i < 16; i++) { const u = 8 + i * 15; x.beginPath(); x.moveTo(u, 64); x.lineTo(u + 22, 4); x.moveTo(u, 64); x.lineTo(u + 22, 124); x.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const uv = geo.attributes.uv, p = geo.attributes.position; for (let k = 0; k < uv.count; k++) uv.setXY(k, (p.getX(k) + 10) / 20, (p.getZ(k) + 5.2) / 10.4);
  const m = mesh(geo, gloss(0xffffff, 0.35, 0.5, { map: t, side: THREE.DoubleSide }), g, false); m.position.y = 0.66; m.rotation.y = 0.25;
}
function roosterTex() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 192; const x = cv.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 192);
  x.fillStyle = '#d32f2f'; x.fillRect(0, 8, 1024, 7);
  for (let k = 0; k < 2; k++) {
    const o = k * 512;
    x.save(); x.translate(o + 160, 92); x.scale(1.15, 1.15);
    x.fillStyle = '#1f1f1f'; x.beginPath(); x.ellipse(0, 0, 46, 30, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#d84315'; x.beginPath(); x.ellipse(36, -32, 17, 16, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#e53935'; x.beginPath(); x.moveTo(28, -50); x.lineTo(34, -62); x.lineTo(40, -52); x.lineTo(46, -62); x.lineTo(50, -48); x.fill();
    x.fillStyle = '#f9a825'; x.beginPath(); x.moveTo(52, -34); x.lineTo(64, -30); x.lineTo(52, -26); x.fill();
    x.strokeStyle = '#1b5e20'; x.lineWidth = 9; x.lineCap = 'round';
    for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(-40, -6); x.quadraticCurveTo(-80 - i * 6, -60 + i * 10, -104 + i * 4, -18 + i * 16); x.stroke(); }
    x.fillStyle = '#f9a825'; x.fillRect(-12, 26, 5, 22); x.fillRect(8, 26, 5, 22);
    x.restore();
    x.fillStyle = '#43a047'; for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(o + 330 + i * 26, 96 - (i % 2) * 22, 34, 11, -0.6 + i * 0.3, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#ec407a'; x.beginPath(); x.arc(o + 410, 62, 20, 0, Math.PI * 2); x.fill(); x.fillStyle = '#f8bbd0'; x.beginPath(); x.arc(o + 410, 62, 9, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
function bowl(g) {
  const out = [[3.4, 0], [3.7, 0.7], [4.4, 1.2], [6.6, 2.4], [8.1, 4.2], [8.9, 6.2], [9.1, 6.6]].map((p) => new THREE.Vector2(p[0], p[1]));
  const inn = [[9.1, 6.6], [8.7, 6.5], [8.0, 4.6], [6.4, 2.9], [3.8, 1.8], [0, 1.6]].map((p) => new THREE.Vector2(p[0], p[1]));
  const o = mesh(new THREE.LatheGeometry(out, 64), gloss(0xffffff, 0.22, 0.6, { map: roosterTex() }), g);
  mesh(new THREE.LatheGeometry(inn, 64), gloss(0xffffff, 0.2, 0.6, { side: THREE.DoubleSide }), g);
  const rim = mesh(new THREE.TorusGeometry(9.0, 0.16, 6, 100), gloss(0xd32f2f, 0.3), g, false); rim.rotation.x = -Math.PI / 2; rim.position.y = 6.55;
}
function foamBox(g) {
  const w = 21, d = 15, h = 3.4, t = 0.45, white = gloss(0xfbfbf6, 0.62, 0.1);
  mesh(new THREE.BoxGeometry(w, t, d), white, g).position.set(0, t / 2, 0);
  [[0, d / 2, w, t], [0, -d / 2, w, t]].forEach((q) => mesh(new THREE.BoxGeometry(q[2], h, t), white, g).position.set(0, h / 2, q[1]));
  [[w / 2], [-w / 2]].forEach((q) => mesh(new THREE.BoxGeometry(t, h, d), white, g).position.set(q[0], h / 2, 0));
  const lid = new THREE.Group(); lid.position.set(0, h, -d / 2); g.add(lid);
  mesh(new THREE.BoxGeometry(w, t, d), white, lid).position.set(0, t / 2, d / 2);
  mesh(new THREE.BoxGeometry(w, h * 0.6, t), white, lid).position.set(0, h * 0.3, d);
  [[w / 2], [-w / 2]].forEach((q) => mesh(new THREE.BoxGeometry(t, h * 0.6, d), white, lid).position.set(q[0], h * 0.3, d / 2));
  lid.rotation.x = -1.92;
}
function soupBag(g, o) {
  const prof = [[0, 0.3], [5.5, 0.6], [8.4, 3.2], [8.6, 6.5], [6.8, 10.5], [3, 13.4], [1.1, 15.2], [0.9, 16.5]].map((p) => new THREE.Vector2(p[0], p[1]));
  const broth = [[0, 0.5], [5.2, 0.8], [8.0, 3.2], [8.1, 6.2], [7.2, 8.6], [0, 8.6]].map((p) => new THREE.Vector2(p[0], p[1]));
  mesh(new THREE.LatheGeometry(broth, 48), gloss(0xc8862f, 0.15, 0.8, { transparent: true, opacity: 0.82 }), g, false);
  const inner = new THREE.Group(); inner.position.y = 4.2; inner.scale.setScalar(0.62); g.add(inner);
  noodleBunch(inner, o.noodle || 'senlek', 5.5, 0.4, 26);
  soupMeat(inner, o, 5.8);
  mesh(new THREE.LatheGeometry(prof, 48), gloss(0xffffff, 0.08, 1, { transparent: true, opacity: 0.28, depthWrite: false }), g, false);
  const knot = mesh(new THREE.TorusGeometry(0.9, 0.32, 8, 20), gloss(0xe53935, 0.4), g); knot.position.y = 16.4; knot.rotation.x = Math.PI / 2;
  const tip = mesh(new THREE.ConeGeometry(1.6, 3.2, 16), gloss(0xffffff, 0.1, 1, { transparent: true, opacity: 0.4, depthWrite: false }), g, false); tip.position.y = 18.4; tip.rotation.z = 0.2;
}

/* ---------- food ---------- */
const domeY = (x, z, R, H, y0) => y0 + H * Math.max(0, 1 - (x * x + z * z) / (R * R));
function noodleMound(g, { n = 95, R = 8, H = 4.2, y0 = 0.6, hue = 0.068, sat = 0.72, lit = 0.43, w = 0.24, flat = 0.8, wig = 0 }) {
  for (let i = 0; i < n; i++) {
    let a = rr(0, Math.PI * 2), r = rr(0.4, R * 0.95); const pts = [];
    for (let k = 0; k < 9; k++) {
      a += rr(-0.8, 0.8); r = Math.min(R * 1.02, Math.max(0.3, r + rr(-1.5, 1.5)));
      const x = Math.cos(a) * r, z = Math.sin(a) * r; pts.push(V3(x + (wig ? Math.sin(k * 2.1) * wig : 0), domeY(x, z, R, H, y0) - rr(0, 0.7), z));
    }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, w, 5, false);
    const c = new THREE.Color().setHSL(hue + rr(-0.012, 0.01), sat + rr(-0.06, 0.06), lit + rr(-0.06, 0.05));
    mesh(geo, gloss(c, 0.32, 0.4), g).scale.set(1, flat, 1);
  }
}
function riceDome(g, { n = 620, R = 6.2, H = 4.6, cx = 0, cz = 0, y0 = 0.6, base = 0xffffff, jit = 0.04, rough = 0.38, sticky = false }) {
  const inner = mesh(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), gloss(base, 0.6, 0.1), g);
  inner.scale.set(R * 0.93, H * 0.93, R * 0.93); inner.position.set(cx, y0, cz);
  const geo = new THREE.SphereGeometry(sticky ? 0.34 : 0.3, 7, 5); geo.scale(1, 0.45, 0.45);
  const im = new THREE.InstancedMesh(geo, gloss(0xffffff, rough, 0.35), n), d = new THREE.Object3D(), c = new THREE.Color(), b = new THREE.Color(base);
  im.castShadow = true; im.receiveShadow = true;
  for (let i = 0; i < n; i++) {
    const r = R * Math.sqrt(rnd()), a = rnd() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, y = y0 + H * Math.pow(Math.max(0, 1 - (r * r) / (R * R)), 0.55);
    d.position.set(cx + x, y, cz + z); d.rotation.set(rr(-0.5, 0.5), rr(0, Math.PI), rr(-0.5, 0.5)); d.scale.setScalar(rr(0.85, 1.15)); d.updateMatrix();
    im.setMatrixAt(i, d.matrix); c.copy(b).offsetHSL(rr(-jit, jit) * 0.2, 0, rr(-jit, jit)); im.setColorAt(i, c);
  }
  g.add(im);
}
function shrimp(g, x, y, z, rot, s = 1) {
  const pts = []; for (let k = 0; k <= 12; k++) { const a = Math.PI * 1.25 * k / 12; pts.push(V3(Math.cos(a) * 1.7, Math.sin(k / 12 * Math.PI) * 0.35, Math.sin(a) * 1.7)); }
  const geo = taper(new THREE.CatmullRomCurve3(pts), (t) => (0.78 - 0.5 * t) * (1 + 0.07 * Math.cos(t * Math.PI * 12)), 56, 12, (t, c) => c.set(Math.cos(t * Math.PI * 12) > 0.75 ? 0xffd9c2 : (t > 0.9 ? 0xe0532e : 0xf26a3c)));
  const grp = new THREE.Group(); mesh(geo, gloss(0xffffff, 0.3, 0.5, { vertexColors: true }), grp);
  const end = pts[12]; [-0.5, 0.5].forEach((d) => { const f = mesh(new THREE.ConeGeometry(0.34, 1.1, 8), gloss(0xe0532e, 0.4), grp); f.scale.set(1, 1, 0.35); const aa = Math.PI * 1.25 + d; f.position.set(end.x + Math.cos(aa) * 0.5, end.y, end.z + Math.sin(aa) * 0.5); f.rotation.set(Math.PI / 2, 0, -aa - Math.PI / 2); });
  grp.position.set(x, y, z); grp.rotation.set(-0.15, rot, 0.08); grp.scale.setScalar(s); g.add(grp);
}
function chilli(g, x, y, z, rot) {
  const pts = [V3(0, 0, 0), V3(0.9, 0.15, 0.2), V3(1.9, 0.12, 0.1), V3(2.6, -0.05, -0.25)];
  const geo = taper(new THREE.CatmullRomCurve3(pts), (t) => 0.3 * (1 - t * 0.75) + 0.04, 20, 8, (t, c) => c.set(0xd32f2f));
  const grp = new THREE.Group(); mesh(geo, gloss(0xffffff, 0.22, 0.8, { vertexColors: true }), grp);
  const st = mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.7, 6), gloss(0x2e7d32, 0.4), grp); st.rotation.z = Math.PI / 2; st.position.x = -0.35;
  grp.position.set(x, y, z); grp.rotation.set(rr(-0.2, 0.2), rot, rr(-0.2, 0.2)); g.add(grp);
}
function friedEgg(g, x, y, z, s = 1) {
  const sh = new THREE.Shape(); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = 3.3 * (1 + 0.12 * Math.sin(a * 5 + 1) + 0.06 * Math.sin(a * 9)); if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const grp = new THREE.Group();
  const crisp = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.15, bevelSegments: 2, curveSegments: 6 }), gloss(0xc7843e, 0.55, 0.2), grp); crisp.rotation.x = -Math.PI / 2; crisp.scale.setScalar(1.04);
  const white = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.2, bevelSegments: 3, curveSegments: 6 }), gloss(0xfffdf5, 0.25, 0.6), grp); white.rotation.x = -Math.PI / 2; white.position.y = 0.12; white.scale.setScalar(0.92);
  const yolk = mesh(new THREE.SphereGeometry(1.25, 24, 14), gloss(0xffa000, 0.12, 1), grp); yolk.scale.set(1, 0.6, 1); yolk.position.set(0.3, 0.55, -0.2);
  grp.position.set(x, y, z); grp.rotation.set(rr(-0.15, 0.15), rr(0, 6), rr(-0.15, 0.15)); grp.scale.setScalar(s); g.add(grp);
}
function limeWedge(g, x, y, z, ry) {
  const l = mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.1, 32, 1, false, 0, Math.PI), gloss(0xd8ea86, 0.3, 0.5), g); l.position.set(x, y, z); l.rotation.set(-0.35, ry, Math.PI / 2);
  const rd = mesh(new THREE.CylinderGeometry(2.18, 2.18, 1.16, 32, 1, true, 0, Math.PI), gloss(0x3d9a35, 0.35, 0.5, { side: THREE.DoubleSide }), g); rd.position.copy(l.position); rd.rotation.copy(l.rotation);
}
function sprouts(g, x, z, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = rr(-0.6, 0.6), bx = x + rr(-0.9, 0.9), bz = z + rr(-1.6, 1.6), pts = [];
    for (let k = 0; k < 5; k++) pts.push(V3(bx + Math.cos(a) * k * 0.8, 1.0 + rr(0, 0.6), bz + Math.sin(a) * k * 0.8 + rr(-0.3, 0.3)));
    mesh(taper(new THREE.CatmullRomCurve3(pts), (t) => 0.17 - 0.05 * t, 18, 6, (t, c) => c.set(0xf6f1df)), gloss(0xffffff, 0.35, 0.4, { vertexColors: true }), g);
    const h = mesh(new THREE.SphereGeometry(0.26, 10, 8), gloss(0xd9cf6a, 0.45), g); h.position.copy(pts[0]); h.scale.set(1, 0.8, 1.3);
  }
}
function scatter(g, n, R, f) { for (let i = 0; i < n; i++) { const r = R * Math.sqrt(rnd()), a = rnd() * Math.PI * 2; f(Math.cos(a) * r, Math.sin(a) * r, i); } }
function leaf(len, wid, col, rough = 0.3) {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(wid, len * 0.45, 0, len); s.quadraticCurveTo(-wid, len * 0.45, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 8), p = geo.attributes.position;
  for (let k = 0; k < p.count; k++) p.setZ(k, -0.12 * (p.getX(k) / wid) ** 2 * len);
  geo.computeVertexNormals(); return new THREE.Mesh(geo, gloss(col, rough, 0.6, { side: THREE.DoubleSide }));
}
function meatPiece(g, kind, x, y, z) {
  let m;
  if (kind === 'gai') { m = mesh(lump(0.85, 1, 1.15, 0.7, 0.9), gloss(new THREE.Color().setHSL(0.09, 0.55, rr(0.68, 0.76)), 0.45, 0.35), g); }
  else if (kind === 'muu') { m = mesh(lump(1.0, 1, 1.3, 0.32, 0.85, 0.12), gloss(new THREE.Color().setHSL(0.05, 0.45, rr(0.62, 0.7)), 0.42, 0.35), g); }
  else if (kind === 'nuea') { m = mesh(lump(1.05, 1, 1.35, 0.25, 0.8, 0.12), gloss(new THREE.Color().setHSL(0.04, 0.45, rr(0.27, 0.34)), 0.38, 0.45), g); }
  else if (kind === 'mince') { m = mesh(lump(rr(0.32, 0.5), 0, 1, 0.75, 1, 0.3), gloss(new THREE.Color().setHSL(0.06, 0.4, rr(0.32, 0.42)), 0.45, 0.4), g); }
  else if (kind === 'redpork') {
    m = new THREE.Group(); g.add(m);
    mesh(new THREE.BoxGeometry(2.4, 0.24, 1.3), gloss(0xf1c3ae, 0.4, 0.4), m);
    mesh(new THREE.BoxGeometry(2.44, 0.26, 0.22), gloss(0xc62828, 0.3, 0.6), m).position.z = 0.6;
  }
  m.position.set(x, y, z); m.rotation.set(rr(-0.3, 0.3), rr(0, 6.3), rr(-0.3, 0.3)); return m;
}
function noodleBunch(g, kind, R, y0, n) {
  if (kind === 'senyai') noodleMound(g, { n: Math.round(n * 0.7), R, H: 1.6, y0, hue: 0.1, sat: 0.25, lit: 0.88, w: 0.55, flat: 0.28 });
  else if (kind === 'bamee') noodleMound(g, { n, R, H: 1.8, y0, hue: 0.13, sat: 0.85, lit: 0.6, w: 0.15, flat: 1, wig: 0.35 });
  else noodleMound(g, { n, R, H: 1.6, y0, hue: 0.1, sat: 0.25, lit: 0.9, w: 0.16, flat: 0.8 });
}
function soupMeat(g, o, R) {
  const k = o.prot === 'gai' ? 'gai' : o.prot === 'nuea' ? 'nuea' : 'redpork';
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4, r = R * 0.5; meatPiece(g, k, Math.cos(a) * r, 2.0, Math.sin(a) * r); }
}
/* each dish, on a plate or in a bowl, matching the order */
function food(g, o, away) {
  const no = (x) => o.no.indexOf(x) >= 0, ch = window.fsChilis ? window.fsChilis(o) : 0, d = o.dish;
  const top = (x, z, R, H, y0) => domeY(x, z, R, H, y0);
  if (d === 'padthai') {
    const R = 8.8, H = 4.6, y0 = 0.6;
    noodleMound(g, { R, H, y0, n: 110 });
    if (o.prot === 'gung') [[-2.2, -1.6, 0.6], [2.4, -0.8, 2.4], [0.4, 2.4, 4.1], [-3.2, 2.1, 5.4]].forEach((q) => shrimp(g, q[0], top(q[0], q[1], R, H, y0) + 0.35, q[1], q[2], 0.95));
    else scatter(g, 9, 5, (x, z) => meatPiece(g, o.prot === 'gai' ? 'gai' : 'muu', x, top(x, z, R, H, y0) + 0.3, z));
    if (!no('tofu')) scatter(g, 7, 5.5, (x, z) => { const b = mesh(new THREE.BoxGeometry(1.1, 1.0, 1.1), gloss(0xd9952e, 0.55, 0.25), g); b.position.set(x, top(x, z, R, H, y0) + 0.25, z); b.rotation.set(rr(0, 1), rr(0, 3), rr(0, 1)); });
    if (!no('egg')) scatter(g, 9, 5.2, (x, z, i) => { const e = mesh(lump(rr(0.42, 0.6)), gloss(i % 3 ? 0xf7d046 : 0xfff3d0, 0.5, 0.3), g); e.position.set(x, top(x, z, R, H, y0) + 0.2, z); });
    scatter(g, 14, 5.2, (x, z) => { const c = mesh(new THREE.CylinderGeometry(0.09, 0.09, rr(2.2, 3.2), 6), gloss(0x3f9a35, 0.4), g); c.position.set(x, top(x, z, R, H, y0) + 0.25, z); c.rotation.set(Math.PI / 2 + rr(-0.3, 0.3), 0, rr(0, Math.PI)); });
    if (!no('peanut')) scatter(g, 45, 4, (x, z) => { const p = mesh(lump(rr(0.12, 0.22), 0), gloss(0xc98a4b, 0.7, 0.1), g, false); p.position.set(x, top(x, z, R, H, y0) + 0.12, z); });
    if (!no('sprouts') && !away) sprouts(g, 9.4, -2.6);
    if (!away) limeWedge(g, 8.6, 2.0, 3.6, 0.9);
  } else if (d === 'kaopad') {
    const R = 6.6, H = 4.4, y0 = 0.6;
    riceDome(g, { R, H, y0, base: 0xe9b65a, jit: 0.35, rough: 0.35 });
    const k = o.prot === 'gung' ? 'gung' : o.prot === 'nuea' ? 'nuea' : o.prot === 'gai' ? 'gai' : 'muu';
    if (k === 'gung') [[-1.8, -1.2, 0.8], [1.9, -0.3, 2.6], [0, 2, 4.4]].forEach((q) => shrimp(g, q[0], top(q[0], q[1], R, H, y0) + 0.2, q[1], q[2], 0.8));
    else scatter(g, 8, 4.4, (x, z) => meatPiece(g, k, x, top(x, z, R, H, y0) + 0.2, z));
    if (!no('egg')) scatter(g, 10, 4.6, (x, z, i) => { const e = mesh(lump(rr(0.4, 0.55)), gloss(i % 3 ? 0xf7d046 : 0xfff3d0, 0.5, 0.3), g); e.position.set(x, top(x, z, R, H, y0) + 0.15, z); });
    if (!no('springonion')) scatter(g, 16, 4.8, (x, z) => { const t = mesh(new THREE.TorusGeometry(0.24, 0.07, 5, 10), gloss(0x5cae3a, 0.35), g); t.position.set(x, top(x, z, R, H, y0) + 0.12, z); t.rotation.set(rr(-1.4, -1.7), 0, rr(0, 3)); });
    if (!no('garlic')) scatter(g, 14, 4.5, (x, z) => { const b = mesh(new THREE.BoxGeometry(0.28, 0.18, 0.28), gloss(0xf2dba0, 0.5), g, false); b.position.set(x, top(x, z, R, H, y0) + 0.1, z); b.rotation.y = rr(0, 3); });
    if (o.fe) friedEgg(g, 0.4, top(0.4, -0.3, R, H, y0) - 0.35, -0.3, 0.95);
    if (!away) { [[8.8, 1.6], [9.2, -1.2], [8.2, 4.2]].forEach((q) => { const c = mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.28, 24), [gloss(0x3d8b35, 0.3), gloss(0xe8f5c8, 0.3), gloss(0xe8f5c8, 0.3)], g); c.position.set(q[0], 1.0, q[1]); c.rotation.set(rr(-0.5, -0.2), 0, rr(-0.3, 0.3)); }); limeWedge(g, 8.0, 2.0, -4.6, 2.4); }
  } else if (d === 'krapao') {
    const R = 5.6, H = 4.6, cx = -3.4, y0 = 0.6;
    riceDome(g, { R, H, cx, y0, base: 0xfdfaf2, jit: 0.12 });
    const k = o.prot === 'gung' ? 'gung' : o.prot === 'nuea' ? 'nuea' : 'mince', sx = 3.6, sR = 5.4;
    const sauce = mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), gloss(0x5a2c12, 0.18, 1), g); sauce.scale.set(sR, 1.2, sR * 0.9); sauce.position.set(sx, 0.6, 0.4);
    if (k === 'gung') [[sx - 1.6, -0.6, 0.4], [sx + 1.4, 0.8, 2.2], [sx, 2.2, 4.2]].forEach((q) => shrimp(g, q[0], 1.7, q[1], q[2], 0.8));
    else if (k === 'nuea') scatter(g, 9, 3.8, (x, z) => meatPiece(g, 'nuea', sx + x, 1.6 + rr(0, 0.4), 0.4 + z));
    else scatter(g, 55, 4.2, (x, z) => meatPiece(g, 'mince', sx + x, 1.4 + rr(0, 0.5), 0.4 + z));
    scatter(g, 15, 4.2, (x, z) => { const l = leaf(2.5, 1.1, 0x1f7a2a); l.position.set(sx + x, 1.75 + rr(0, 0.25), 0.4 + z); l.rotation.set(-Math.PI / 2 + rr(-0.18, 0.18), rr(0, 6.3), rr(-0.15, 0.15)); l.castShadow = true; g.add(l); });
    if (!no('garlic')) scatter(g, 12, 3.6, (x, z) => { const b = mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), gloss(0xe8c98a, 0.5), g, false); b.position.set(sx + x, 1.9 + rr(0, 0.3), 0.4 + z); });
    for (let i = 0; i < ch; i++) chilli(g, sx + rr(-2.6, 2.6), 2.1 + rr(0, 0.3), 0.4 + rr(-2.6, 2.6), rr(0, 6.3));
    if (o.fe) friedEgg(g, cx + 0.3, domeY(0.3, 0, R, H, y0) - 0.2, 0, 1.0);
  } else if (d === 'noodle') {
    const broth = mesh(new THREE.CircleGeometry(8.1, 48), gloss(0xa8601e, 0.1, 1, { transparent: true, opacity: 0.86 }), g, false); broth.rotation.x = -Math.PI / 2; broth.position.y = 4.9;
    scatter(g, 12, 6.5, (x, z) => { const dd = mesh(new THREE.CircleGeometry(rr(0.18, 0.45), 12), gloss(0xffcf70, 0.1, 1, { transparent: true, opacity: 0.8 }), g, false); dd.rotation.x = -Math.PI / 2; dd.position.set(x, 4.93, z); });
    const nb = new THREE.Group(); nb.position.y = 3.4; g.add(nb); noodleBunch(nb, o.noodle || 'senlek', 6.4, 1.2, 40);
    const mt = new THREE.Group(); mt.position.y = 3.3; g.add(mt); soupMeat(mt, o, 9);
    if (!no('luukchin')) [[-3.4, 2.4], [-1.6, 3.6], [2.9, -3.2]].forEach((q) => { const b = mesh(new THREE.SphereGeometry(0.85, 18, 12), gloss(0xbfa58c, 0.35, 0.5), g); b.position.set(q[0], 5.2, q[1]); });
    if (!no('sprouts')) for (let i = 0; i < 8; i++) { const a = rr(0, 6.3), x = rr(-1, 4), z = rr(-1, 3), pts = []; for (let k = 0; k < 4; k++) pts.push(V3(x + Math.cos(a) * k * 0.7, 5.3 + rr(0, 0.3), z + Math.sin(a) * k * 0.7)); mesh(taper(new THREE.CatmullRomCurve3(pts), (t) => 0.15 - 0.04 * t, 14, 6, (t, c) => c.set(0xf6f1df)), gloss(0xffffff, 0.35, 0.4, { vertexColors: true }), g); }
    if (!no('coriander')) scatter(g, 11, 5.5, (x, z) => { const l = leaf(0.9, 0.7, 0x3f9a35); l.position.set(x, 5.6, z); l.rotation.set(-Math.PI / 2 + rr(-0.3, 0.3), rr(0, 6.3), 0); g.add(l); });
    for (let i = 0; i < ch; i++) { const s = mesh(new THREE.TorusGeometry(0.28, 0.09, 6, 12), gloss(0xd32f2f, 0.25, 0.7), g, false); s.position.set(rr(-4, 4), 5.0, rr(-4, 4)); s.rotation.x = -Math.PI / 2; }
  } else if (d === 'mangorice') {
    bananaLeaf(g);
    riceDome(g, { R: 4.6, H: 3.6, cx: -3.2, cz: 0.4, y0: 0.7, base: 0xfffdf6, jit: 0.05, rough: 0.5, sticky: true, n: 520 });
    const cream = mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), gloss(0xfff6e0, 0.12, 1), g); cream.scale.set(3.2, 0.9, 2.6); cream.position.set(-3.2, 3.6, 0.4);
    scatter(g, 26, 2.6, (x, z) => { const b = mesh(new THREE.SphereGeometry(0.16, 6, 5), gloss(0xe0b04a, 0.5), g, false); b.position.set(-3.2 + x, 4.3 + rr(-0.2, 0.2), 0.4 + z); });
    for (let i = 0; i < 6; i++) { const s = mesh(new THREE.SphereGeometry(1, 24, 12), gloss(0xffb300, 0.25, 0.8), g); s.scale.set(3.1, 0.55, 0.95); s.position.set(3.4 + i * 0.25, 1.1 + i * 0.05, -2.6 + i * 1.05); s.rotation.y = -0.5 + i * 0.12; }
  }
}

/* ---------- dish images ---------- */
const DW = 480, DH = 336, cache = new Map();
let dR = null, dEnv = null;
function dishKey(o) { return [o.dish, o.prot || '', o.noodle || '', (o.no || []).join('.'), o.fe ? 1 : 0, o.spice || '', o.goSaid && o.go === 'away' ? 'away' : 'here'].join('|'); }
function dishScene(o) {
  const scene = new THREE.Scene(); scene.environment = dEnv; scene.environmentIntensity = 0.9; lights(scene, true);
  const fl = mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShadowMaterial({ opacity: 0.3 }), scene, false); fl.rotation.x = -Math.PI / 2;
  const g = new THREE.Group(); scene.add(g);
  const away = o.goSaid && o.go === 'away';
  if (o.dish === 'noodle') { if (away) soupBag(g, o); else { bowl(g); const f = new THREE.Group(); g.add(f); food(f, o, false); chopsticks(g); } }
  else if (away) { foamBox(g); const f = new THREE.Group(); f.position.y = 0.2; f.scale.setScalar(0.88); g.add(f); food(f, o, true); }
  else { plate(g); food(g, o, false); }
  return { scene, cam: dishCam(o.dish, away) };
}
function chopsticks(g) { [-0.45, 0.45].forEach((d) => { const c = mesh(new THREE.CylinderGeometry(0.15, 0.2, 13, 8), gloss(0xd9a066, 0.45, 0.3), g); c.position.set(3.2 + d, 7.1, -4.2 + d * 0.6); c.rotation.set(0.1, 0.55, 1.42); }); }
function dishCam(dish, away) {
  const cam = new THREE.PerspectiveCamera(24, DW / DH, 1, 300);
  if (dish === 'noodle' && away) { cam.position.set(0, 24, 35); cam.lookAt(0, 8.2, 0); }
  else if (dish === 'noodle') { cam.position.set(0, 28, 37); cam.lookAt(0, 3.4, 0.2); }
  else if (away) { cam.position.set(0, 34, 39); cam.lookAt(0, 2.4, 0.6); }
  else { cam.position.set(0, 32, 36.5); cam.lookAt(0, 1.2, 0.9); }
  return cam;
}
FS3D.dish = function (o) {
  const k = dishKey(o); if (cache.has(k)) return cache.get(k);
  if (!dR) { dR = makeRenderer(null, DW, DH, true); dEnv = studioEnv(dR); }
  seed = hash(k);
  const { scene, cam } = dishScene(o);
  dR.render(scene, cam);
  let url = dR.domElement.toDataURL('image/webp', 0.9);
  if (url.indexOf('image/webp') < 0) url = dR.domElement.toDataURL('image/png');
  dispose(scene); cache.set(k, url); return url;
};
FS3D.dishSize = [DW, DH];
FS3D.cached = (o) => cache.has(dishKey(o));
/* render a list of orders a little at a time, so the game never stutters */
FS3D.warm = function (orders, done) {
  const list = orders.slice(); (function next() { if (!list.length) { if (done) done(); return; } FS3D.dish(list.shift()); setTimeout(next, 30); })();
};

/* ---------- ingredients: in their container on the stall table, and alone (in the pan, flying to it) ---------- */
const IS = 256, IF = [176, 132], icache = new Map(), fcache = new Map();
let iR = null, iEnv = null;
const steelM = () => new THREE.MeshPhysicalMaterial({ color: 0xaeb9c1, metalness: 0.8, roughness: 0.32, clearcoat: 0.45, clearcoatRoughness: 0.22 });
const lathe = (pts, seg = 56) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
function rrect(w, d, r) {
  const s = new THREE.Shape(), x = w / 2, z = d / 2;
  s.moveTo(-x + r, -z); s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r); s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z);
  s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r); s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z); return s;
}
function rcube(w, h, d, b) { const g = new THREE.ExtrudeGeometry(rrect(w - 2 * b, h - 2 * b, b * 0.6), { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 4 }); g.translate(0, 0, -(d - 2 * b) / 2); return g; }
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
/* pile n pieces in a dome of radius R from y0 up to y0 + H */
function pile(n, R, y0, H, f) { for (let i = 0; i < n; i++) { const r = R * Math.sqrt(rnd()), a = rnd() * Math.PI * 2; f(Math.cos(a) * r, y0 + H * (1 - (r * r) / (R * R)) * rr(0.75, 1), Math.sin(a) * r, i); } }
/* containers */
function trayC(g, w = 18, d = 11, h = 2.6) {
  const o = rrect(w, d, 1.7); o.holes.push(rrect(w - 1, d - 1, 1.3));
  const walls = new THREE.ExtrudeGeometry(o, { depth: h, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2, curveSegments: 8 }); walls.rotateX(-Math.PI / 2);
  const m = steelM(); mesh(walls, m, g);
  const bot = new THREE.ExtrudeGeometry(rrect(w - 0.7, d - 0.7, 1.4), { depth: 0.3, bevelEnabled: false, curveSegments: 8 }); bot.rotateX(-Math.PI / 2); mesh(bot, m, g);
}
function potC(g, R = 6.3, H = 7) {
  const m = steelM();
  mesh(lathe([[0, 0], [R - 0.9, 0], [R, 0.7], [R, H], [R + 0.4, H + 0.12], [R + 0.4, H + 0.4], [R - 0.2, H + 0.32], [R - 0.32, H], [R - 0.32, 0.8], [R - 1.1, 0.4], [0, 0.4]]), m, g);
  [-1, 1].forEach((s) => { const e = mesh(rcube(1.6, 2.3, 0.7, 0.25), m, g); e.rotation.y = Math.PI / 2; e.position.set(s * (R + 0.55), H - 1.3, 0); });
}
function weaveTex() {
  return canvasTex(128, 128, (x) => {
    x.fillStyle = '#C98F45'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#E2B067' : '#B97E3B'; x.fillRect(i * 16 + 1, j * 16 + 1, 14, 14); x.fillStyle = 'rgba(255,240,200,.35)'; x.fillRect(i * 16 + 2, j * 16 + 2, (i + j) % 2 ? 12 : 3, (i + j) % 2 ? 3 : 12); }
  });
}
function basketC(g) {
  const t = weaveTex(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 3);
  mesh(lathe([[0, 0], [3.3, 0], [4.5, 0.9], [5.0, 3.2], [4.7, 5.6], [4.2, 6.5], [4.25, 6.7], [4.5, 6.75]], 48), gloss(0xffffff, 0.6, 0.15, { map: t, side: THREE.DoubleSide }), g);
  const rim = mesh(new THREE.TorusGeometry(4.35, 0.28, 8, 48), gloss(0x9a6a2e, 0.5, 0.3), g); rim.rotation.x = -Math.PI / 2; rim.position.y = 6.7;
  const lid = mesh(lathe([[0, 3.6], [1.2, 3.4], [3.6, 1.6], [4.6, 0.3], [4.6, 0]], 40), gloss(0xffffff, 0.6, 0.15, { map: t, side: THREE.DoubleSide }), g);
  lid.position.set(5.2, 2.6, -2.4); lid.rotation.set(0.25, 0, -1.15);
}
function bowlC(g, R, H, steelB) {
  const out = [[0, 0], [R * 0.42, 0], [R * 0.48, 0.3], [R * 0.76, H * 0.45], [R * 0.95, H * 0.86], [R, H]], inn = [[R, H], [R - 0.4, H - 0.1], [R * 0.9, H * 0.74], [R * 0.7, H * 0.42], [R * 0.4, H * 0.22], [0, H * 0.2]];
  mesh(lathe(out), steelB ? steelM() : gloss(0xffffff, 0.2, 0.6), g);
  mesh(lathe(inn), steelB ? steelM() : gloss(0xf3f6f8, 0.22, 0.5, { side: THREE.DoubleSide }), g);
  const lip = mesh(new THREE.TorusGeometry(R - 0.12, 0.2, 8, 64), steelB ? steelM() : gloss(0xffffff, 0.2, 0.6), g); lip.rotation.x = -Math.PI / 2; lip.position.y = H;
  if (!steelB) { const b = mesh(new THREE.TorusGeometry(R * 0.91, 0.12, 6, 64), gloss(0x3d8fd6, 0.3, 0.5), g, false); b.rotation.x = -Math.PI / 2; b.position.y = H * 0.7; b.scale.set(1.025, 1.025, 1); }
}
function plateC(g, R = 8.6) {
  mesh(lathe([[0, 0.05], [R * 0.66, 0.05], [R * 0.78, 0.3], [R * 0.94, 1.0], [R, 1.3], [R * 0.97, 1.25], [R * 0.9, 0.85], [R * 0.7, 0.45], [0, 0.42]], 64), gloss(0xffffff, 0.22, 0.6), g);
  const r = mesh(new THREE.TorusGeometry(R * 0.955, 0.1, 6, 90), gloss(0x3d8fd6, 0.3, 0.5), g, false); r.rotation.x = -Math.PI / 2; r.position.y = 1.2;
}
function eggsC(g) {
  const pulp = gloss(0xd8c19a, 0.85, 0.05);
  mesh(rcube(15, 1.2, 10.4, 0.4), pulp, g).position.y = 0.6;
  [[-4.8, -2.5], [0, -2.5], [4.8, -2.5], [-4.8, 2.5], [0, 2.5], [4.8, 2.5]].forEach(([x, z], i) => {
    mesh(lathe([[1.9, 0], [2.2, 1.3], [1.6, 1.5], [0, 1.4]], 20), pulp, g).position.set(x, 0.6, z);
    const e = mesh(new THREE.SphereGeometry(1.75, 24, 16), gloss(i % 2 ? 0xfff3e2 : 0xf0dcc0, 0.3, 0.5), g); e.scale.set(1, 1.32, 1); e.position.set(x, 3.2, z); e.rotation.set(rr(-0.15, 0.15), 0, rr(-0.15, 0.15));
  });
}
function bottleC(g0, body, cap, label, h = 9.5) {
  const g = new THREE.Group(); g.scale.setScalar(1.45); g0.add(g);
  mesh(lathe([[0, 0], [2.0, 0], [2.25, 0.4], [2.25, h * 0.62], [1.9, h * 0.75], [0.9, h * 0.86], [0.85, h * 0.97], [0, h * 0.97]], 40), gloss(body, 0.12, 1, { transparent: true, opacity: 0.93 }), g);
  mesh(new THREE.CylinderGeometry(0.95, 1.0, 1.3, 24), gloss(cap, 0.35, 0.6), g).position.y = h * 0.97 + 0.4;
  const l = mesh(new THREE.CylinderGeometry(2.29, 2.29, h * 0.3, 40, 1, true), gloss(0xffffff, 0.45, 0.3, { map: label }), g); l.position.y = h * 0.38;
}
function labelTex(bg, fg, draw) { return canvasTex(256, 96, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 256, 96); x.fillStyle = fg; x.fillRect(0, 8, 256, 6); x.fillRect(0, 82, 256, 6); if (draw) draw(x); }); }
/* the food, ready to drop in */
function bits(g, id, R, y0, H, n) {
  if (id === 'gai' || id === 'muu' || id === 'nuea') pile(n || 15, R, y0, H, (x, y, z) => meatPiece(g, id, x, y, z));
  else if (id === 'luukchin') pile(n || 15, R, y0, H, (x, y, z) => { const b = mesh(lump(0.95, 1, 1, 0.94, 1, 0.07), gloss(new THREE.Color().setHSL(0.07, 0.22, rr(0.52, 0.62)), 0.5, 0.3), g); b.position.set(x, y, z); });
  else if (id === 'gung') pile(n || 10, R * 0.85, y0, H, (x, y, z) => shrimp(g, x, y, z, rr(0, 6.3), 0.62));
  else if (id === 'tofu') pile(n || 13, R * 0.9, y0, H, (x, y, z) => { const t = mesh(rcube(1.7, 1.7, 1.7, 0.32), gloss(new THREE.Color().setHSL(0.1, 0.75, rr(0.5, 0.58)), 0.4, 0.4), g); t.position.set(x, y, z); t.rotation.set(rr(0, 1), rr(0, 6), rr(0, 1)); });
  else if (id === 'garlic') { pile(n || 15, R * 0.9, y0, H, (x, y, z) => { const c = mesh(lump(0.72, 1, 0.78, 1.08, 0.66, 0.06), gloss(0xf3ead6, 0.35, 0.45), g); c.position.set(x, y, z); c.rotation.set(rr(-0.9, 0.9), rr(0, 6), rr(-0.9, 0.9)); }); if (!n) { const b = mesh(lump(1.7, 2, 1, 0.85, 1, 0.08), gloss(0xf5eee0, 0.35, 0.45), g); b.position.set(-R * 0.25, y0 + H * 0.9, 0); } }
  else if (id === 'chili') pile(n || 15, R * 0.8, y0, H * 0.8, (x, y, z, i) => { const c = new THREE.Group(); c.position.set(x, y, z); c.scale.setScalar(0.72); g.add(c); chilli(c, 0, 0, 0, rr(0, 6.3)); if (i % 4 === 3) c.traverse((m) => { if (m.isMesh && m.material.vertexColors) { m.material = gloss(0x43a047, 0.22, 0.8); } }); });
  else if (id === 'basil') { pile(n || 34, R * 0.9, y0, H, (x, y, z) => { const l = leaf(2.3, 1.05, new THREE.Color().setHSL(0.33, 0.6, rr(0.17, 0.24)), 0.5); l.position.set(x, y, z); l.rotation.set(-Math.PI / 2 + rr(-0.5, 0.5), 0, rr(0, 6.3)); g.add(l); }); }
  else if (id === 'coriander') pile(n || 30, R * 0.9, y0, H, (x, y, z) => { const l = leaf(1.5, 1.45, new THREE.Color().setHSL(0.3, 0.62, rr(0.22, 0.3)), 0.5); l.position.set(x, y, z); l.rotation.set(-Math.PI / 2 + rr(-0.5, 0.5), 0, rr(0, 6.3)); g.add(l); });
  else if (id === 'sprouts') { const k = n ? 1 : 3; for (let i = 0; i < k; i++) { const s = new THREE.Group(); s.position.set((i - 1) * R * 0.45, y0 - 1.0 + (i === 1 ? H * 0.5 : H * 0.2), (i % 2 ? 1 : -1) * R * 0.2); g.add(s); sprouts(s, 0, 0, n || 12); } }
  else if (id === 'peanut') pile(n || 46, R * 0.9, y0, H, (x, y, z) => { const p = mesh(new THREE.SphereGeometry(0.48, 10, 8), gloss(new THREE.Color().setHSL(0.08, 0.55, rr(0.5, 0.6)), 0.4, 0.4), g); p.scale.set(0.8, 0.62, 1.25); p.position.set(x, y, z); p.rotation.set(rr(0, 3), rr(0, 6), 0); });
  else if (id === 'springonion') pile(n || 40, R * 0.9, y0, H, (x, y, z, i) => { const r = mesh(new THREE.TorusGeometry(0.38, 0.14, 6, 14), gloss(i % 5 ? new THREE.Color().setHSL(0.24, 0.6, rr(0.42, 0.52)) : 0xe8f2c8, 0.3, 0.5), g); r.position.set(x, y, z); r.rotation.set(rr(-1.6, -1.2), 0, rr(0, 6)); });
  else if (id === 'mango') {
    const skin = canvasTex(128, 64, (x) => { const gr = x.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#F9D03F'); gr.addColorStop(0.6, '#F7A928'); gr.addColorStop(1, '#E8682A'); x.fillStyle = gr; x.fillRect(0, 0, 128, 64); });
    const flesh = gloss(0xffb81f, 0.3, 0.6), cut = (n || 2) > 1;
    if (cut) { const w = mesh(new THREE.SphereGeometry(2.2, 32, 20), gloss(0xffffff, 0.3, 0.6, { map: skin }), g); w.scale.set(1.35, 0.95, 0.95); w.position.set(-2.4, y0 + 1.9, -0.8); w.rotation.set(0.1, 0.5, 0.25);
      mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 6), gloss(0x5d4037, 0.6, 0.1), g).position.set(-4.9, y0 + 2.5, -1.1); }
    const c = new THREE.Group(); c.position.set(cut ? 2.3 : 0, y0 + 0.3, cut ? 0.6 : 0); c.rotation.y = 0.4; g.add(c);
    const base = mesh(new THREE.SphereGeometry(2.4, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), gloss(0xffffff, 0.35, 0.5, { map: skin }), c); base.scale.set(1.2, 0.55, 0.85); base.rotation.x = Math.PI; base.position.y = 1.0;
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { if (Math.abs(i) === 2 && Math.abs(j) === 1) continue; const q = mesh(rcube(0.85, 0.85, 0.85, 0.18), flesh, c); q.position.set(i * 0.92, 1.25 + 0.25 * (1 - (i * i) / 6), j * 0.92); q.rotation.set(rr(-0.15, 0.15), rr(-0.2, 0.2), i * 0.12); }
  }
}
/* little animals for the meat bowls: a hen (gai), a piglet (muu), a calf (nuea); they face +z, sitting at y = 0 */
function petEye(g, x, y, z, r = 0.36) {
  mesh(new THREE.SphereGeometry(r, 16, 12), gloss(0x1a1410, 0.1, 1), g).position.set(x, y, z);
  mesh(new THREE.SphereGeometry(r * 0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), g).position.set(x + r * 0.28, y + r * 0.38, z + r * 0.8);
}
function petBlush(g, x, y, z, col = 0xff8fa3) { const b = mesh(new THREE.SphereGeometry(0.42, 14, 10), gloss(col, 0.5, 0.2, { transparent: true, opacity: 0.7 }), g, false); b.position.set(x, y, z); b.scale.set(1, 0.6, 0.3); }
function pet(g, kind) {
  if (kind === 'gai') {
    const W = gloss(0xfbf8f2, 0.38, 0.5), R = gloss(0xe23b2e, 0.3, 0.6), O = gloss(0xf6a21b, 0.3, 0.6);
    const b = mesh(new THREE.SphereGeometry(2.6, 32, 24), W, g); b.scale.set(1, 0.9, 1.12); b.position.set(0, 2.3, -0.3);
    mesh(new THREE.SphereGeometry(1.6, 28, 20), W, g).position.set(0, 4.85, 1.1);
    [[0, 6.45, 0.95, 0.5], [0, 6.3, 0.25, 0.42], [0, 6.22, 1.62, 0.4]].forEach(([x, y, z, r]) => mesh(new THREE.SphereGeometry(r, 14, 10), R, g).position.set(x, y, z));
    const bk = mesh(new THREE.ConeGeometry(0.45, 1.05, 14), O, g); bk.rotation.x = Math.PI / 2; bk.position.set(0, 4.7, 2.85);
    const wt = mesh(new THREE.SphereGeometry(0.33, 12, 10), R, g); wt.scale.set(1, 1.6, 0.8); wt.position.set(0, 4.0, 2.45);
    petEye(g, -0.62, 5.15, 2.3); petEye(g, 0.62, 5.15, 2.3); petBlush(g, -1.0, 4.65, 2.2); petBlush(g, 1.0, 4.65, 2.2);
    [-1, 1].forEach((s) => { const w = mesh(new THREE.SphereGeometry(1.35, 20, 14), W, g); w.scale.set(0.34, 0.8, 1.15); w.position.set(s * 2.45, 2.55, -0.35); w.rotation.z = s * 0.28; });
    for (let k = 0; k < 3; k++) { const t = mesh(new THREE.SphereGeometry(0.85, 16, 12), W, g); t.scale.set(0.34, 1.1, 0.5); t.position.set((k - 1) * 0.6, 3.9, -3.0); t.rotation.set(-0.6, 0, (k - 1) * 0.35); }
  }
  if (kind === 'muu') {
    const P = gloss(0xf7a8b8, 0.34, 0.55), D = gloss(0xe57f97, 0.36, 0.5);
    const b = mesh(new THREE.SphereGeometry(2.6, 32, 24), P, g); b.scale.set(1, 0.86, 1.2); b.position.set(0, 2.25, -0.7);
    mesh(new THREE.SphereGeometry(1.95, 32, 24), P, g).position.set(0, 3.95, 1.4);
    const sn = mesh(new THREE.CylinderGeometry(0.78, 0.82, 0.65, 24), D, g); sn.rotation.x = Math.PI / 2; sn.position.set(0, 3.6, 3.25);
    [-1, 1].forEach((s) => {
      const n = mesh(new THREE.SphereGeometry(0.17, 10, 8), gloss(0x9c4a5d, 0.4, 0.3), g); n.scale.set(1, 1.4, 0.5); n.position.set(s * 0.28, 3.62, 3.58);
      const e = mesh(new THREE.ConeGeometry(0.62, 1.05, 16), D, g); e.position.set(s * 1.2, 5.55, 1.25); e.rotation.set(0.35, 0, -s * 0.45); e.scale.set(1, 1, 0.45);
    });
    petEye(g, -0.78, 4.4, 2.95, 0.32); petEye(g, 0.78, 4.4, 2.95, 0.32); petBlush(g, -1.3, 3.75, 2.75); petBlush(g, 1.3, 3.75, 2.75);
    const tail = mesh(new THREE.TorusGeometry(0.42, 0.13, 8, 20, Math.PI * 1.6), D, g); tail.position.set(0, 3.1, -3.9); tail.rotation.y = Math.PI / 2;
  }
  if (kind === 'nuea') {
    const spots = canvasTex(256, 128, (x) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#2b2522';
      [[40, 40, 26, 18], [120, 80, 30, 20], [200, 36, 24, 16], [170, 100, 18, 12], [70, 100, 16, 12], [236, 90, 14, 20]].forEach(([a, b, c, d]) => { x.beginPath(); x.ellipse(a, b, c, d, 0.5, 0, 7); x.fill(); }); });
    const W = gloss(0xffffff, 0.36, 0.5, { map: spots }), Wh = gloss(0xfbfaf6, 0.36, 0.5), M = gloss(0xf2b4ae, 0.35, 0.5), Hn = gloss(0xf1e0bd, 0.3, 0.5);
    const b = mesh(new THREE.SphereGeometry(2.6, 32, 24), W, g); b.scale.set(1, 0.86, 1.22); b.position.set(0, 2.25, -0.8); b.rotation.y = 1.2;
    const h = mesh(new THREE.SphereGeometry(1.75, 32, 24), Wh, g); h.scale.set(1, 1.05, 1); h.position.set(0, 4.25, 1.35);
    const sp = mesh(new THREE.SphereGeometry(0.75, 16, 12), gloss(0x2b2522, 0.36, 0.5), g); sp.scale.set(1, 0.8, 0.35); sp.position.set(0.85, 5.0, 2.55); sp.rotation.y = 0.5;
    const mz = mesh(new THREE.SphereGeometry(1.08, 28, 20), M, g); mz.scale.set(1.25, 0.82, 0.9); mz.position.set(0, 3.45, 2.65);
    [-1, 1].forEach((s) => {
      const n = mesh(new THREE.SphereGeometry(0.17, 10, 8), gloss(0x8d4a46, 0.4, 0.3), g); n.scale.set(1, 1.3, 0.5); n.position.set(s * 0.38, 3.55, 3.6);
      const hr = mesh(new THREE.ConeGeometry(0.26, 0.95, 12), Hn, g); hr.position.set(s * 0.82, 5.95, 1.2); hr.rotation.z = -s * 0.5;
      const ear = mesh(new THREE.SphereGeometry(0.62, 16, 12), Wh, g); ear.scale.set(1.3, 0.55, 0.45); ear.position.set(s * 1.85, 4.75, 1.1); ear.rotation.z = s * 0.35;
      const ein = mesh(new THREE.SphereGeometry(0.4, 12, 10), M, g); ein.scale.set(1.25, 0.45, 0.3); ein.position.set(s * 1.92, 4.75, 1.3); ein.rotation.z = s * 0.35;
    });
    petEye(g, -0.72, 4.75, 2.6, 0.32); petEye(g, 0.72, 4.75, 2.6, 0.32);
    const col = mesh(new THREE.TorusGeometry(1.15, 0.18, 8, 24), gloss(0xd32f2f, 0.4, 0.4), g); col.rotation.x = Math.PI / 2 - 0.35; col.position.set(0, 2.85, 1.55);
    mesh(new THREE.SphereGeometry(0.42, 16, 12), gloss(0xf2c230, 0.2, 0.9, { metalness: 0.4 }), g).position.set(0, 2.45, 2.55);
  }
}
function sauceBlob(g, col, R = 2.4) { const b = mesh(new THREE.SphereGeometry(R, 40, 20), gloss(col, 0.06, 1), g); b.scale.set(1, 0.2, 0.78); b.position.y = 0.4;
  const d = mesh(new THREE.SphereGeometry(R * 0.38, 24, 12), gloss(col, 0.06, 1), g); d.scale.set(1, 0.3, 0.8); d.position.set(R * 1.05, 0.25, R * 0.35); }
const SAUCE = { tamarind: 0x7a4421, soy: 0x2b1d14, oyster: 0x5a3519, coconut: 0xfbf7ee };
function onStall(g, id) {
  const tray = ['senlek', 'senyai', 'bamee'];
  if (tray.indexOf(id) >= 0) { trayC(g); [-1, 1].forEach((s) => { const n = new THREE.Group(); n.position.set(s * 4.1, 0, 0); n.scale.set(1, 1, 1); g.add(n); noodleBunch(n, id, 4.3, 0.5, id === 'senyai' ? 34 : 46); }); return; }
  if (id === 'rice') { potC(g); riceDome(g, { n: 520, R: 5.8, H: 2.2, y0: 5.6 }); const p = new THREE.Group(); p.position.set(2.2, 8.2, -0.6); p.rotation.set(0.2, 0.4, -0.75); g.add(p); const w = gloss(0xe3c99a, 0.45, 0.3); const bl = mesh(new THREE.SphereGeometry(1.5, 20, 12), w, p); bl.scale.set(1, 1.3, 0.25); mesh(new THREE.CylinderGeometry(0.32, 0.38, 6, 10), w, p).position.y = 4.2; return; }
  if (id === 'soup') {
    potC(g); const s = mesh(new THREE.CircleGeometry(5.95, 48), gloss(0xe3a83a, 0.06, 1), g); s.rotation.x = -Math.PI / 2; s.position.y = 6.3;
    for (let i = 0; i < 7; i++) { const d = mesh(new THREE.CircleGeometry(rr(0.4, 0.9), 16), gloss(0xf6cf6a, 0.05, 1), g); d.rotation.x = -Math.PI / 2; d.position.set(rr(-4, 4), 6.33, rr(-4, 3)); }
    for (let i = 0; i < 6; i++) { const r = mesh(new THREE.TorusGeometry(0.34, 0.12, 6, 12), gloss(0x7cc243, 0.3, 0.5), g); r.rotation.x = -Math.PI / 2; r.position.set(rr(-4, 4), 6.42, rr(-4, 4)); }
    const l = new THREE.Group(); l.position.set(-2.2, 6.4, 1); l.rotation.set(0, 0.6, 0.55); g.add(l); const st = steelM();
    mesh(new THREE.SphereGeometry(1.5, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), st, l); mesh(new THREE.CylinderGeometry(0.22, 0.22, 9, 10), st, l).position.set(0, 4.5, 0);
    return;
  }
  if (id === 'sticky') { basketC(g); riceDome(g, { n: 300, R: 3.9, H: 2.0, y0: 5.7, base: 0xf4ecd6, sticky: true }); return; }
  if (id === 'egg') { eggsC(g); return; }
  if (id === 'friedegg') { plateC(g); friedEgg(g, 0, 0.75, 0, 1.25); return; }
  if (id === 'mango') { plateC(g); bits(g, 'mango', 0, 0.5, 0); return; }
  if (id === 'tamarind') { bottleC(g, 0x7a4421, 0xe0402a, labelTex('#F3D08A', '#8A5530', (x) => { x.fillStyle = '#8A5530'; x.beginPath(); x.ellipse(128, 48, 54, 18, 0, 0, 7); x.fill(); })); return; }
  if (id === 'soy') { bottleC(g, 0x2b1d14, 0xe0402a, labelTex('#FDF6E3', '#C0392B', (x) => { x.fillStyle = '#C0392B'; x.beginPath(); x.arc(128, 48, 22, 0, 7); x.fill(); })); return; }
  if (id === 'oyster') { bottleC(g, 0x5a3519, 0xf7c948, labelTex('#FFFFFF', '#2E7BCF', (x) => { x.fillStyle = '#B9C6CF'; x.beginPath(); x.ellipse(128, 52, 34, 22, 0, Math.PI, 0); x.fill(); }), 10.2); return; }
  if (id === 'coconut') {
    const t = canvasTex(128, 64, (x) => { x.fillStyle = '#6d3f22'; x.fillRect(0, 0, 128, 64); x.strokeStyle = '#8c5631'; x.lineWidth = 2; for (let i = 0; i < 40; i++) { x.beginPath(); const a = i * 13 % 128; x.moveTo(a, 0); x.lineTo(a + 6, 64); x.stroke(); } });
    mesh(lathe([[0, 0.2], [2.5, 0.2], [4.6, 1.4], [5.6, 3.2], [5.8, 4.3], [5.5, 4.3], [5.3, 3.3], [4.3, 1.8], [0, 1.0]], 48), gloss(0xffffff, 0.75, 0.05, { map: t }), g);
    const m = mesh(new THREE.CircleGeometry(5.35, 48), gloss(0xfbf7ee, 0.12, 0.8), g); m.rotation.x = -Math.PI / 2; m.position.y = 3.9;
    const rim = mesh(new THREE.TorusGeometry(5.6, 0.22, 8, 48), gloss(0xf3ede0, 0.5, 0.2), g); rim.rotation.x = -Math.PI / 2; rim.position.y = 4.25; return;
  }
  /* bowls */
  const small = ['garlic', 'chili', 'peanut', 'springonion', 'coriander'].indexOf(id) >= 0, steelB = ['gai', 'muu', 'nuea', 'luukchin'].indexOf(id) >= 0;
  const R = small ? 5.4 : 7.6, H = small ? 2.9 : 3.7, k = small ? 1.35 : 1.5; bowlC(g, R, H, steelB);
  if (id === 'gai' || id === 'muu' || id === 'nuea') { const a = new THREE.Group(); a.position.y = H * 0.38; a.rotation.y = 0.42; a.scale.setScalar(1.38); g.add(a); pet(a, id); return; }
  const q = new THREE.Group(); q.scale.setScalar(k); g.add(q);
  bits(q, id, R * 0.74 / k, H * 0.5 / k, (small ? 2.4 : 3.2) / k);
}
function alone(g, id) {
  if (['senlek', 'senyai', 'bamee'].indexOf(id) >= 0) { noodleBunch(g, id, 3.2, 0.2, 26); return; }
  if (id === 'rice' || id === 'sticky') { riceDome(g, { n: 200, R: 2.8, H: 1.8, y0: 0.2, base: id === 'sticky' ? 0xf4ecd6 : 0xffffff, sticky: id === 'sticky' }); return; }
  if (id === 'soup') { sauceBlob(g, 0xe3a83a, 3); return; }
  if (SAUCE[id]) { sauceBlob(g, SAUCE[id]); return; }
  if (id === 'egg') { [[-1.2, 0], [1.2, 0.3]].forEach(([x, z]) => { const e = mesh(new THREE.SphereGeometry(1.4, 20, 14), gloss(0xf6e6cf, 0.3, 0.5), g); e.scale.set(1, 1.3, 1); e.position.set(x, 1.8, z); e.rotation.z = x * 0.3; }); return; }
  if (id === 'friedegg') { friedEgg(g, 0, 0.2, 0, 0.85); return; }
  if (id === 'mango') { bits(g, 'mango', 0, 0.2, 0, 2); g.scale.setScalar(0.75); return; }
  const q = new THREE.Group(); q.scale.setScalar(1.35); g.add(q);
  bits(q, id, 1.7, 0.4, 0.9, { gai: 4, muu: 4, nuea: 4, luukchin: 5, gung: 3, tofu: 4, garlic: 5, chili: 4, basil: 9, coriander: 8, sprouts: 9, peanut: 12, springonion: 11 }[id] || 4);
}
function ingRender(id, solo) {
  const [w, h] = solo ? IF : [IS, IS];
  if (!iR) { iR = makeRenderer(null, w, h, true); iEnv = studioEnv(iR); }
  iR.setSize(w, h, false); iR.toneMappingExposure = 0.8; seed = hash('ing:' + id + (solo ? ':solo' : ''));
  const scene = new THREE.Scene(); scene.environment = iEnv; scene.environmentIntensity = 0.55; lights(scene, true);
  if (!solo) { const fl = mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShadowMaterial({ opacity: 0.28 }), scene, false); fl.rotation.x = -Math.PI / 2; }
  const g = new THREE.Group(); scene.add(g); (solo ? alone : onStall)(g, id);
  /* one camera for the whole table, so containers keep their real sizes; seen from the front, a little from above */
  const cam = new THREE.PerspectiveCamera(solo ? 19 : 21, w / h, 1, 300), el = THREE.MathUtils.degToRad(solo ? 40 : 37), D = solo ? 19 : 62, ty = solo ? 1.0 : 4.6;
  cam.position.set(0, ty + D * Math.sin(el), D * Math.cos(el)); cam.lookAt(0, ty, 0);
  iR.render(scene, cam);
  let url = iR.domElement.toDataURL('image/webp', 0.9); if (url.indexOf('image/webp') < 0) url = iR.domElement.toDataURL('image/png');
  dispose(scene); return url;
}
/* data URLs, made once: the ingredient in its container (square), and alone (4:3, for the pan) */
FS3D.ing = (id) => { if (!icache.has(id)) icache.set(id, ingRender(id, false)); return icache.get(id); };
FS3D.ingFood = (id) => { if (!fcache.has(id)) fcache.set(id, ingRender(id, true)); return fcache.get(id); };
FS3D.ingReady = (id) => icache.has(id) && fcache.has(id);
FS3D.warmIng = function (ids, done) {
  const list = ids.filter((id) => !FS3D.ingReady(id));
  (function next() { if (!list.length) { if (done) done(); return; } const id = list.shift(); FS3D.ing(id); FS3D.ingFood(id); setTimeout(next, 25); })();
};

/* ---------- customers ---------- */
const HAIR = { m: 0, f: 1 };
function shirtTex(base, dots) {
  if (!dots) return null;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 128, 128); x.fillStyle = '#ffffff';
  [[20, 22], [70, 18], [108, 40], [40, 64], [90, 80], [16, 104], [62, 110], [112, 112]].forEach((p) => { x.beginPath(); x.arc(p[0], p[1], 7, 0, Math.PI * 2); x.fill(); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); return t;
}
function numberTex(n) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = '#F7881F'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#ffffff'; x.font = 'bold 76px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 70);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/* a customer: big glossy head, shirt, arms; parts that change with the mood are kept on the group */
function buildCustomer(c) {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); root.add(body); body.add(head);
  const skin = gloss(c.sk, 0.5, 0.25), hair = gloss(c.hc, 0.35, 0.6), shirtM = gloss(c.sh, 0.55, 0.15, { map: shirtTex(c.sh, c.acc === 'dots') });
  /* torso and arms */
  const tp = [[0, -3.6], [2.3, -3.6], [2.5, -1.2], [2.35, 0.4], [1.9, 1.0], [0.75, 1.25], [0, 1.3]].map((p) => new THREE.Vector2(p[0], p[1]));
  const torso = mesh(new THREE.LatheGeometry(tp, 40), shirtM, body); torso.scale.set(1, 1, 0.72);
  mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.9, 20), skin, body).position.y = 1.55;
  const arms = [];
  [-1, 1].forEach((s) => {
    const a = new THREE.Group(); a.position.set(s * 2.05, 0.55, 0); body.add(a); arms.push(a);
    mesh(new THREE.SphereGeometry(0.7, 20, 14), shirtM, a);
    const up = mesh(new THREE.CapsuleGeometry(0.5, 1.5, 6, 14), c.acc === 'vest' || c.acc === 'tie' || c.acc === 'lanyard' ? shirtM : skin, a); up.position.set(s * 0.18, -1.1, 0); up.rotation.z = s * 0.12;
    const hand = mesh(new THREE.SphereGeometry(0.5, 16, 12), skin, a); hand.position.set(s * 0.35, -2.35, 0.1);
  });
  /* accessories on the body */
  if (c.acc === 'vest') {
    [-1, 1].forEach((s) => { const v = mesh(new THREE.BoxGeometry(1.7, 3.4, 0.25), gloss(0xF7881F, 0.5, 0.2), body); v.position.set(s * 1.3, -1.4, 1.72); v.rotation.y = -s * 0.32; });
    const n = mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ map: numberTex('12'), roughness: 0.6 }), body, false); n.position.set(1.32, -1.6, 1.88); n.rotation.y = -0.32;
  }
  if (c.acc === 'tie') {
    const t1 = mesh(new THREE.ConeGeometry(0.42, 0.5, 4), gloss(0x1F4FB5, 0.4), body); t1.position.set(0, 0.85, 1.32); t1.rotation.set(Math.PI, Math.PI / 4, 0);
    const t2 = mesh(new THREE.BoxGeometry(0.62, 2.4, 0.12), gloss(0x1F4FB5, 0.4), body); t2.position.set(0, -0.55, 1.66); t2.rotation.x = -0.18;
    [-1, 1].forEach((s) => { const col = mesh(new THREE.BoxGeometry(0.9, 0.5, 0.12), gloss(0xffffff, 0.5), body); col.position.set(s * 0.5, 1.0, 1.0); col.rotation.set(-0.4, s * 0.5, s * 0.6); });
  }
  if (c.acc === 'lanyard') {
    const str = mesh(new THREE.TorusGeometry(1.0, 0.07, 6, 30, Math.PI), gloss(0x1F4FB5, 0.4), body); str.position.set(0, 0.2, 1.4); str.rotation.set(-0.25, 0, Math.PI);
    const card = mesh(new THREE.BoxGeometry(1.0, 1.2, 0.08), gloss(0xffffff, 0.3, 0.5), body); card.position.set(0, -1.1, 1.75); card.rotation.x = -0.2;
  }
  /* head */
  head.position.y = 3.55;
  const skull = mesh(new THREE.SphereGeometry(2.1, 48, 32), skin, head); skull.scale.set(1, 1.04, 0.94);
  [-1, 1].forEach((s) => { const e = mesh(new THREE.SphereGeometry(0.45, 16, 12), skin, head); e.position.set(s * 2.05, -0.1, 0); e.scale.set(0.6, 1, 0.9); });
  mesh(new THREE.SphereGeometry(0.28, 16, 12), gloss(new THREE.Color(c.sk).multiplyScalar(0.92), 0.45, 0.3), head).position.set(0, -0.25, 1.98);
  const eyes = [], happyEyes = [], brows = [];
  [-1, 1].forEach((s) => {
    const e = mesh(new THREE.SphereGeometry(0.3, 20, 14), gloss(0x1b120c, 0.15, 1), head); e.position.set(s * 0.72, 0.25, 1.82); e.scale.set(0.85, 1.15, 0.5); eyes.push(e);
    const hl = mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), e, false); hl.position.set(-0.35, 0.45, 0.9);
    const he = mesh(new THREE.TorusGeometry(0.28, 0.07, 6, 16, Math.PI), gloss(0x1b120c, 0.3), head); he.position.set(s * 0.72, 0.18, 1.86); he.visible = false; happyEyes.push(he);
    const b = mesh(new THREE.CapsuleGeometry(0.09, 0.55, 4, 8), hair, head); b.position.set(s * 0.74, 0.95, 1.78); b.rotation.z = Math.PI / 2; brows.push(b);
  });
  const blush = [-1, 1].map((s) => { const b = mesh(new THREE.CircleGeometry(0.38, 20), new THREE.MeshBasicMaterial({ color: 0xff7aa8, transparent: true, opacity: 0.42 }), head, false); b.position.set(s * 1.25, -0.42, 1.73); b.rotation.y = s * 0.55; return b; });
  const mouthN = mesh(new THREE.CapsuleGeometry(0.07, 0.5, 4, 8), gloss(0x5a2414, 0.4), head); mouthN.position.set(0, -0.85, 1.86); mouthN.rotation.z = Math.PI / 2;
  const mouthH = mesh(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), gloss(0x9c2a1a, 0.3, 0.6), head); mouthH.position.set(0, -0.72, 1.82); mouthH.scale.set(1.15, 1, 0.45); mouthH.visible = false;
  const mouthA = mesh(new THREE.TorusGeometry(0.32, 0.07, 6, 14, Math.PI), gloss(0x5a2414, 0.4), head); mouthA.position.set(0, -1.02, 1.85); mouthA.visible = false;
  const drop = mesh(new THREE.SphereGeometry(0.22, 14, 10), gloss(0x7cc6f2, 0.1, 1), head); drop.position.set(1.75, 1.2, 1.0); drop.scale.set(0.8, 1.2, 0.8); drop.visible = false;
  /* hair */
  const cap = (r, phi) => new THREE.SphereGeometry(r, 40, 24, 0, Math.PI * 2, 0, phi);
  const hs = c.hs;
  if (hs === 'short' || hs === 'long' || hs === 'pony' || hs === 'bun') {
    const top = mesh(cap(2.24, 1.3), hair, head); top.scale.set(1.01, 1.05, 1.0); top.rotation.x = -0.42;
    [[-0.75, 1.42, 1.32, -0.5, 1.25], [0.25, 1.52, 1.4, -0.32, 1.35], [1.1, 1.36, 1.3, -0.15, 1.0]].forEach((q) => { const f = mesh(new THREE.SphereGeometry(0.8, 20, 14), hair, head); f.position.set(q[0], q[1], q[2]); f.scale.set(q[4], 0.42, 0.55); f.rotation.z = q[3]; });
  }
  if (hs === 'long') { const b = mesh(new THREE.CapsuleGeometry(1.95, 2.2, 8, 24), hair, head); b.position.set(0, -1.1, -0.75); b.scale.set(1.08, 1, 0.65); }
  if (hs === 'pony') { const p = mesh(new THREE.CapsuleGeometry(0.55, 1.8, 6, 14), hair, head); p.position.set(1.2, -0.3, -1.9); p.rotation.set(0.5, 0, 0.35); }
  if (hs === 'bun') { mesh(new THREE.SphereGeometry(0.95, 24, 16), hair, head).position.set(0, 2.25, -0.35); }
  if (hs === 'perm') { for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, y = i % 2 ? 1.5 : 0.8; const s = mesh(new THREE.SphereGeometry(0.85, 16, 12), hair, head); s.position.set(Math.cos(a) * 1.75, y + 0.2, Math.sin(a) * 1.6 - 0.35); } mesh(new THREE.SphereGeometry(1.7, 24, 16), hair, head).position.set(0, 1.45, -0.4); }
  if (hs === 'bald') { skull.material = gloss(c.sk, 0.3, 0.7); [-1, 1].forEach((s) => { const t = mesh(new THREE.SphereGeometry(0.62, 14, 10), hair, head); t.position.set(s * 1.85, 0.25, -0.3); t.scale.set(0.6, 1, 1.2); }); }
  if (hs === 'cap') {
    const cp = mesh(cap(2.28, 1.35), gloss(0x1F4FB5, 0.45, 0.4), head); cp.rotation.x = -0.25;
    const brim = mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.14, 28, 1, false, -Math.PI / 2, Math.PI), gloss(0x1F4FB5, 0.45, 0.4), head); brim.position.set(0, 1.42, 1.62); brim.rotation.x = 0.28; brim.scale.set(1.05, 1, 1.15);
    [-1, 1].forEach((s) => { const t = mesh(new THREE.SphereGeometry(0.5, 12, 10), hair, head); t.position.set(s * 1.95, 0.3, 0.2); t.scale.set(0.5, 1, 0.8); });
  }
  if (c.acc === 'glasses') {
    const fr = gloss(0x2b1d14, 0.3, 0.6);
    [-1, 1].forEach((s) => { const r = mesh(new THREE.TorusGeometry(0.5, 0.06, 8, 24), fr, head, false); r.position.set(s * 0.72, 0.25, 1.98); });
    const br = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.46, 6), fr, head, false); br.position.set(0, 0.3, 2.02); br.rotation.z = Math.PI / 2;
  }
  root.userData = { body, head, arms, eyes, happyEyes, brows, blush, mouthN, mouthH, mouthA, drop, blink: 2 + rnd() * 2 };
  return root;
}
function setMood(root, m) {
  const u = root.userData; u.mood = m; u.t0 = performance.now();
  const happy = m === 'happy', angry = m === 'angry';
  u.eyes.forEach((e) => { e.visible = !happy; e.scale.y = angry ? 0.9 : 1.15; });
  u.happyEyes.forEach((e) => { e.visible = happy; });
  u.brows.forEach((b, i) => { const s = i ? 1 : -1; b.rotation.z = Math.PI / 2 + (angry ? -s * 0.45 : happy ? s * 0.12 : 0); b.position.y = angry ? 0.8 : happy ? 1.05 : 0.95; });
  u.mouthN.visible = !happy && !angry; u.mouthH.visible = happy; u.mouthA.visible = angry; u.drop.visible = angry;
  u.blush.forEach((b) => { b.material.color.set(angry ? 0xff5a4a : 0xff7aa8); b.material.opacity = angry ? 0.55 : 0.42; });
}
function animate(root, t) {
  const u = root.userData, s = (t - u.t0) / 1000, k = Math.sin(t / 900);
  u.body.scale.y = 1 + 0.012 * Math.sin(t / 650);
  u.head.rotation.z = 0.04 * k; u.head.rotation.y = 0.06 * Math.sin(t / 1400);
  root.position.y = 0;
  if (u.mood === 'happy') { root.position.y = 0.25 * Math.abs(Math.sin(s * 9)) * Math.max(0, 1 - s / 1.2); u.head.rotation.z += 0.12 * Math.sin(s * 6) * Math.max(0, 1 - s / 1.5); }
  if (u.mood === 'angry') { u.head.rotation.y += 0.22 * Math.sin(s * 22) * Math.max(0, 1 - s / 0.8); }
  /* blink */
  const bt = (t / 1000) % u.blink; const closed = bt < 0.12;
  u.eyes.forEach((e) => { e.scale.y = closed ? 0.12 : (u.mood === 'angry' ? 0.9 : 1.15); });
  u.arms.forEach((a, i) => { a.rotation.z = (i ? -1 : 1) * (0.05 + 0.03 * Math.sin(t / 700 + i)); a.rotation.x = u.mood === 'happy' ? -0.4 * Math.max(0, 1 - s / 1.2) : 0; });
}
function frameBust(cam, aspect) {
  const hh = 5.75 * Math.max(0.8, 0.8 / aspect) / 1.0, yc = 3.55 - 0.108 * hh, D = hh / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  cam.aspect = aspect; cam.position.set(0, yc + 1.2, D); cam.lookAt(0, yc, 0); cam.updateProjectionMatrix();
}
/* one live customer view per container element */
class LiveCustomer {
  constructor(el) {
    this.el = el; this.canvas = document.createElement('canvas'); this.canvas.className = 'cust3d'; el.appendChild(this.canvas);
    const w = Math.max(10, el.clientWidth), h = Math.max(10, el.clientHeight);
    this.r = makeRenderer(this.canvas, w, h, false); this.scene = new THREE.Scene(); this.scene.environment = studioEnv(this.r); this.scene.environmentIntensity = 0.85; lights(this.scene, false);
    this.cam = new THREE.PerspectiveCamera(24, w / h, 1, 200); frameBust(this.cam, w / h);
    this.size = [w, h]; this.loop = this.loop.bind(this); this.on = false; this.last = 0;
  }
  show(c, m) {
    if (this.canvas.parentNode !== this.el) this.el.appendChild(this.canvas);
    if (this.c !== c) { if (this.who) { this.scene.remove(this.who); dispose(this.who); } seed = hash(JSON.stringify(c)); this.who = buildCustomer(c); this.scene.add(this.who); this.c = c; }
    setMood(this.who, m); this.start();
  }
  resize() { const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight); if (w !== this.size[0] || h !== this.size[1]) { this.size = [w, h]; this.r.setSize(w, h, true); frameBust(this.cam, w / h); } }
  start() { if (!this.on) { this.on = true; requestAnimationFrame(this.loop); } }
  stop() { this.on = false; }
  loop(t) {
    if (!this.on) return;
    if (!this.el.isConnected || this.el.offsetParent === null || document.hidden) { this.on = false; return; }
    requestAnimationFrame(this.loop);
    if (t - this.last < 33) return; this.last = t;
    this.resize(); if (this.who) animate(this.who, t); this.r.render(this.scene, this.cam);
  }
}
const lives = new Map();
FS3D.cust = function (el, c, m) {
  let lv = lives.get(el); if (!lv) { lv = new LiveCustomer(el); lives.set(el, lv); }
  lv.show(c, m);
};
FS3D.stop = function () { lives.forEach((lv) => lv.stop()); };
/* a still portrait of a customer (for scenes that are not live) */
let pR = null, pEnv = null;
const faces = new Map();
FS3D.face = function (c, m, w = 256, h = 256, mode = 'bust') {
  const k = JSON.stringify(c) + m + w + 'x' + h + mode; if (faces.has(k)) return faces.get(k);
  if (!pR) { pR = makeRenderer(null, w, h, false); pEnv = studioEnv(pR); } else pR.setSize(w, h, false);
  const scene = new THREE.Scene(); scene.environment = pEnv; scene.environmentIntensity = 0.85; lights(scene, false);
  seed = hash(JSON.stringify(c)); const who = buildCustomer(c); setMood(who, m); scene.add(who);
  const u = who.userData, cam = new THREE.PerspectiveCamera(20, w / h, 1, 200);
  if (mode === 'head') { u.body.children.forEach((ch) => { if (ch !== u.head) ch.visible = false; }); cam.position.set(0, 3.9, 15.6); cam.lookAt(0, 3.65, 0); }
  else frameBust(cam, w / h);
  pR.render(scene, cam); const url = pR.domElement.toDataURL('image/png'); dispose(scene); faces.set(k, url); return url;
};

/* ---------- start ---------- */
try {
  const t = document.createElement('canvas'), gl = t.getContext('webgl2') || t.getContext('webgl');
  FS3D.ok = !!gl;
} catch (e) { FS3D.ok = false; }
if (FS3D.ok) window.dispatchEvent(new Event('fs3d-ready'));
export { gloss, mesh, dispose, studioEnv, makeRenderer, hash, taper, buildCustomer, setMood };
