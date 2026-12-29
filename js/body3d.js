/* Body Shops in 3D: full-body customers (the street-food heads on a real body) in three rooms
   (massage, tattoo, pharmacy). jungle.html keeps the rules (BD_*, bsAct, bdServe, bdJudge);
   this module draws the rooms, picks what you tap and plays the animations. API: see CLAUDE.md, "3D". */
import * as THREE from '../vendor/three/three.module.js';
import { gloss, mesh, makeRenderer, studioEnv, hash, buildCustomer, setMood } from './fs3d.js';

const BS3D = { ok: !!(window.FS3D && window.FS3D.ok) };
window.BS3D = BS3D;

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const K = {}, once = (k, f) => K[k] || (K[k] = f()); // shared geometries and materials
const HEAD_S = 0.108; // street-food head units -> metres (head radius about 0.23 m)

/* ---------- small helpers ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), c);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function rbox(w, h, d, b) {
  const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0001, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * b) / 2); return g;
}
/* a capsule that goes from radius ra (at y = 0) to rb (at y = -L), closed by round ends */
function tcap(ra, rb, L, seg = 20) {
  const pts = [], n = 8;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.cos(a) * rb, Math.sin(a) * rb)); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.cos(a) * ra, L + Math.sin(a) * ra)); }
  const g = new THREE.LatheGeometry(pts, seg); g.translate(0, -L, 0); return g;
}
const ball = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
/* svg markup -> texture (drawn when the image has loaded) */
function svgTex(svg, w, h, bg) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const img = new Image(); img.onload = () => { x.drawImage(img, 0, 0, w, h); t.needsUpdate = true; };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return t;
}

/* ---------- the person ---------- */
/* the street-food customer's head on a full body; outfit: {pants colour, shorts, sleeves} */
function person(c, outfit = {}) {
  const cust = buildCustomer(c), u = cust.userData, head = u.head;
  head.parent.remove(head);
  const skin = gloss(c.sk, 0.5, 0.25);
  let shirt = null; u.body.traverse((o) => { if (!shirt && o.isMesh && o.geometry.type === 'LatheGeometry') shirt = o.material; });
  shirt = shirt || gloss(c.sh, 0.55, 0.15);
  const pants = gloss(outfit.pants || 0x3b4b8c, 0.62, 0.12), sole = gloss(new THREE.Color(c.sk).lerp(new THREE.Color(0xf6b9b0), 0.3), 0.55, 0.2);
  const root = new THREE.Group(), J = {}, Z = {};
  const zone = (k, m) => { (Z[k] = Z[k] || []).push(m); return m; };
  const add = (geo, mat, parent, k) => { const m = mesh(geo, mat, parent); if (k) zone(k, m); return m; };
  /* pelvis at the hips; the body faces +z, up is +y */
  const pelvis = new THREE.Group(); root.add(pelvis); J.pelvis = pelvis;
  const chest = new THREE.Group(); pelvis.add(chest); J.chest = chest;
  const tp = [[0, -0.085], [0.11, -0.082], [0.16, -0.05], [0.178, 0.01], [0.176, 0.09], [0.17, 0.13]];
  const shp = outfit.tank ? [[0, 0.04], [0.172, 0.04], [0.182, 0.075], [0.176, 0.14], [0.184, 0.24], [0.19, 0.33], [0.178, 0.39], [0.14, 0.44], [0.1, 0.475], [0.065, 0.49], [0, 0.495]]
    : [[0, 0.04], [0.172, 0.04], [0.182, 0.075], [0.176, 0.14], [0.184, 0.24], [0.198, 0.33], [0.2, 0.39], [0.18, 0.44], [0.13, 0.485], [0.075, 0.505], [0, 0.51]];
  const lathe = (p) => { const g = new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 44); g.scale(1, 1, 0.68); return g; };
  add(lathe(tp), pants, pelvis);
  add(lathe(shp), shirt, chest);
  if (outfit.tank) { add(ball(0.17, 32, 16).scale(1, 0.45, 0.66), skin, chest).position.set(0, 0.43, 0); }
  const col = add(new THREE.TorusGeometry(0.058, 0.017, 8, 24), outfit.tank ? skin : shirt, chest); col.position.set(0, 0.497, 0); col.rotation.x = Math.PI / 2;
  /* neck and head */
  const neck = new THREE.Group(); neck.position.set(0, 0.49, -0.005); chest.add(neck); J.neck = neck;
  add(tcap(0.054, 0.058, 0.1), skin, neck, 'neck').rotation.x = Math.PI; // grows upward
  const hj = new THREE.Group(); hj.position.set(0, 0.075, 0.0); neck.add(hj); J.head = hj;
  head.position.set(0, 0.2, 0.02); head.scale.setScalar(HEAD_S); hj.add(head);
  head.traverse((o) => { if (o.isMesh) zone('head', o); });
  /* arms: round shoulder in the shirt, short sleeve, soft elbow */
  [1, -1].forEach((s) => {
    const sd = s > 0 ? 'R' : 'L';
    const sh = new THREE.Group(); sh.position.set(s * 0.198, 0.405, 0); chest.add(sh); J['shoulder' + sd] = sh;
    add(ball(outfit.tank ? 0.062 : 0.07, 24, 18), outfit.tank ? skin : shirt, sh, 'shoulder' + sd);
    if (!outfit.tank) add(tcap(0.072, 0.066, 0.11), shirt, sh, 'shoulder' + sd);
    add(tcap(0.06, 0.051, 0.24), skin, sh, 'arm' + sd);
    const el = new THREE.Group(); el.position.set(0, -0.24, 0); sh.add(el); J['elbow' + sd] = el;
    add(ball(0.051, 18, 14), skin, el, 'arm' + sd);
    add(tcap(0.051, 0.041, 0.2), skin, el, 'arm' + sd);
    const wr = new THREE.Group(); wr.position.set(0, -0.2, 0); el.add(wr); J['wrist' + sd] = wr;
    hand(wr, skin, s, (m) => zone('hand' + sd, m));
  });
  /* legs: shorts or loose pants; the knee is its own zone */
  [1, -1].forEach((s) => {
    const sd = s > 0 ? 'R' : 'L', sh = !!outfit.shorts;
    const hp = new THREE.Group(); hp.position.set(s * 0.09, 0, 0); pelvis.add(hp); J['hip' + sd] = hp;
    add(tcap(0.1, 0.079, 0.34), sh ? skin : pants, hp, 'leg' + sd);
    if (sh) add(tcap(0.104, 0.088, 0.19), pants, hp, 'leg' + sd);
    const kn = new THREE.Group(); kn.position.set(0, -0.34, 0); hp.add(kn); J['knee' + sd] = kn;
    add(ball(sh ? 0.078 : 0.082, 20, 16), sh ? skin : pants, kn, 'knee' + sd);
    add(sh ? tcap(0.074, 0.054, 0.32) : tcap(0.079, 0.07, 0.31), sh ? skin : pants, kn, 'leg' + sd);
    const an = new THREE.Group(); an.position.set(0, -0.32, 0); kn.add(an); J['ankle' + sd] = an;
    if (!sh) add(ball(0.052, 16, 12), skin, an, 'foot' + sd).position.y = 0.012;
    foot(an, skin, sole, s, (m) => zone('foot' + sd, m));
  });
  root.userData = { J, Z, cust, u, head, skin, outfit, ph: rnd01(c) * 6 };
  return root;
}
function rnd01(c) { return (hash(JSON.stringify(c)) % 1000) / 1000; }
/* a hand at the wrist, fingers along -y, palm facing -z, thumb on the body side */
function hand(wr, skin, s, z) {
  mesh(ball(0.04, 16, 12), skin, wr).position.set(0, -0.012, 0);
  const palm = mesh(rbox(0.088, 0.088, 0.04, 0.017), skin, wr); palm.position.set(0, -0.058, 0); z(palm);
  [[-0.03, 0.044], [-0.0105, 0.054], [0.0095, 0.056], [0.029, 0.049]].forEach(([x, L], i) => {
    const f = mesh(tcap(0.0135, 0.0118, L, 12), skin, wr); f.position.set(s * x, -0.096, 0.003); f.rotation.set(-0.16, 0, s * (i - 1.5) * 0.07); z(f);
  });
  const t = mesh(tcap(0.0155, 0.0135, 0.044, 12), skin, wr); t.position.set(-s * 0.042, -0.035, 0.008); t.rotation.set(-0.3, 0, -s * 0.72); z(t);
}
/* a bare foot at the ankle, toes toward +z */
function foot(an, skin, sole, s, z) {
  const body = mesh(tcap(0.05, 0.056, 0.16, 20), skin, an); body.rotation.x = -Math.PI / 2; body.position.set(0, -0.05, -0.045); body.scale.set(1.05, 1, 0.66); z(body);
  const heel = mesh(ball(0.052, 18, 14), skin, an); heel.position.set(0, -0.052, -0.035); heel.scale.set(1, 0.82, 1); z(heel);
  mesh(ball(0.046, 16, 12), skin, an).position.set(0, -0.02, -0.01);
  [[-0.036, 0.0155, 0.142], [-0.016, 0.0128, 0.158], [0.004, 0.012, 0.16], [0.022, 0.011, 0.154], [0.038, 0.0098, 0.142]].forEach(([x, r, zz]) => {
    const t = mesh(ball(r, 12, 9), skin, an); t.position.set(-s * x, -0.074, zz); t.scale.set(1, 0.85, 1.2); z(t);
  });
  const sl = mesh(new THREE.CircleGeometry(0.046, 18), sole, an); sl.rotation.x = Math.PI / 2; sl.position.set(0, -0.0895, 0.045); sl.scale.set(1, 2.15, 1); z(sl);
}

/* ---------- poses (joint angles), then the root sits where the room wants it ---------- */
function pose(p, name) {
  const J = p.userData.J, set = (k, x = 0, y = 0, z = 0) => J[k].rotation.set(x, y, z);
  Object.values(J).forEach((j) => j.rotation.set(0, 0, 0));
  const lr = (f) => { f('R', 1); f('L', -1); };
  if (name === 'stand') {
    lr((d, s) => { set('shoulder' + d, 0, 0, s * 0.1); set('elbow' + d, -0.12, 0, 0); set('wrist' + d, 0, s * 1.3, 0); set('hip' + d, 0, 0, s * 0.03); set('ankle' + d, 0, 0, 0); });
  }
  if (name === 'counter') {
    lr((d, s) => { set('shoulder' + d, -0.55, 0, s * 0.18); set('elbow' + d, -1.05, 0, 0); set('wrist' + d, -0.2, s * 0.25, 0); set('hip' + d, 0, 0, s * 0.03); });
  }
  if (name === 'lie') {
    /* on the back, arms along the body, head turned a little to the camera */
    lr((d, s) => { set('shoulder' + d, 0, 0, s * 0.2); set('elbow' + d, -0.08, 0, 0); set('wrist' + d, 0, 0, 0); set('hip' + d, 0, 0, s * 0.06); set('ankle' + d, 0.15, s * 0.25, 0); });
    set('head', 0.5, 0, 0); set('neck', 0.15, 0, 0);
  }
  if (name === 'sit') {
    /* reclined in a chair, arms on the armrests, legs on the leg rest */
    set('chest', -0.32, 0, 0);
    set('neck', 0.22, 0, 0); set('head', 0.12, 0, 0);
    lr((d, s) => { set('shoulder' + d, -0.25, 0, s * 0.22); set('elbow' + d, -1.15, 0, 0); set('wrist' + d, 0.15, 0, 0); set('hip' + d, -1.42, 0, s * 0.08); set('knee' + d, 0.75, 0, 0); set('ankle' + d, -0.45, 0, 0); });
  }
  p.userData.pose = name;
}


/* ---------- labels, outlines ---------- */
function label(text, px = 30, bg = '#FFF6DC', fg = '#3E2813') {
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = '800 ' + px + 'px "Baloo 2", Arial, sans-serif';
  x.font = f; const w = Math.ceil(x.measureText(text).width + px * 1.1), h = Math.ceil(px * 1.55); c.width = w + 8; c.height = h + 8;
  x.font = f; x.fillStyle = bg; x.strokeStyle = '#3E2813'; x.lineWidth = 3; x.beginPath(); x.roundRect(4, 4, w, h, h / 2); x.fill(); x.stroke();
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 4 + w / 2, 4 + h / 2 + px * 0.06);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, toneMapped: false })); sp.renderOrder = 8;
  sp.userData.aspect = c.width / c.height; return sp;
}
function sized(sp, h) { sp.scale.set(h * sp.userData.aspect, h, 1); return sp; }
const HL = { sel: 0xffd54a, good: 0x5cd65c, bad: 0xff5a4a };
const hullMats = new Map();
function hullMat(state, w) {
  const k = state + w.toFixed(4);
  if (!hullMats.has(k)) hullMats.set(k, new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(HL[state]) }, w: { value: w } }, side: THREE.BackSide,
    vertexShader: 'uniform float w; void main(){ vec3 p = position + normalize(normal) * w; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
  }));
  return hullMats.get(k);
}
/* outline meshes under each picked mesh (hidden until highlighted) */
function addHulls(meshes, W = 0.013) {
  const v = new THREE.Vector3();
  meshes.forEach((m) => {
    if (m.userData.hull || !m.geometry.attributes.normal) return;
    m.updateWorldMatrix(true, false); m.getWorldScale(v); const sc = (v.x + v.y + v.z) / 3 || 1;
    const h = new THREE.Mesh(m.geometry, hullMat('sel', W / sc)); h.visible = false; h.renderOrder = -1; h.userData.w = W / sc; h.userData.isHull = true; h.raycast = () => {};
    m.add(h); m.userData.hull = h;
  });
}
function showHulls(meshes, state) {
  meshes.forEach((m) => { const h = m.userData.hull; if (!h) return; h.visible = !!state; if (state) h.material = hullMat(state, h.userData.w); });
}

/* ---------- room pieces ---------- */
const wood = (c = 0x8a5530, r = 0.55) => gloss(c, r, 0.3);
const flat = (c, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
function plankTex(cols, w = 512, h = 512, n = 8, seam = '#3a2313') {
  return canvasTex(w, h, (x) => {
    for (let i = 0; i < n; i++) { x.fillStyle = cols[i % cols.length]; x.fillRect(0, i * h / n, w, h / n); x.fillStyle = seam; x.fillRect(0, i * h / n, w, 2);
      const o = (i * 157) % w; x.fillRect(o, i * h / n, 2, h / n); x.fillStyle = 'rgba(0,0,0,.06)'; for (let k = 0; k < 5; k++) x.fillRect(0, i * h / n + 8 + k * 9, w, 1); }
  });
}
function checkerTex(a, b, n = 8) { return canvasTex(256, 256, (x) => { const s = 256 / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = (i + j) % 2 ? b : a; x.fillRect(i * s, j * s, s, s); } }); }
function plane(w, h, mat, parent, pos, rot) { const m = mesh(new THREE.PlaneGeometry(w, h), mat, parent, false); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); return m; }
function textPlane(text, font, col, glow, w, h, parent, pos) {
  const t = canvasTex(1024, 256, (x) => {
    x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
    if (glow) { x.shadowColor = glow; x.shadowBlur = 34; for (let i = 0; i < 3; i++) { x.fillStyle = glow; x.fillText(text, 512, 132); } x.shadowBlur = 0; }
    x.fillStyle = col; x.fillText(text, 512, 132);
  });
  return plane(w, h, new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }), parent, pos);
}

/* --- massage --- */
function roomMassage(R, o) {
  const g = R.g;
  const floor = plane(3.6, 4.6, new THREE.MeshStandardMaterial({ map: plankTex(['#7b4b2b', '#70432a', '#86532f', '#6a3f24']), roughness: 0.6 }), g, [0, 0, -0.6], [-Math.PI / 2, 0, 0]); floor.receiveShadow = true;
  const wall = canvasTex(512, 512, (x) => {
    const gr = x.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#C98E55'); gr.addColorStop(1, '#E7BC85'); x.fillStyle = gr; x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#6e4023'; x.fillRect(0, 352, 512, 160); x.fillStyle = '#8a5530'; x.fillRect(0, 346, 512, 10);
    for (let i = 0; i < 4; i++) { x.fillStyle = '#7d4a2a'; x.fillRect(14 + i * 125, 372, 108, 118); x.strokeStyle = '#4d2c16'; x.lineWidth = 3; x.strokeRect(14 + i * 125, 372, 108, 118); }
  });
  plane(3.6, 2.9, new THREE.MeshStandardMaterial({ map: wall, roughness: 0.85 }), g, [0, 1.45, -2.35]);
  /* poster: a pressure-point chart */
  const post = canvasTex(256, 320, (x) => {
    x.fillStyle = '#4a2f17'; x.fillRect(0, 0, 256, 320); x.fillStyle = '#F6E7C8'; x.fillRect(14, 14, 228, 292);
    x.fillStyle = '#E2A877'; x.strokeStyle = '#7a4a24'; x.lineWidth = 3;
    x.beginPath(); x.arc(128, 70, 26, 0, 7); x.fill(); x.stroke();
    x.beginPath(); x.roundRect(96, 98, 64, 96, 18); x.fill(); x.stroke();
    [[78, 102, 60, 112], [178, 102, 196, 112]].forEach(([a, b, c, d]) => { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d + 60); x.lineWidth = 16; x.strokeStyle = '#E2A877'; x.stroke(); });
    [[108, 194, 104, 290], [148, 194, 152, 290]].forEach(([a, b, c, d]) => { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.lineWidth = 20; x.stroke(); });
    x.fillStyle = '#C0392B'; [[128, 120], [110, 150], [146, 150], [128, 175], [70, 160], [186, 160], [106, 240], [150, 240], [104, 280], [152, 280]].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 5, 0, 7); x.fill(); });
  });
  plane(0.5, 0.62, new THREE.MeshStandardMaterial({ map: post, roughness: 0.7 }), g, [0.5, 1.5, -2.33]);
  /* curtains */
  [-1, 1].forEach((sd) => {
    const geo = new THREE.PlaneGeometry(3.2, 2.7, 64, 1), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.06 * Math.sin(p.getX(i) * 18));
    geo.computeVertexNormals();
    const c = mesh(geo, gloss(0x8a2232, 0.55, 0.3, { side: THREE.DoubleSide }), g, false); c.rotation.y = sd * Math.PI / 2; c.position.set(sd * 1.5, 1.35, -0.75);
  });
  /* mat, pillows */
  mesh(new THREE.BoxGeometry(0.98, 0.09, 2.2), gloss(0x9b2b35, 0.6, 0.25), g).position.set(0, 0.045, -0.52);
  const stitch = canvasTex(128, 256, (x) => { x.strokeStyle = '#F3D9A4'; x.lineWidth = 3; x.setLineDash([9, 7]); x.strokeRect(10, 10, 108, 236); x.fillStyle = '#6d1a24'; x.fillRect(0, 150, 128, 4); x.fillRect(0, 196, 128, 4); });
  plane(0.98, 2.2, new THREE.MeshStandardMaterial({ map: stitch, transparent: true, roughness: 0.6 }), g, [0, 0.0915, -0.52], [-Math.PI / 2, 0, 0]);
  [-0.94, 0.48].forEach((z) => { mesh(new THREE.BoxGeometry(1.0, 0.03, 0.05), gloss(0xe6b422, 0.4, 0.5), g).position.set(0, 0.075, z); });
  const pil = mesh(rbox(0.5, 0.075, 0.3, 0.03), gloss(0xf3e3c3, 0.6, 0.2), g); pil.position.set(0, 0.125, -1.34);
  /* triangle cushion at the end of the mat */
  const tri = new THREE.Shape(); tri.moveTo(0, 0); tri.lineTo(0.34, 0); tri.lineTo(0.02, 0.38); tri.closePath();
  const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.86, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }); tg.rotateY(Math.PI / 2); tg.translate(-0.43, 0.09, -1.5);
  const triTex = canvasTex(256, 256, (x) => { x.fillStyle = '#B3262E'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#2E7D32' : '#F4D03F'; x.beginPath(); x.moveTo(i * 32, 160); x.lineTo(i * 32 + 32, 160); x.lineTo(i * 32 + 16, 120); x.fill(); } x.fillStyle = '#E6B422'; x.fillRect(0, 60, 256, 14); x.fillRect(0, 196, 256, 14); });
  triTex.wrapS = triTex.wrapT = THREE.RepeatWrapping; triTex.repeat.set(3, 3);
  mesh(tg, gloss(0xffffff, 0.55, 0.25, { map: triTex }), g).scale.set(1, 1, 1);
  /* cabinet with jars and towels, an orchid */
  mesh(rbox(0.52, 0.5, 0.3, 0.02), wood(0x5e341b), g).position.set(-0.98, 0.25, -2.12);
  [[-1.12, 0x3e8e41], [-0.98, 0xf2c94c]].forEach(([x, c]) => { mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 16), gloss(c, 0.3, 0.6), g).position.set(x, 0.54, -2.1); mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.025, 16), gloss(0xd4a017, 0.3, 0.7), g).position.set(x, 0.59, -2.1); });
  [[-0.84, 0.545], [-0.75, 0.545], [-0.795, 0.615]].forEach(([x, y]) => { const t = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 16), gloss(0xffffff, 0.75, 0.05), g); t.rotation.x = Math.PI / 2; t.position.set(x, y, -2.06); });
  mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.28, 20), gloss(0xc98a4b, 0.5, 0.3), g).position.set(1.0, 0.14, -2.08);
  for (let i = 0; i < 2; i++) {
    const curve = new THREE.CatmullRomCurve3([V3(1.0, 0.28, -2.08), V3(1.0 + (i ? 0.08 : -0.06), 0.55, -2.07), V3(1.0 + (i ? 0.16 : -0.14), 0.75, -2.04)]);
    mesh(new THREE.TubeGeometry(curve, 12, 0.008, 5), flat(0x3e6b2e), g);
    for (let k = 0; k < 4; k++) { const p = curve.getPoint(0.55 + k * 0.15), f = mesh(ball(0.035, 12, 8), gloss(0xb57edc, 0.4, 0.5), g); f.position.copy(p).add(V3(0.03, 0, 0.03)); f.scale.set(1, 0.6, 1); }
  }
  [[0.9, -2.05, 0.3], [1.12, -2.1, -0.3]].forEach(([x, z, r]) => { const l = mesh(ball(0.12, 14, 8), gloss(0x2f7d32, 0.4, 0.5), g); l.position.set(x, 0.3, z); l.scale.set(1, 0.2, 0.45); l.rotation.y = r; });
  /* pressure tokens: wooden discs with an icon, on the floor beside the mat */
  if (o.press) {
    const zs = [-1.05, -0.62, -0.19];
    ['light', 'med', 'strong'].forEach((id, i) => {
      const t = new THREE.Group(); t.position.set(-0.76, 0, zs[i]); g.add(t);
      const d = mesh(new THREE.CylinderGeometry(0.105, 0.11, 0.035, 28), wood(0xc8935a, 0.45), t); d.position.y = 0.0175;
      const ic = plane(0.15, 0.15, new THREE.MeshBasicMaterial({ map: svgTex('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 32 32"><g fill="#7a4a24" stroke="#5a3418" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" transform="scale(.8)">' + (o.art.icon[id] || '') + '</g></svg>', 128, 128), transparent: true, toneMapped: false }), t, [0, 0.036, 0], [-Math.PI / 2, 0, 0]);
      const lb = sized(label(o.labels.press[id], 30), 0.085); lb.position.set(0, 0.1, 0.12); t.add(lb);
      R.pick(t, 'press', id); R.obj('press', id, t, [d]);
    });
  }
  R.lights = () => {
    const s = R.scene; s.add(new THREE.HemisphereLight(0xfff0dc, 0x6b4a2c, 1.05));
    const k = new THREE.DirectionalLight(0xffe7c8, 2.3); k.position.set(-1.4, 3.4, 1.8); k.target.position.set(0, 0, -0.6); s.add(k.target); R.shadow(k, 2.2); s.add(k);
    const f = new THREE.PointLight(0xffc98a, 1.2, 5, 1.5); f.position.set(0.3, 1.6, -0.6); s.add(f);
  };
  /* the customer, on the back on the mat */
  R.who = { outfit: { pants: 0x3b4b8c }, pose: 'lie', rot: [-Math.PI / 2, 0, 0], pos: [0, 0.215, -0.28] };
  R.cam = { dir: V3(0, 0.98, 1.0), box: [V3(-0.86, 0, -1.62), V3(0.56, 0.5, 0.6)], fov: 34 };
}

/* --- tattoo --- */
function roomTattoo(R, o) {
  const g = R.g, cx = -0.12;
  const fl = checkerTex('#ECE4D4', '#232328'); fl.wrapS = fl.wrapT = THREE.RepeatWrapping; fl.repeat.set(4, 5);
  plane(3, 3.8, new THREE.MeshStandardMaterial({ map: fl, roughness: 0.35, metalness: 0.05 }), g, [0, 0, -0.4], [-Math.PI / 2, 0, 0]).receiveShadow = true;
  plane(3, 2.9, flat(0x24242b, 0.9), g, [0, 1.45, -1.75]);
  [-1, 1].forEach((sd) => { plane(3.8, 2.9, flat(0x1d1d23, 0.9), g, [sd * 1.25, 1.45, -0.4], [0, -sd * Math.PI / 2, 0]); });
  plane(3, 0.12, flat(0x111114), g, [0, 0.06, -1.74]);
  textPlane('TATTOO', '900 190px "Baloo 2", Arial, sans-serif', '#FFD1EA', '#FF3EA5', 1.25, 0.31, g, [0.42, 1.95, -1.73]);
  textPlane('สักลาย', '800 150px "Baloo Thai 2", sans-serif', '#D2FBFF', '#3EE8FF', 0.95, 0.24, g, [0.42, 1.66, -1.73]);
  /* framed flash on the wall */
  [['sǔea', -0.86, 1.05, 0.36], ['daao', -0.45, 1.0, 0.3]].forEach(([id, x, y, w]) => {
    mesh(new THREE.BoxGeometry(w + 0.04, w * 1.25 + 0.04, 0.025), wood(0x2b2b30, 0.5), g).position.set(x, y, -1.735);
    plane(w, w * 1.25, new THREE.MeshBasicMaterial({ map: svgTex(o.art.card(id, false), 200, 250), toneMapped: false }), g, [x, y, -1.72]);
  });
  /* the design rack: tap a design */
  const rack = new THREE.Group(); rack.position.set(0.66, 0, -0.95); rack.rotation.y = -0.42; g.add(rack);
  mesh(new THREE.BoxGeometry(0.66, 1.0, 0.035), wood(0x5a3a22, 0.5), rack).position.set(0, 1.0, 0);
  [-0.26, 0.26].forEach((x) => { mesh(new THREE.BoxGeometry(0.03, 0.52, 0.03), flat(0x3b3b42, 0.5), rack).position.set(x, 0.26, 0); });
  ['cháang', 'sǔea', 'bplaa', 'nók', 'daao', ''].forEach((id, i) => {
    const x = -0.155 + (i % 2) * 0.31, y = 1.33 - Math.floor(i / 2) * 0.32, card = new THREE.Group(); card.position.set(x, y, 0.02); rack.add(card);
    const m = mesh(new THREE.BoxGeometry(0.28, 0.29, 0.008), new THREE.MeshBasicMaterial({ map: svgTex(o.art.card(id, true), 224, 232), toneMapped: false }), card, false);
    if (id) { R.pick(card, 'design', id); R.obj('design', id, card, [m]); }
  });
  /* floor lamp with a warm cone */
  const lamp = new THREE.Group(); lamp.position.set(-0.92, 0, -0.55); g.add(lamp);
  const steel = gloss(0x2b2b30, 0.4, 0.5);
  mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.04, 24), steel, lamp).position.y = 0.02;
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.9, 8), steel, lamp).position.y = 0.97;
  const arm = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.55, 8), steel, lamp); arm.position.set(0.24, 1.86, 0.12); arm.rotation.z = -1.1;
  const shade = mesh(new THREE.ConeGeometry(0.1, 0.12, 20, 1, true), gloss(0x3b3b42, 0.4, 0.5, { side: THREE.DoubleSide }), lamp); shade.position.set(0.46, 1.72, 0.22); shade.rotation.z = -0.45;
  const pool = plane(1.4, 1.4, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, map: canvasTex(128, 128, (x) => { const gr = x.createRadialGradient(64, 64, 2, 64, 64, 62); gr.addColorStop(0, 'rgba(255,236,190,.5)'); gr.addColorStop(1, 'rgba(255,236,190,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }) }), g, [cx, 0.004, -0.2], [-Math.PI / 2, 0, 0]); pool.raycast = () => {};
  /* the chair */
  const leather = gloss(0x34343c, 0.35, 0.6), chrome = new THREE.MeshStandardMaterial({ color: 0xc9d2d8, metalness: 0.85, roughness: 0.25 });
  const ch = new THREE.Group(); ch.position.set(cx, 0, -0.42); g.add(ch);
  mesh(rbox(0.46, 0.04, 0.5, 0.012), chrome, ch).position.set(0, 0.02, 0.02);
  mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.36, 16), chrome, ch).position.set(0, 0.2, 0.02);
  mesh(rbox(0.54, 0.11, 0.52, 0.04), leather, ch).position.set(0, 0.42, 0.04);
  const back = mesh(rbox(0.52, 0.8, 0.11, 0.04), leather, ch); back.position.set(0, 0.79, -0.26); back.rotation.x = -0.3;
  const hr = mesh(rbox(0.3, 0.2, 0.09, 0.035), leather, ch); hr.position.set(0, 1.25, -0.41); hr.rotation.x = -0.3;
  const leg = mesh(rbox(0.5, 0.08, 0.5, 0.035), leather, ch); leg.position.set(0, 0.32, 0.5); leg.rotation.x = 0.55;
  [-1, 1].forEach((sd) => {
    mesh(rbox(0.1, 0.06, 0.44, 0.025), leather, ch).position.set(sd * 0.33, 0.62, 0.06);
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), chrome, ch).position.set(sd * 0.33, 0.53, 0.06);
  });
  /* the trolley with the inks: tap an ink */
  const tr = new THREE.Group(); tr.position.set(0.62, 0, 0.42); tr.rotation.y = -0.25; g.add(tr);
  const st = new THREE.MeshStandardMaterial({ color: 0xaeb8bf, metalness: 0.7, roughness: 0.35 });
  [[-0.2, -0.14], [0.2, -0.14], [-0.2, 0.14], [0.2, 0.14]].forEach(([x, z]) => { mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.78, 8), st, tr).position.set(x, 0.41, z); mesh(ball(0.025, 10, 8), flat(0x222222), tr).position.set(x, 0.025, z); });
  mesh(rbox(0.46, 0.02, 0.34, 0.008), st, tr).position.y = 0.3;
  mesh(rbox(0.46, 0.025, 0.34, 0.008), st, tr).position.y = 0.8;
  mesh(rbox(0.16, 0.06, 0.12, 0.01), flat(0xf5f5f5, 0.7), tr).position.set(-0.1, 0.34, 0);
  const machine = new THREE.Group(); machine.position.set(0.12, 0.83, 0.08); machine.rotation.set(0, 0.6, 1.45); tr.add(machine);
  mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 10), gloss(0x3a3a40, 0.3, 0.6), machine);
  mesh(new THREE.CylinderGeometry(0.004, 0.002, 0.04, 6), chrome, machine).position.y = -0.07;
  ['black', 'red', 'blue', 'green'].forEach((id, i) => {
    const b = new THREE.Group(); b.position.set(-0.16 + i * 0.1, 0.81, -0.06); tr.add(b);
    const col = o.art.ink[id], body = mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.11, 18), gloss(col, 0.25, 0.8), b); body.position.y = 0.055;
    const cap = mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.03, 16), gloss(0xf2f2f2, 0.3, 0.5), b); cap.position.y = 0.125;
    const tip = mesh(new THREE.CylinderGeometry(0.006, 0.012, 0.035, 10), gloss(0xf2f2f2, 0.3, 0.5), b); tip.position.y = 0.158;
    const lab = plane(0.05, 0.04, new THREE.MeshBasicMaterial({ map: canvasTex(64, 52, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 52); x.fillStyle = id === 'black' ? '#222' : col; x.beginPath(); x.moveTo(32, 8); x.bezierCurveTo(44, 26, 48, 34, 32, 44); x.bezierCurveTo(16, 34, 20, 26, 32, 8); x.fill(); }), toneMapped: false }), b, [0, 0.06, 0.037]);
    R.pick(b, 'ink', id); R.obj('ink', id, b, [body, cap]);
  });
  R.machine = machine; R.trolley = tr;
  R.lights = () => {
    const s = R.scene; s.add(new THREE.HemisphereLight(0xc9cfe6, 0x232330, 0.85));
    const k = new THREE.DirectionalLight(0xfff2dc, 1.5); k.position.set(-1.2, 3.0, 2.2); k.target.position.set(cx, 0.6, -0.4); s.add(k.target); R.shadow(k, 1.8); s.add(k);
    const sp = new THREE.SpotLight(0xfff0cc, 9, 4, 0.55, 0.6, 1.2); sp.position.set(-0.46, 1.72, -0.33); sp.target.position.set(cx, 0.7, -0.3); s.add(sp.target); s.add(sp);
    const pink = new THREE.PointLight(0xff3ea5, 1.6, 3.5, 1.6); pink.position.set(0.42, 1.9, -1.4); s.add(pink);
    const cyan = new THREE.PointLight(0x3ee8ff, 0.9, 3, 1.6); cyan.position.set(0.42, 1.6, -1.4); s.add(cyan);
  };
  R.who = { outfit: { pants: 0x3e5c8a, shorts: true, tank: true }, pose: 'sit', rot: [0, 0, 0], pos: [cx, 0.555, -0.38] };
  R.cam = { dir: V3(0.04, 0.42, 1.0), box: [V3(-0.5, 0.2, -0.9), V3(0.92, 1.58, 0.55)], fov: 34 };
}

/* --- pharmacy --- */
function product(id) {
  const g = new THREE.Group(), white = gloss(0xffffff, 0.35, 0.5), parts = [];
  const P = (m) => { parts.push(m); return m; };
  if (id === 'para') {
    const box = P(mesh(rbox(0.12, 0.16, 0.06, 0.008), white, g)); box.position.y = 0.08;
    P(mesh(new THREE.BoxGeometry(0.122, 0.04, 0.062), gloss(0x2e7bcf, 0.35, 0.5), g)).position.y = 0.1;
    const bl = new THREE.Group(); bl.position.set(0.08, 0.06, 0.04); bl.rotation.set(0.2, -0.3, -0.25); g.add(bl);
    P(mesh(rbox(0.09, 0.12, 0.012, 0.004), gloss(0xd9dee3, 0.2, 0.8, { metalness: 0.4 }), bl));
    for (let i = 0; i < 4; i++) P(mesh(ball(0.012, 10, 8), gloss(0xffffff, 0.3, 0.6), bl)).position.set((i % 2 ? 1 : -1) * 0.02, (i < 2 ? 1 : -1) * 0.028, 0.008);
  }
  if (id === 'stom') {
    const prof = [[0, 0], [0.048, 0], [0.055, 0.02], [0.055, 0.11], [0.045, 0.14], [0.022, 0.155], [0.022, 0.17], [0, 0.17]].map(([x, y]) => new THREE.Vector2(x, y));
    P(mesh(new THREE.LatheGeometry(prof, 28), gloss(0xf07baa, 0.2, 0.9), g));
    P(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 18), white, g)).position.y = 0.185;
    const l = P(mesh(new THREE.CylinderGeometry(0.0565, 0.0565, 0.05, 28, 1, true, -0.9, 1.8), white, g)); l.position.y = 0.07;
    const cr = plane(0.03, 0.03, new THREE.MeshBasicMaterial({ map: canvasTex(32, 32, (x) => { x.fillStyle = '#E0322B'; x.fillRect(12, 4, 8, 24); x.fillRect(4, 12, 24, 8); }), transparent: true }), g, [0, 0.07, 0.058]);
  }
  if (id === 'throat') {
    P(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 28), gloss(0xd32f2f, 0.3, 0.7), g)).position.y = 0.025;
    P(mesh(new THREE.CylinderGeometry(0.077, 0.077, 0.022, 28), gloss(0x3fa535, 0.3, 0.7), g)).position.y = 0.06;
    P(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.004, 24), gloss(0xffd21f, 0.3, 0.6), g)).position.y = 0.072;
    [[0.1, 0.02, 0.03], [-0.095, 0.02, 0.04]].forEach(([x, y, z]) => { const c = P(mesh(new THREE.OctahedronGeometry(0.02), gloss(0xf4a21b, 0.2, 0.8), g)); c.position.set(x, y, z); c.scale.set(1.3, 0.6, 1); });
  }
  if (id === 'eye') {
    P(mesh(rbox(0.06, 0.1, 0.045, 0.012), white, g)).position.y = 0.05;
    P(mesh(new THREE.BoxGeometry(0.062, 0.04, 0.047), gloss(0x2e7bcf, 0.35, 0.5), g)).position.y = 0.055;
    P(mesh(new THREE.ConeGeometry(0.018, 0.06, 14), white, g)).position.y = 0.13;
  }
  if (id === 'plaster') {
    P(mesh(rbox(0.15, 0.1, 0.06, 0.008), gloss(0xf7b267, 0.4, 0.4), g)).position.y = 0.05;
    P(mesh(new THREE.BoxGeometry(0.152, 0.016, 0.062), white, g)).position.y = 0.065;
    const s = P(mesh(rbox(0.13, 0.035, 0.006, 0.0029), gloss(0xf2d2a9, 0.5, 0.2), g)); s.position.set(0.03, 0.01, 0.06); s.rotation.set(-1.4, 0, 0.2);
  }
  if (id === 'cream') {
    const t = P(mesh(tcap(0.03, 0.022, 0.13, 16), white, g)); t.rotation.z = Math.PI / 2; t.position.set(-0.07, 0.032, 0); t.scale.set(1, 1, 0.55);
    P(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 16), gloss(0x3fa535, 0.4, 0.5), g)).position.set(0.0, 0.034, 0);
    const cp = P(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.035, 14), gloss(0x2e7d32, 0.4, 0.5), g)); cp.rotation.z = Math.PI / 2; cp.position.set(0.085, 0.032, 0);
  }
  return { g, parts };
}
function roomPharmacy(R, o) {
  const g = R.g;
  const ft = canvasTex(256, 256, (x) => { x.fillStyle = '#EDE8DE'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#D9D2C4'; x.lineWidth = 4; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.stroke(); x.beginPath(); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke(); } });
  ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(3, 5);
  plane(2.4, 4.6, new THREE.MeshStandardMaterial({ map: ft, roughness: 0.4 }), g, [0, 0, -1.0], [-Math.PI / 2, 0, 0]).receiveShadow = true;
  plane(2.4, 4.6, flat(0xe9e4da), g, [0, 2.55, -1.0], [Math.PI / 2, 0, 0]);
  [-1.2, -0.2].forEach((z) => { plane(0.2, 0.9, new THREE.MeshBasicMaterial({ color: 0xffffff }), g, [0, 2.54, z], [Math.PI / 2, 0, 0]); });
  /* shelves full of boxes on both sides */
  [-1, 1].forEach((sd) => {
    plane(4.2, 2.55, flat(0xede6d6), g, [sd * 1.2, 1.275, -1.0], [0, -sd * Math.PI / 2, 0]);
    for (let lv = 0; lv < 5; lv++) mesh(new THREE.BoxGeometry(0.32, 0.025, 4.0), flat(0xd8d0c0, 0.6), g).position.set(sd * 1.04, 0.3 + lv * 0.45, -1.0);
    const n = 5 * 26, im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), gloss(0xffffff, 0.45, 0.3), n), M = new THREE.Matrix4(), C = new THREE.Color();
    const pal = [0xffffff, 0x2e7bcf, 0xe0322b, 0x3fa535, 0xf59ac0, 0xffd21f, 0x7cc6f2, 0xf7881f]; let k = 0, sr = 3 + (sd > 0 ? 7 : 0);
    const rr = () => (sr = (sr * 16807) % 2147483647, (sr - 1) / 2147483646);
    for (let lv = 0; lv < 5; lv++) { let z = -2.95; while (z < 0.9 && k < n) { const w = 0.09 + rr() * 0.07, h = 0.12 + rr() * 0.17, d = 0.12 + rr() * 0.1;
      M.compose(V3(sd * (1.06 - (0.16 - d / 2)), 0.3 + lv * 0.45 + 0.0125 + h / 2, z + w / 2), new THREE.Quaternion(), V3(d, h, w)); im.setMatrixAt(k, M); im.setColorAt(k, C.set(pal[Math.floor(rr() * pal.length)])); k++; z += w + 0.012; } }
    im.count = k; im.castShadow = true; g.add(im);
  });
  /* the doorway to the street, a green frame and the sign */
  const green = gloss(0x2e7d32, 0.4, 0.5);
  [-1, 1].forEach((sd) => { mesh(new THREE.BoxGeometry(0.14, 2.55, 0.12), green, g).position.set(sd * 1.07, 1.275, -3.0); });
  mesh(new THREE.BoxGeometry(2.3, 0.42, 0.12), green, g).position.set(0, 2.34, -3.0);
  textPlane('ร้านขายยา', '800 150px "Baloo Thai 2", sans-serif', '#ffffff', null, 1.1, 0.275, g, [0, 2.34, -2.93]);
  const cross = canvasTex(96, 96, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 96, 96); x.fillStyle = '#3FA535'; x.fillRect(36, 10, 24, 76); x.fillRect(10, 36, 76, 24); x.strokeStyle = '#2E7D32'; x.lineWidth = 6; x.strokeRect(3, 3, 90, 90); });
  plane(0.26, 0.26, new THREE.MeshBasicMaterial({ map: cross, toneMapped: false }), g, [-0.72, 1.92, -2.75]);
  const sky = canvasTex(64, 256, (x) => { const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#9ED8FF'); gr.addColorStop(1, '#FFF3D6'); x.fillStyle = gr; x.fillRect(0, 0, 64, 256); });
  plane(14, 8, new THREE.MeshBasicMaterial({ map: sky, toneMapped: false }), g, [0, 3.5, -12]);
  plane(14, 9, flat(0x5d6066), g, [0, 0.001, -7.5], [-Math.PI / 2, 0, 0]);
  plane(14, 1.4, flat(0xc9c2b4), g, [0, 0.003, -3.75], [-Math.PI / 2, 0, 0]);
  for (let i = -3; i < 4; i++) plane(0.7, 0.08, new THREE.MeshBasicMaterial({ color: 0xf2c94c }), g, [i * 1.6, 0.004, -6.2], [-Math.PI / 2, 0, 0]);
  /* a parked motorbike outside */
  const mb = new THREE.Group(); mb.position.set(-0.62, 0, -4.4); mb.rotation.y = 0.35; g.add(mb);
  const red = gloss(0xe0322b, 0.3, 0.7), blk = gloss(0x222222, 0.5, 0.3);
  [-0.42, 0.42].forEach((x) => { const w = mesh(new THREE.TorusGeometry(0.2, 0.06, 10, 24), blk, mb); w.position.set(x, 0.26, 0); });
  mesh(rbox(0.7, 0.22, 0.24, 0.08), red, mb).position.set(0, 0.5, 0);
  mesh(rbox(0.42, 0.08, 0.26, 0.04), blk, mb).position.set(-0.12, 0.66, 0);
  const fk = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), gloss(0xc9d2d8, 0.3, 0.6), mb); fk.position.set(0.38, 0.58, 0); fk.rotation.z = -0.4;
  mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8).rotateX(Math.PI / 2), blk, mb).position.set(0.5, 0.86, 0);
  let x0 = -5; [0xE8C39E, 0xD9A5A0, 0xBFD7C9, 0xE6D3A3, 0xC8C3D9, 0xE8C39E].forEach((c, i) => { const w = 1.6 + (i % 3) * 0.4, h = 3.4 + (i * 0.7) % 2; mesh(new THREE.BoxGeometry(w - 0.05, h, 1), flat(c, 0.9), g, false).position.set(x0 + w / 2, h / 2, -9.5); mesh(new THREE.BoxGeometry(w - 0.4, 2.2, 0.02), flat(0x7a7f86, 0.6), g, false).position.set(x0 + w / 2, 1.15, -8.99); x0 += w; });
  /* the counter (glass on top) */
  const cream = flat(0xe8e2d5, 0.6);
  mesh(new THREE.BoxGeometry(2.1, 0.92, 0.62), cream, g).position.set(0, 0.46, 0.18);
  mesh(new THREE.BoxGeometry(2.12, 0.035, 0.64), new THREE.MeshPhysicalMaterial({ color: 0xbfe9f2, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.55, clearcoat: 1 }), g).position.set(0, 0.937, 0.18);
  mesh(new THREE.BoxGeometry(2.12, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: 0xb8c2c9, metalness: 0.7, roughness: 0.3 }), g).position.set(0, 0.94, 0.49);
  const till = new THREE.Group(); till.position.set(-0.78, 0.955, 0.06); g.add(till);
  mesh(rbox(0.2, 0.1, 0.16, 0.012), flat(0x444444, 0.5), till).position.y = 0.05;
  const scr = mesh(new THREE.BoxGeometry(0.16, 0.08, 0.01), new THREE.MeshBasicMaterial({ color: 0x9ad3a0, toneMapped: false }), till); scr.position.set(0, 0.15, -0.03); scr.rotation.x = -0.3;
  /* the six medicines: tap one */
  const P = { eye: [-0.42, 0.04], plaster: [0, 0.04], cream: [0.42, 0.04], para: [-0.42, 0.36], stom: [0, 0.36], throat: [0.42, 0.36] };
  mesh(rbox(1.3, 0.13, 0.2, 0.02), flat(0xffffff, 0.5), g).position.set(0, 1.02, 0.04);
  Object.keys(P).forEach((id) => {
    const pr = product(id), [x, z] = P[id]; pr.g.position.set(x, z < 0.2 ? 1.085 : 0.955, z); pr.g.scale.setScalar(1.25); g.add(pr.g);
    const lb = sized(label(o.labels.prod[id], 30), 0.07); lb.position.set(0, z < 0.2 ? 0.3 : -0.04, z < 0.2 ? 0 : 0.11); pr.g.add(lb); lb.scale.multiplyScalar(1 / 1.25);
    R.pick(pr.g, 'prod', id); R.obj('prod', id, pr.g, pr.parts);
  });
  R.lights = () => {
    const s = R.scene; s.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c4, 1.5));
    const k = new THREE.DirectionalLight(0xffffff, 1.6); k.position.set(0.8, 3.2, 2.0); k.target.position.set(0, 0.8, -0.5); s.add(k.target); R.shadow(k, 1.8); s.add(k);
  };
  R.who = { outfit: { pants: 0x4a4f5a }, pose: 'counter', rot: [0, 0, 0], pos: [0, 0.75, -0.42] };
  R.cam = { dir: V3(0, 0.36, 1.0), box: [V3(-0.68, 0.92, -0.6), V3(0.68, 1.95, 0.5)], fov: 34 };
}
const ROOMS = { mas: roomMassage, tat: roomTattoo, pha: roomPharmacy };

/* ---------- the live view ---------- */
const PRI = { hand: 5, foot: 5, knee: 5, neck: 5, shoulder: 3, head: 2.5, arm: 2, leg: 2 };
/* where effects and the OK button go, per zone (joint world positions) */
function zoneAt(p, z, sd) {
  const J = p.userData.J, w = (k) => J[k].getWorldPosition(new THREE.Vector3()), mid = (a, b, t = 0.5) => w(a).lerp(w(b), t);
  if (z === 'head') return p.userData.head.getWorldPosition(new THREE.Vector3());
  if (z === 'neck') return J.neck.localToWorld(V3(0, 0.035, 0.045));
  const at = (k, x, y, zz) => J[k].localToWorld(V3(x, y, zz));
  const out = Math.sign(J['shoulder' + (sd || 'R')].position.x) || 1;
  if (z === 'shoulder') return at('shoulder' + sd, out * 0.04, -0.01, 0);
  /* sleeves cover the top of the arm: aim at the elbow, unless the arm is bare (tank top) */
  if (z === 'arm') return p.userData.outfit.tank ? at('shoulder' + sd, 0, -0.205, 0) : at('elbow' + sd, 0, -0.02, 0);
  if (z === 'hand') return at('wrist' + sd, 0, -0.065, 0);
  if (z === 'leg') return at('knee' + sd, 0, -0.15, 0);
  if (z === 'knee') return w('knee' + sd);
  if (z === 'foot') return at('ankle' + sd, 0, -0.04, 0.06);
  return w('chest');
}
function freePerson(p) {
  if (p.parent) p.parent.remove(p);
  p.traverse((o) => {
    if (!o.isMesh || o.userData.isHull) return;
    if (o.geometry) o.geometry.dispose();
    const m = o.material; if (m && !m.isShaderMaterial && m !== K.invis) (Array.isArray(m) ? m : [m]).forEach((x) => { if (x.map) x.map.dispose(); x.dispose(); });
  });
}
class BodyView {
  constructor(el) {
    this.el = el; this.canvas = document.createElement('canvas'); this.canvas.className = 'bs3dc'; el.appendChild(this.canvas);
    const w = Math.max(10, el.clientWidth), h = Math.max(10, el.clientHeight);
    this.r = makeRenderer(this.canvas, w, h, true); this.size = [w, h]; this.env = studioEnv(this.r);
    this.cam = new THREE.PerspectiveCamera(34, w / h, 0.05, 60); this.ray = new THREE.Raycaster();
    this.rooms = {}; this.people = {}; this.state([]); this.loop = this.loop.bind(this); this.on = false; this.last = 0;
    this.canvas.addEventListener('click', (e) => this.tap(e));
  }
  room(o) {
    const key = o.shop + (o.press ? '+p' : '');
    if (this.rooms[key]) return this.rooms[key];
    const scene = new THREE.Scene(); scene.environment = this.env; scene.environmentIntensity = 0.45;
    const R = { scene, g: new THREE.Group(), objs: {}, o };
    R.pick = (obj, k, v, sd) => obj.traverse((m) => { if (m.isMesh || m.isSprite) m.userData.pick = { k, v, s: sd || '' }; });
    R.obj = (k, v, grp, meshes) => { R.objs[k + ':' + v] = { g: grp, meshes, y0: grp.position.y }; addHulls(meshes, 0.008); };
    R.shadow = (l, e) => { l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; Object.assign(l.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 0.3, far: 12 }); };
    scene.add(R.g);
    ROOMS[o.shop](R, o); /* sets R.who (where and how the customer sits), R.cam, R.lights */
    R.lights();
    /* massage hands (the masseuse), the tattoo decal and machine */
    if (o.shop === 'mas') {
      const ms = gloss(0xb57a4c, 0.5, 0.25), un = gloss(0x7a1e2b, 0.6, 0.15);
      R.mh = [-1, 1].map((sd) => {
        const gh = new THREE.Group(); hand(gh, ms, sd, () => {}); gh.visible = false; scene.add(gh);
        mesh(tcap(0.04, 0.036, 0.13), ms, gh).rotation.x = Math.PI; const sl = mesh(tcap(0.05, 0.047, 0.07), un, gh); sl.rotation.x = Math.PI; sl.position.y = 0.11;
        return gh;
      });
    }
    if (o.shop === 'tat') {
      R.decal = [0, 1].map(() => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, toneMapped: false })); sp.renderOrder = 9; sp.visible = false; scene.add(sp); return sp; });
      const m = new THREE.Group(); m.visible = false; scene.add(m); R.mach = m;
      mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 12), gloss(0x3a3a40, 0.3, 0.6), m).position.y = 0.06;
      mesh(new THREE.CylinderGeometry(0.004, 0.002, 0.05, 6), new THREE.MeshStandardMaterial({ color: 0xc9d2d8, metalness: 0.85, roughness: 0.25 }), m).position.y = -0.02;
    }
    this.rooms[key] = R; return R;
  }
  who(o, R) {
    const key = o.shop + JSON.stringify(o.c);
    if (this.people[key]) return this.people[key];
    const p = person(o.c, R.who.outfit); pose(p, R.who.pose);
    p.rotation.set(...R.who.rot); p.position.set(...R.who.pos); p.updateMatrixWorld(true);
    /* zones: tap targets, outlines and, for small parts, a bigger invisible target */
    const Z = p.userData.Z, zl = o.zones || [], ZM = {};
    Object.keys(Z).forEach((key2) => {
      const base = key2.replace(/[LR]$/, ''), sd = key2.length > base.length ? key2.slice(-1) : '';
      let z = base; if (zl.indexOf(z) < 0) z = base === 'knee' && zl.indexOf('leg') >= 0 ? 'leg' : '';
      if (!z) return;
      const ms = base === 'head' ? Z[key2].filter((m) => { m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere.radius > 0.42 && !(m.material && m.material.isMeshBasicMaterial); }) : Z[key2];
      ms.forEach((m) => { m.userData.pick = { k: 'z', v: z, s: sd, pri: PRI[base] || 1 }; });
      Z[key2].forEach((m) => { if (!m.userData.pick) m.userData.pick = { k: 'z', v: z, s: sd, pri: PRI[base] || 1 }; });
      (ZM[z + sd] = ZM[z + sd] || []).push(...ms);
      addHulls(ms, base === 'head' ? 0.02 : 0.017);
    });
    const J = p.userData.J, inv = once('invis', () => new THREE.MeshBasicMaterial({ visible: false }));
    const proxy = (z, sd, joint, r, off) => { if (zl.indexOf(z) < 0) return; const m = new THREE.Mesh(ball(r, 10, 8), inv); m.position.copy(off); m.userData.pick = { k: 'z', v: z, s: sd, pri: PRI[z] }; J[joint].add(m); };
    ['L', 'R'].forEach((sd) => {
      proxy('hand', sd, 'wrist' + sd, 0.072, V3(0, -0.06, 0)); proxy('foot', sd, 'ankle' + sd, 0.095, V3(0, -0.04, 0.05)); proxy('knee', sd, 'knee' + sd, 0.085, V3(0, 0, 0));
    });
    proxy('neck', '', 'neck', 0.085, V3(0, 0.05, 0));
    p.userData.ZM = ZM; this.people[key] = p;
    /* keep a few customers ready, free the oldest ones (phones have little memory) */
    const keys = Object.keys(this.people);
    if (keys.length > 6) keys.slice(0, keys.length - 6).forEach((k) => { const q = this.people[k]; if (q === this.p || q === p) return; delete this.people[k]; freePerson(q); });
    return p;
  }
  show(o) {
    if (this.canvas.parentNode !== this.el) this.el.appendChild(this.canvas);
    this.o = o; const R = this.room(o), p = this.who(o, R);
    if (this.R !== R || this.p !== p) {
      if (this.p && this.p.parent) this.p.parent.remove(this.p);
      R.g.add(p); p.updateMatrixWorld(true); this.R = R; this.p = p; this.fly = null; this.go = null; this.f = {};
      p.userData.mood = 'wait'; p.userData.mt = 0; setMood(p.userData.cust, o.mood || 'wait');
      Object.values(R.objs).forEach((ob) => { ob.g.visible = true; ob.g.position.y = ob.y0; ob.g.scale.setScalar(ob.s0 || ob.g.scale.x); });
      if (R.flyFrom) { R.flyFrom.g.position.copy(R.flyFrom.p); R.flyFrom.g.scale.setScalar(R.flyFrom.s); R.flyFrom = null; }
      this.framed = '';
    }
    this.safe = o.safe || { top: 0, bottom: 0 };
    this.resize(true); this.start();
  }
  frame() {
    const c = this.R.cam, cam = this.cam, [W, H] = this.size, top = 1 - 2 * Math.min(0.45, (this.safe.top + 8) / H), bot = -1 + 2 * Math.min(0.3, (this.safe.bottom + 6) / H);
    cam.fov = c.fov; cam.aspect = W / H; cam.updateProjectionMatrix();
    const [a, b] = c.box, pts = []; for (let i = 0; i < 8; i++) pts.push(V3(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z));
    const dir = c.dir.clone().normalize(), tgt = a.clone().add(b).multiplyScalar(0.5);
    const at = (D) => { cam.position.copy(tgt).addScaledVector(dir, D); cam.lookAt(tgt); cam.updateMatrixWorld(); };
    const box = () => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; pts.forEach((p) => { const v = p.clone().project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }); return [x0, x1, y0, y1]; };
    const yc = (top + bot) / 2, hh = (top - bot) / 2;
    let D = 4;
    for (let pass = 0; pass < 4; pass++) {
      let lo = 0.5, hi = 30;
      for (let it = 0; it < 28; it++) { D = (lo + hi) / 2; at(D); const [x0, x1, y0, y1] = box(); if (Math.max(x1 - x0, 0) <= 1.9 && (y1 - y0) <= 2 * hh) hi = D; else lo = D; }
      D = hi; at(D);
      /* centre the box in the free area: move the target along the camera's right and up */
      const right = V3(1, 0, 0).applyQuaternion(cam.quaternion), up = V3(0, 1, 0).applyQuaternion(cam.quaternion);
      const [x0, x1, y0, y1] = box(), mx = (x0 + x1) / 2, my = (y0 + y1) / 2 - yc;
      const k = D * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      tgt.addScaledVector(right, mx * k * cam.aspect).addScaledVector(up, my * k);
    }
    at(D);
  }
  resize(force) {
    const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight), key = w + 'x' + h + ':' + this.safe.top + ':' + this.safe.bottom + ':' + (this.R && this.R.o.shop);
    if (w !== this.size[0] || h !== this.size[1]) { this.size = [w, h]; this.r.setSize(w, h, true); }
    if (this.R && (force || key !== this.framed)) { if (key !== this.framed) { this.frame(); this.framed = key; } }
  }
  /* [[kind, id, side|null, 'sel'|'good'|'bad'], ...] */
  state(list) {
    this.st = list || [];
    if (!this.R) return;
    const R = this.R, p = this.p;
    Object.values(R.objs).forEach((ob) => { showHulls(ob.meshes, null); ob.lift = 0; });
    if (p) Object.values(p.userData.ZM).forEach((ms) => showHulls(ms, null));
    this.st.forEach(([k, id, sd, st]) => {
      if (k === 'z') { if (!p) return; const ZM = p.userData.ZM; const keys = sd === null || sd === undefined ? [id, id + 'L', id + 'R'] : [id + sd]; keys.forEach((kk) => { if (ZM[kk]) showHulls(ZM[kk], st); }); }
      else { const ob = R.objs[k + ':' + id]; if (!ob) return; showHulls(ob.meshes, st); ob.lift = st === 'sel' ? 0.03 : 0; }
    });
  }
  fx(f) { this.f = f || {}; }
  serve(shop) {
    this.go = { t0: performance.now(), shop };
    if (shop === 'pha' && this.f.prod) { const ob = this.R.objs['prod:' + this.f.prod]; if (ob) { this.R.flyFrom = { g: ob.g, p: ob.g.position.clone(), s: ob.g.scale.x }; this.fly = { ob, a: ob.g.position.clone(), s: ob.g.scale.x, t0: performance.now() }; } }
  }
  mood(m) { if (!this.p) return; setMood(this.p.userData.cust, m); this.p.userData.mood = m; this.p.userData.mt = performance.now(); }
  anchor(k, id, sd) {
    if (!this.R || !this.p) return null;
    let w;
    if (k === 'z') w = zoneAt(this.p, id, sd || '');
    else if (k === 'head') w = this.p.userData.head.getWorldPosition(new THREE.Vector3()).add(V3(0, 0.26, 0));
    else { const ob = this.R.objs[k + ':' + id]; if (!ob) return null; w = ob.g.getWorldPosition(new THREE.Vector3()).add(V3(0, 0.12, 0)); }
    const v = w.clone().project(this.cam), [W, H] = this.size;
    const d = this.cam.position.distanceTo(w), px = H / (2 * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * d);
    return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, r: 0.09 * px, k: px };
  }
  tap(e) {
    if (!this.R || !this.o || !this.o.pick) return;
    const r = this.canvas.getBoundingClientRect(), v = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.cam); this.ray.camera = this.cam;
    const hits = this.ray.intersectObject(this.R.g, true).filter((h) => h.object.userData.pick);
    if (!hits.length) return;
    let best = null; hits.forEach((h) => { const pk = h.object.userData.pick, pri = pk.k === 'z' ? pk.pri || 1 : 6; if (!best || pri > best.pri + 0.5 || (Math.abs(pri - best.pri) < 0.5 && h.distance < best.d)) best = { pk, pri, d: h.distance }; });
    this.o.pick(best.pk.k, best.pk.v, best.pk.s);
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
    this.resize(false);
    const R = this.R, p = this.p, f = this.f || {}, go = this.go, gt = go ? (now - go.t0) / 1000 : 0;
    if (!R || !p) return;
    /* the customer breathes, blinks and reacts */
    const u = p.userData, cu = u.cust.userData, J = u.J;
    J.chest.scale.set(1 + 0.008 * Math.sin(now / 700), 1 + 0.012 * Math.sin(now / 700), 1 + 0.01 * Math.sin(now / 700));
    const closed = ((now / 1000) % (cu.blink || 3)) < 0.12;
    cu.eyes.forEach((e) => { e.scale.y = closed ? 0.12 : (u.mood === 'angry' ? 0.9 : 1.15); });
    const ms = u.mt ? (now - u.mt) / 1000 : 9, base = { mas: [0.5, 0], tat: [0.12, 0], pha: [0, 0] }[R.o.shop];
    J.head.rotation.x = base[0] + (u.mood === 'happy' ? 0.12 * Math.sin(ms * 9) * Math.max(0, 1 - ms / 1.2) : 0);
    J.head.rotation.y = 0.05 * Math.sin(now / 1500) + (u.mood === 'angry' ? 0.25 * Math.sin(ms * 22) * Math.max(0, 1 - ms / 0.9) : 0);
    J.head.rotation.z = 0.03 * Math.sin(now / 1100);
    /* objects lift when picked */
    Object.values(R.objs).forEach((ob) => { if (ob === (this.fly && this.fly.ob)) return; ob.g.position.y += (ob.y0 + (ob.lift || 0) - ob.g.position.y) * 0.3; });
    /* massage: the masseuse's hands on the chosen zone */
    if (R.mh) {
      const on = !!f.zone && f.shop === 'mas' && !!go && gt < 1.2;
      R.mh.forEach((h, i) => {
        h.visible = on; if (!on) return;
        const a = zoneAt(p, f.zone, f.side || ''), push = go && gt < 1.15 ? Math.abs(Math.sin(gt / 0.36 * Math.PI)) : 0;
        h.position.copy(a).add(V3((i ? 1 : -1) * 0.07, 0.1 - 0.04 * push, 0.04)); h.rotation.set(-1.35, (i ? -0.3 : 0.3), 0);
      });
    }
    /* tattoo: the design on the skin, then the ink */
    if (R.decal) {
      const on = !!(f.zone && f.design) && f.shop === 'tat';
      R.decal.forEach((d) => { d.visible = on; });
      R.mach.visible = on && !!go && gt < 1.3;
      if (on) {
        const a = zoneAt(p, f.zone, f.side || ''), toCam = this.cam.position.clone().sub(a).setLength(0.1);
        const ghost = svgCached(this.o.art.design(f.design, '#7E57C2'), 160), ink = svgCached(this.o.art.design(f.design, this.o.art.ink[f.ink] || '#222'), 160);
        if (R.decal[0].material.map !== ghost) { R.decal[0].material.map = ghost; R.decal[0].material.needsUpdate = true; }
        if (R.decal[1].material.map !== ink) { R.decal[1].material.map = ink; R.decal[1].material.needsUpdate = true; }
        R.decal.forEach((d) => { d.position.copy(a).add(toCam); d.scale.setScalar(0.15); });
        R.decal[0].material.opacity = 0.75; R.decal[1].material.opacity = f.inked ? Math.min(1, go ? gt / 1.1 : 1) : 0;
        if (go) { R.mach.position.copy(a).add(toCam).add(V3(0.05 + 0.004 * Math.sin(now / 9), 0.06, 0)); R.mach.rotation.set(0, 0, -0.6 + 0.05 * Math.sin(now / 13)); }
      }
    }
    /* pharmacy: the medicine flies to the customer */
    if (this.fly) {
      const k = Math.min(1, (now - this.fly.t0) / 550), e = 1 - (1 - k) * (1 - k), to = zoneAt(p, 'chest').add(V3(0, -0.1, 0.25));
      const g = this.fly.ob.g, par = g.parent; const tl = par.worldToLocal(to.clone());
      g.position.copy(this.fly.a).lerp(tl, e); g.position.y += 0.25 * Math.sin(Math.PI * k); g.scale.setScalar(this.fly.s * (1 - 0.3 * e));
      if (k >= 1) this.fly = null;
    }
    this.r.render(R.scene, this.cam);
  }
}
const svgCache = new Map();
function svgCached(svg, px) { if (!svgCache.has(svg)) svgCache.set(svg, svgTex(svg, px, px)); return svgCache.get(svg); }

const views = new Map();
const first = () => views.values().next().value;
/* draw the shop for o = {shop, c, zones, press, art, labels, safe, pick(kind, id, side)} in el */
BS3D.show = function (el, o) {
  if (!BS3D.ok) return false;
  let v = views.get(el); if (!v) { v = new BodyView(el); views.set(el, v); }
  v.show(o); return true;
};
BS3D.state = (list) => views.forEach((v) => v.state(list));
BS3D.fx = (f) => views.forEach((v) => v.fx(f));
BS3D.serve = (shop) => views.forEach((v) => v.serve(shop));
BS3D.mood = (m) => views.forEach((v) => v.mood(m));
BS3D.anchor = (k, id, sd) => { const v = first(); return v ? v.anchor(k, id, sd) : null; };
BS3D.stop = () => views.forEach((v) => v.stop());
BS3D.view = first; // tests only
export { person, pose, hand };
if (BS3D.ok) window.dispatchEvent(new Event('bs3d-ready'));
