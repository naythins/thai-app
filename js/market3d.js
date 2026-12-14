/* Chatuchak market stall in 3D: two rails of goods in front of a plank wall, under a striped awning.
   jungle.html keeps the rules (CK_*, ckPick, ckJudge); this module draws the stall and lays the tap buttons
   (one per slot, passed in `hits`) over the goods. API: see CLAUDE.md, "3D". */
import * as THREE from '../vendor/three/three.module.js';
import { gloss, mesh, makeRenderer, studioEnv } from './fs3d.js';

const CK3D = { ok: !!(window.FS3D && window.FS3D.ok) };
window.CK3D = CK3D;

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const K = {}, once = (k, f) => K[k] || (K[k] = f()); // shared geometries and materials
/* 8 slots, 4 per rail, in the same order as the 2D shelf (row by row) */
const SLOT_X = [-1.2, -0.4, 0.4, 1.2], ROW_Y = [2.46, 1.44], RAIL_Z = 0.26, GS = 1.22, PLATE = [0.78, 0.98], PLATE_DY = -0.47;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function rbox(w, h, d, b) {
  const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * b) / 2); return g;
}
const puff = (shape, depth, bev) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.75, bevelSegments: 4, curveSegments: 10 });
  g.translate(0, 0, -depth / 2); g.computeVertexNormals(); return g;
};
/* cloth keeps its colour readable: matte, a little sheen, no tone mapping on this view */
const clothCache = new Map();
function cloth(col) {
  if (!clothCache.has(col)) clothCache.set(col, new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setStyle(col), roughness: 0.82, metalness: 0, sheen: 0.12, sheenRoughness: 0.6, sheenColor: new THREE.Color(1, 1, 1), specularIntensity: 0.35, envMapIntensity: 0.1 }));
  return clothCache.get(col);
}
const wood = () => once('wood', () => gloss(0x9a6a3c, 0.55, 0.35));
const chrome = () => once('chrome', () => new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 0.9, roughness: 0.22 }));

/* ---------- hangers and hooks ---------- */
function hook(g, len = 0.05) {
  const geo = once('hookG', () => {
    const c = new THREE.CurvePath();
    c.add(new THREE.LineCurve3(V3(0, -0.07, 0), V3(0, 0.0, 0)));
    c.add(new THREE.CubicBezierCurve3(V3(0, 0, 0), V3(0, 0.055, 0), V3(0, 0.06, -0.06), V3(0, 0.01, -0.065)));
    return new THREE.TubeGeometry(c, 20, 0.008, 6, false);
  });
  const m = mesh(geo, chrome(), g); m.position.y = 0.0; m.scale.y = 1 + len; return m;
}
function hanger(g, clips) {
  hook(g);
  const geo = once(clips ? 'hangerC' : 'hangerS', () => {
    const p = clips ? [V3(-0.2, -0.075, 0), V3(0.2, -0.075, 0)] : [V3(-0.27, -0.125, 0), V3(0, -0.07, 0), V3(0.27, -0.125, 0), V3(-0.27, -0.125, 0)];
    const c = new THREE.CurvePath(); for (let i = 0; i < p.length - 1; i++) c.add(new THREE.LineCurve3(p[i], p[i + 1]));
    return new THREE.TubeGeometry(c, 24, 0.011, 6, false);
  });
  mesh(geo, wood(), g);
  if (clips) [-0.15, 0.15].forEach((x) => { mesh(once('clipG', () => rbox(0.035, 0.05, 0.05, 0.008)), chrome(), g).position.set(x, -0.1, 0); });
}

/* ---------- the goods (origin on the rail, hanging below) ---------- */
function shirt(g, col) {
  hanger(g, false);
  const geo = once('shirtG', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.1, 0); s.quadraticCurveTo(0, -0.08, 0.1, 0);
    s.lineTo(0.2, -0.025); s.lineTo(0.315, -0.13); s.lineTo(0.255, -0.235); s.lineTo(0.195, -0.19);
    s.lineTo(0.2, -0.58); s.quadraticCurveTo(0, -0.6, -0.2, -0.58);
    s.lineTo(-0.195, -0.19); s.lineTo(-0.255, -0.235); s.lineTo(-0.315, -0.13); s.lineTo(-0.2, -0.025); s.closePath();
    return puff(s, 0.03, 0.026);
  });
  mesh(geo, cloth(col), g).position.set(0, -0.085, 0.02);
  /* collar */
  const c = mesh(once('collarG', () => new THREE.TorusGeometry(0.1, 0.014, 8, 20, Math.PI).rotateZ(Math.PI)), cloth(col), g); c.position.set(0, -0.085, 0.05); c.scale.set(1, 0.78, 1);
  return [0.24, -0.62];
}
function pants(g, col) {
  hanger(g, true);
  const geo = once('pantsG', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.19, 0); s.lineTo(0.19, 0); s.lineTo(0.226, -0.61); s.lineTo(0.058, -0.61); s.lineTo(0.012, -0.24); s.quadraticCurveTo(0, -0.225, -0.012, -0.24); s.lineTo(-0.058, -0.61); s.lineTo(-0.226, -0.61); s.closePath();
    return puff(s, 0.028, 0.022);
  });
  mesh(geo, cloth(col), g).position.set(0, -0.11, 0.02);
  mesh(once('waistG', () => rbox(0.42, 0.055, 0.085, 0.018)), cloth(col), g).position.set(0, -0.125, 0.02);
  const seam = once('seam', () => gloss(0x000000, 0.8, 0, { transparent: true, opacity: 0.22 }));
  mesh(once('flyG', () => new THREE.BoxGeometry(0.006, 0.12, 0.004)), seam, g).position.set(0.01, -0.22, 0.068);
  [-0.13, 0.13].forEach((x) => { const c = mesh(once('creaseG', () => new THREE.BoxGeometry(0.005, 0.36, 0.004)), seam, g); c.position.set(x, -0.52, 0.066); c.rotation.z = x > 0 ? -0.05 : 0.05; });
  return [0.24, -0.68];
}
function hat(g, col, row) {
  hook(g, 0.6);
  const h = new THREE.Group(); h.position.set(0, -0.31, 0.06); h.rotation.x = row ? 0.02 : 0.32; g.add(h);
  const crown = once('crownG', () => new THREE.LatheGeometry([V3(0, 0.17, 0), V3(0.075, 0.165, 0), V3(0.128, 0.138, 0), V3(0.156, 0.085, 0), V3(0.166, 0.0, 0)].map((v) => new THREE.Vector2(v.x, v.y)), 32));
  const brim = once('brimG', () => new THREE.LatheGeometry([[0.162, 0.006], [0.24, -0.02], [0.3, -0.04], [0.305, -0.052], [0.24, -0.034], [0.16, -0.01], [0.162, 0.006]].map(([x, y]) => new THREE.Vector2(x, y)), 40));
  mesh(crown, cloth(col), h); mesh(brim, cloth(col), h);
  mesh(once('bandG', () => new THREE.CylinderGeometry(0.168, 0.168, 0.032, 32, 1, true)), once('band', () => gloss(0x3e2813, 0.6, 0.2, { side: THREE.DoubleSide })), h).position.y = 0.022;
  return [0.27, -0.46];
}
function bag(g, col) {
  hook(g, 0.3);
  const body = once('bagG', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.18, 0); s.lineTo(0.18, 0); s.lineTo(0.215, -0.34); s.quadraticCurveTo(0.215, -0.37, 0.185, -0.37); s.lineTo(-0.185, -0.37); s.quadraticCurveTo(-0.215, -0.37, -0.215, -0.34); s.closePath();
    return puff(s, 0.05, 0.02);
  });
  mesh(body, cloth(col), g).position.set(0, -0.2, 0.03);
  const hg = once('handleG', () => new THREE.TorusGeometry(0.09, 0.013, 8, 24, Math.PI));
  [-0.012, 0.072].forEach((z) => { mesh(hg, cloth(col), g).position.set(0, -0.2, z); });
  return [0.25, -0.6];
}
function shoes(g, col) {
  /* a pair of sneakers on a small wall shelf */
  mesh(once('ledgeG', () => rbox(0.64, 0.035, 0.3, 0.01)), wood(), g).position.set(0, -0.5, -0.02);
  [-0.22, 0.22].forEach((x) => { mesh(once('brkG', () => new THREE.BoxGeometry(0.025, 0.09, 0.16)), wood(), g).position.set(x, -0.56, -0.08); });
  const up = once('shoeG', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.02); s.lineTo(0, 0.1); s.quadraticCurveTo(0.008, 0.128, 0.05, 0.128); s.lineTo(0.1, 0.112);
    s.quadraticCurveTo(0.16, 0.088, 0.215, 0.062); s.quadraticCurveTo(0.27, 0.046, 0.27, 0.02); s.closePath();
    return puff(s, 0.06, 0.016);
  });
  const sole = once('soleG', () => rbox(0.29, 0.026, 0.096, 0.01)), white = once('soleM', () => gloss(0xf4f1ea, 0.5, 0.3));
  [[0.02, -0.07], [-0.05, 0.07]].forEach(([dx, dz], i) => {
    const s = new THREE.Group(); s.position.set(dx - 0.16, -0.48, dz); s.rotation.y = -0.5; s.scale.setScalar(1.18); g.add(s);
    mesh(up, cloth(col), s).position.set(0, 0.006, 0);
    mesh(sole, white, s).position.set(0.135, 0.013, 0);
    for (let k = 0; k < 3; k++) mesh(once('laceG', () => new THREE.BoxGeometry(0.008, 0.006, 0.06)), white, s).position.set(0.075 + k * 0.03, 0.128 - k * 0.012, 0);
  });
  return [0.27, -0.6];
}
const GOODS = { shirt, pants, hat, bag, shoes };

/* ---------- the stall ---------- */
function plankWall() {
  return canvasTex(512, 256, (c) => {
    for (let i = 0; i < 16; i++) {
      const l = 74 + ((i * 7) % 5) * 1.6; c.fillStyle = 'hsl(34,42%,' + l + '%)'; c.fillRect(i * 32, 0, 32, 256);
      c.fillStyle = 'rgba(90,55,25,.22)'; c.fillRect(i * 32, 0, 2, 256);
      c.fillStyle = 'rgba(90,55,25,.12)'; for (let k = 0; k < 4; k++) c.fillRect(i * 32 + 6 + ((i * 13 + k * 7) % 18), 20 + k * 60 + (i % 3) * 9, 2, 26);
    }
  });
}
function awningTex() {
  return canvasTex(512, 128, (c) => {
    for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#fff4cf' : '#e0402a'; c.fillRect(i * 32, 0, 32, 100); }
    for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#fff4cf' : '#e0402a'; c.beginPath(); c.arc(i * 32 + 16, 100, 16, 0, Math.PI); c.fill(); }
  });
}
function calcTex() {
  return canvasTex(128, 176, (c) => {
    c.fillStyle = '#3a3d42'; c.fillRect(0, 0, 128, 176); c.fillStyle = '#b9d4a4'; c.fillRect(12, 12, 104, 38);
    c.fillStyle = '#1d2a18'; c.font = 'bold 30px monospace'; c.textAlign = 'right'; c.fillText('150', 108, 42);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) { c.fillStyle = k === 3 ? '#e8833a' : '#dfe2e6'; c.fillRect(14 + k * 26, 62 + r * 27, 20, 20); }
  });
}
function tagTex(sz) {
  return canvasTex(96, 64, (c) => {
    c.fillStyle = '#3E2813'; c.beginPath(); c.roundRect(4, 6, 88, 52, 14); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 40px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(sz, 48, 34);
  });
}
const PLATES = { sel: ['#BFE3F5', '#1b6fa0'], good: ['#D7F3B0', '#3f8a1f'], bad: ['#F7C9C0', '#c0392b'] };
function plateTex(k) {
  return once('plate' + k, () => canvasTex(152, 176, (c) => {
    c.fillStyle = PLATES[k][0]; c.strokeStyle = PLATES[k][1]; c.lineWidth = 9; c.beginPath(); c.roundRect(6, 6, 140, 164, 20); c.fill(); c.stroke();
  }));
}
function stall(s) {
  const wall = mesh(new THREE.PlaneGeometry(4.4, 3.5), new THREE.MeshStandardMaterial({ map: plankWall(), roughness: 0.85 }), s, false); wall.position.set(0, 1.65, 0);
  const floor = mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshStandardMaterial({ color: 0x8e8a83, roughness: 0.9 }), s, false); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 1.6);
  ROW_Y.forEach((y) => {
    const r = mesh(new THREE.CylinderGeometry(0.022, 0.022, 3.5, 12).rotateZ(Math.PI / 2), chrome(), s); r.position.set(0, y, RAIL_Z);
    [-1.72, 1.72].forEach((x) => { mesh(new THREE.CylinderGeometry(0.016, 0.016, RAIL_Z, 8).rotateX(Math.PI / 2), chrome(), s).position.set(x, y, RAIL_Z / 2); });
  });
  [-2.02, 2.02].forEach((x) => { mesh(rbox(0.16, 3.4, 0.16, 0.03), wood(), s).position.set(x, 1.7, 1.0); });
  const aw = mesh(new THREE.PlaneGeometry(4.5, 1.25), new THREE.MeshStandardMaterial({ map: awningTex(), roughness: 0.7, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }), s, false);
  aw.position.set(0, 3.14, 0.56); aw.rotation.x = 1.1;
  const bulbs = [], bm = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffc860, emissiveIntensity: 1.6 }), bg = new THREE.SphereGeometry(0.035, 12, 8);
  const wire = new THREE.CatmullRomCurve3([...Array(9)].map((_, i) => { const x = -2 + i * 0.5; return V3(x, 2.84 - 0.06 * Math.sin(i * 1.7) ** 2, 1.06); }));
  mesh(new THREE.TubeGeometry(wire, 40, 0.005, 4, false), once('grey', () => gloss(0x3a3a3a, 0.6, 0.1)), s, false);
  for (let i = 0; i <= 12; i++) { const b = mesh(bg, bm.clone(), s, false); b.position.copy(wire.getPointAt(i / 12)).add(V3(0, -0.04, 0)); bulbs.push(b); }
  const counter = mesh(rbox(4.2, 0.5, 0.5, 0.04), wood(), s); counter.position.set(0, 0.25, 1.35);
  const calc = mesh(rbox(0.3, 0.035, 0.4, 0.012), [gloss(0x3a3d42, 0.4, 0.5), gloss(0x3a3d42, 0.4, 0.5)], s);
  calc.position.set(1.72, 0.52, 1.35); calc.rotation.y = -0.3;
  const face = mesh(new THREE.PlaneGeometry(0.26, 0.36), new THREE.MeshStandardMaterial({ map: calcTex(), roughness: 0.5 }), calc, false); face.rotation.x = -Math.PI / 2; face.position.y = 0.019;
  /* a little electric fan, as on every market counter */
  const fan = new THREE.Group(); fan.position.set(-1.76, 0.5, 1.32); fan.rotation.y = 0.55; fan.scale.setScalar(0.9); s.add(fan);
  const fb = gloss(0x7fc8c0, 0.35, 0.6);
  mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.05, 20), fb, fan).position.y = 0.025;
  mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 10), fb, fan).position.y = 0.2;
  const head = new THREE.Group(); head.position.set(0, 0.38, 0.02); fan.add(head);
  mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 28), chrome(), head);
  for (let k = 0; k < 3; k++) { const bl = mesh(new THREE.CircleGeometry(0.11, 14, 0, 0.9), gloss(0xffffff, 0.4, 0.4, { side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), head); bl.rotation.z = k * 2.09; bl.position.z = 0.01; }
  mesh(new THREE.SphereGeometry(0.035, 12, 8), fb, head).position.z = 0.02;
  return bulbs;
}

class MarketView {
  constructor(el) {
    this.el = el; this.canvas = document.createElement('canvas'); this.canvas.className = 'ck3dc'; el.appendChild(this.canvas);
    const w = Math.max(10, el.clientWidth), h = Math.max(10, el.clientHeight);
    this.r = makeRenderer(this.canvas, w, h, true); this.r.toneMapping = THREE.NoToneMapping;
    const s = this.scene = new THREE.Scene(); s.environment = studioEnv(this.r); s.environmentIntensity = 0.35;
    s.add(new THREE.HemisphereLight(0xffffff, 0xd9c9a8, 1.62));
    const key = new THREE.DirectionalLight(0xffffff, 1.75); key.position.set(-1.2, 4.2, 5.5); key.target.position.set(0, 1.4, 0); s.add(key.target);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.01;
    Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 3.2, bottom: -0.4, near: 1, far: 14 }); s.add(key);
    this.cam = new THREE.PerspectiveCamera(30, w / h, 0.5, 30); this.size = [w, h]; this.frame();
    this.bulbs = stall(s);
    this.goods = new THREE.Group(); s.add(this.goods);
    this.plates = []; this.slots = [];
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(PLATE[0], PLATE[1]), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false }));
      p.position.set(SLOT_X[i % 4], ROW_Y[i >> 2] + PLATE_DY, 0.012); p.visible = false; s.add(p); this.plates.push(p);
    }
    this.state = []; this.loop = this.loop.bind(this); this.on = false; this.last = 0;
  }
  frame() {
    const a = this.size[0] / this.size[1], f = THREE.MathUtils.degToRad(this.cam.fov / 2), hw = 1.72, hh = 1.38;
    const D = Math.max(hh / Math.tan(f), hw / (Math.tan(f) * a)) + 0.35;
    this.cam.aspect = a; this.cam.position.set(0, 1.78, D); this.cam.lookAt(0, 1.62, 0); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  show(o) {
    if (this.canvas.parentNode !== this.el) this.el.appendChild(this.canvas);
    const key = JSON.stringify(o.items);
    if (key !== this.key) {
      this.key = key; this.goods.clear(); this.slots = [];
      o.items.forEach((it, i) => {
        const g = new THREE.Group(); g.position.set(SLOT_X[i % 4], ROW_Y[i >> 2], RAIL_Z); g.scale.setScalar(GS); this.goods.add(g);
        const tag = (GOODS[it.t] || shirt)(g, it.col, i >> 2);
        if (it.sz) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: once('tag' + it.sz, () => tagTex(it.sz)), depthTest: false, transparent: true, toneMapped: false })); sp.scale.set(0.2, 0.134, 1); sp.position.set(tag[0], tag[1], 0.16); sp.renderOrder = 5; g.add(sp); }
        g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        this.slots.push({ g, ph: i * 1.7 });
      });
    }
    this.hits = o.hits; this.layout();
    this.state = []; this.setSel(o.sel); this.start();
  }
  /* the tap buttons sit over each slot (in % of the canvas) */
  layout() {
    if (!this.hits) return;
    const b = this.hits.children, v = new THREE.Vector3();
    for (let i = 0; i < b.length && i < 8; i++) {
      let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
        v.set(SLOT_X[i % 4] + sx * PLATE[0] / 2, ROW_Y[i >> 2] + PLATE_DY + sy * PLATE[1] / 2, RAIL_Z).project(this.cam);
        const x = (v.x + 1) / 2, y = (1 - v.y) / 2; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      });
      const st = b[i].style; st.left = (x0 * 100).toFixed(2) + '%'; st.top = (y0 * 100).toFixed(2) + '%'; st.width = ((x1 - x0) * 100).toFixed(2) + '%'; st.height = ((y1 - y0) * 100).toFixed(2) + '%';
    }
  }
  setSel(sel) { this.state = this.state.filter((s) => s[1] !== 'sel'); if (sel !== null && sel !== undefined && sel >= 0) this.state.push([sel, 'sel']); this.paint(); }
  mark(ans, sel) { this.state = []; if (ans >= 0) this.state.push([ans, 'good']); if (sel !== null && sel !== undefined && sel >= 0 && sel !== ans) this.state.push([sel, 'bad']); this.paint(); this.start(); }
  paint() {
    this.plates.forEach((p) => { p.visible = false; });
    this.state.forEach(([i, k]) => { const p = this.plates[i]; if (!p) return; p.material.map = plateTex(k); p.material.needsUpdate = true; p.visible = true; });
  }
  resize() {
    const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight);
    if (w !== this.size[0] || h !== this.size[1]) { this.size = [w, h]; this.r.setSize(w, h, true); this.frame(); this.layout(); }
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
    const on = {}; this.state.forEach(([i, k]) => { on[i] = k; });
    this.slots.forEach((s, i) => {
      const k = on[i], amp = k === 'sel' ? 0.07 : k === 'good' ? 0.05 : 0.018;
      s.g.rotation.z = amp * Math.sin(now / (k ? 260 : 900) + s.ph);
      s.g.scale.setScalar(GS * (k === 'sel' ? 1.05 : 1));
      s.g.position.z += ((k === 'sel' || k === 'good' ? RAIL_Z + 0.08 : RAIL_Z) - s.g.position.z) * 0.25;
    });
    this.bulbs.forEach((b, i) => { b.material.emissiveIntensity = 1.3 + 0.5 * Math.sin(now / 420 + i * 1.3); });
    this.r.render(this.scene, this.cam);
  }
}

const views = new Map();
/* draw the stall in el: o = {items: [{t, col, sz}] x8, sel, hits}; hits holds one button per slot */
CK3D.show = function (el, o) {
  if (!CK3D.ok) return false;
  let v = views.get(el); if (!v) { v = new MarketView(el); views.set(el, v); }
  v.show(o); return true;
};
CK3D.mark = (ans, sel) => views.forEach((v) => v.mark(ans, sel));
CK3D.stop = () => views.forEach((v) => v.stop());
CK3D.view = () => views.values().next().value; // tests only
if (CK3D.ok) window.dispatchEvent(new Event('ck3d-ready'));
