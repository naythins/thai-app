/* Shared look for the 3D scenes: surfaces with relief, night/evening light, wet floors, steam, rain, glow, depth of field.
   Everything is generated in code (no image files), so it works offline. Used by stand3d.
   API: see CLAUDE.md, "Look (js/fx3d.js)". */
import * as THREE from '../vendor/three/three.module.js';

const cache = new Map(), once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------- noise that tiles ---------- */
function h2(x, y, s) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/* u, v in 0..1; px, py = lattice cells per side */
function noise(u, v, px, py = px, s = 1) {
  const x = u * px, y = v * py, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const w = (i, p) => ((i % p) + p) % p, a = h2(w(xi, px), w(yi, py), s), b = h2(w(xi + 1, px), w(yi, py), s), c = h2(w(xi, px), w(yi + 1, py), s), d = h2(w(xi + 1, px), w(yi + 1, py), s);
  return mix(mix(a, b, sx), mix(c, d, sx), sy);
}
function fbm(u, v, px, py = px, oct = 4, s = 1) { let r = 0, a = 0.5, n = 0; for (let i = 0; i < oct; i++) { r += a * noise(u, v, px << i, py << i, s + i); n += a; a *= 0.5; } return r / n; }

/* ---------- surfaces: colour + relief + roughness from one function ---------- */
/* fn(u, v) returns [r, g, b (sRGB 0..1), height 0..1, roughness 0..1] */
function texSet(key, size, fn, relief = 3) {
  return once('tex:' + key, () => {
    const W = size, H = size, col = new Uint8Array(W * H * 4), rough = new Uint8Array(W * H * 4), nor = new Uint8Array(W * H * 4), ht = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = fn((x + 0.5) / W, (y + 0.5) / H), i = y * W + x, k = i * 4;
      col[k] = clamp(p[0]) * 255; col[k + 1] = clamp(p[1]) * 255; col[k + 2] = clamp(p[2]) * 255; col[k + 3] = 255;
      ht[i] = p[3]; rough[k + 1] = clamp(p[4]) * 255; rough[k + 3] = 255;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const at = (a, b) => ht[((b + H) % H) * W + ((a + W) % W)], dx = (at(x - 1, y) - at(x + 1, y)) * relief, dy = (at(x, y - 1) - at(x, y + 1)) * relief, l = 1 / Math.hypot(dx, dy, 1), k = (y * W + x) * 4;
      nor[k] = (dx * l * 0.5 + 0.5) * 255; nor[k + 1] = (dy * l * 0.5 + 0.5) * 255; nor[k + 2] = (l * 0.5 + 0.5) * 255; nor[k + 3] = 255;
    }
    const mk = (d, srgb) => { const t = new THREE.DataTexture(d, W, H); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    return { map: mk(col, true), normalMap: mk(nor), roughnessMap: mk(rough) };
  });
}
const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f], blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/* boards run along v; n boards across u */
function boards(u, v, n, s) { const b = Math.floor(u * n), f = u * n - b, sh = h2(b, 3, s), cut = Math.abs(((v + sh) % 1) - 0.5), seam = Math.min(step(0, 0.045, f), step(0, 0.045, 1 - f)) * step(0, 0.004, cut), piece = b * 2 + (((v + sh) % 1) > 0.5 ? 1 : 0); return { b: piece, f, seam }; }
const SURF = {
  /* worn boards with grain and knots */
  planks: (o) => (u, v) => {
    const n = o.n || 6, B = boards(u, v, n, o.seed || 1), tone = 0.72 + 0.5 * h2(B.b, 9, o.seed || 1);
    const warp = fbm(u, v, 6, 3, 3, B.b + 5) * 0.5, grain = noise(u + warp * 0.03, v, n * 22, 4, B.b + 11), fine = noise(u, v, 128, 8, 3), ring = 0.5 + 0.5 * Math.sin((B.f * 3 + warp * 7 + B.b) * 6.28);
    const g = 0.45 * grain + 0.37 * fine + 0.18 * ring, dirt = fbm(u, v, 4, 4, 4, 21), c = shade(hex(o.color || 0x9a5f34), tone * (0.72 + 0.42 * g) * (0.82 + 0.3 * dirt));
    return [...shade(c, 0.25 + 0.75 * B.seam), B.seam * (0.7 + 0.3 * g), clamp((o.rough || 0.62) + (0.5 - g) * 0.25 + (1 - B.seam) * 0.3)];
  },
  /* painted boards, paint flaking off */
  peeling: (o) => (u, v) => {
    const n = o.n || 7, B = boards(u, v, n, o.seed || 2), w = shade(hex(o.under || 0x6b4226), 0.6 + 0.6 * noise(u, v, n * 16, 4, 7)), m = fbm(u, v, 5, 9, 5, 31) + 0.16 * (1 - B.seam), edge = o.wear === undefined ? 0.56 : o.wear, bare = step(edge, edge + 0.025, m), lip = step(edge - 0.05, edge, m) * (1 - bare);
    const p = shade(hex(o.color || 0x2f9c8c), (0.86 + 0.22 * h2(B.b, 1, 4)) * (0.88 + 0.2 * fbm(u, v, 8, 8, 3, 3)) * (1 + 0.12 * lip)), c = blend(p, w, bare);
    return [...shade(c, 0.3 + 0.7 * B.seam), B.seam * (bare ? 0.55 : 0.85 + 0.15 * lip), mix(0.5, 0.88, bare)];
  },
  /* stained plaster / concrete with hairline cracks */
  plaster: (o) => (u, v) => {
    const a = fbm(u, v, 4, 4, 5, 41), b = fbm(u, v, 24, 24, 3, 42), cr = Math.abs(fbm(u, v, 5, 5, 4, 43) - 0.5), crack = 1 - step(0, 0.008, cr) * 1, stain = step(0.5, 0.85, fbm(u, v, 14, 2, 4, 44)), t = (0.78 + 0.36 * a) * (0.94 + 0.12 * b) * (1 - 0.28 * stain) * (1 - 0.25 * crack);
    return [...shade(hex(o.color || 0xb9ac97), t), 0.5 * a + 0.4 * b - 0.3 * crack, 0.82 + 0.12 * b];
  },
  /* asphalt; roughness drops where water stands */
  asphalt: (o) => (u, v) => {
    const g = noise(u, v, 128, 128, 51), m = fbm(u, v, 5, 5, 5, 52), wet = step(0.46, 0.62, fbm(u, v, 3, 3, 4, 53)) * (o.wet === undefined ? 1 : o.wet), t = (0.75 + 0.5 * g) * (0.8 + 0.4 * m) * (1 - 0.45 * wet);
    return [...shade(hex(o.color || 0x3b3d42), t), mix(g * 0.6 + 0.2 * m, 0.25, wet), mix(0.9, 0.07, wet)];
  },
  /* paving slabs or floor tiles, n x n, with grout */
  tiles: (o) => (u, v) => {
    const n = o.n || 4, x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, w = o.grout || 0.03, e = Math.min(step(0, w, fx), step(0, w, 1 - fx), step(0, w, fy), step(0, w, 1 - fy)), d = fbm(u, v, 6, 6, 5, 61), c = o.color2 && (i + j) % 2 ? hex(o.color2) : hex(o.color || 0x8c8a84), wet = step(0.5, 0.66, fbm(u, v, 3, 3, 4, 63)) * (o.wet || 0);
    return [...shade(blend(hex(o.line || 0x3a352f), shade(c, (0.88 + 0.2 * h2(i, j, 62)) * (0.8 + 0.36 * d)), e), 1 - 0.35 * wet), e * (0.9 + 0.1 * d), mix(mix(0.9, (o.rough || 0.45) + 0.25 * d, e), 0.08, wet)];
  },
  /* corrugated metal with rust; ribs run along v */
  metal: (o) => (u, v) => {
    const n = o.n || 14, r = 0.5 + 0.5 * Math.cos(u * n * 6.2832), ru = step(0.5, 0.68, fbm(u, v, 6, 4, 5, 71) + 0.06 * (1 - r)), c = blend(shade(hex(o.color || 0x7c8a90), 0.8 + 0.3 * fbm(u, v, 10, 10, 3, 72)), shade([0.48, 0.24, 0.11], 0.7 + 0.6 * noise(u, v, 64, 64, 73)), ru * (o.rust === undefined ? 0.85 : o.rust));
    return [...shade(c, 0.62 + 0.42 * r), r, mix(0.38, 0.9, ru)];
  },
  brick: (o) => (u, v) => {
    const ny = o.n || 12, nx = ny / 2, y = v * ny, j = Math.floor(y), x = u * nx + (j % 2) * 0.5, i = Math.floor(x) % nx, fx = x - Math.floor(x), fy = y - j, e = Math.min(step(0, 0.04, fx), step(0, 0.04, 1 - fx), step(0, 0.09, fy), step(0, 0.09, 1 - fy)), d = fbm(u, v, 16, 16, 4, 81);
    return [...blend([0.33, 0.29, 0.26], shade(hex(o.color || 0x8a4632), (0.7 + 0.55 * h2(i, j, 82)) * (0.75 + 0.45 * d)), e), e * (0.8 + 0.2 * d), 0.85];
  },
  /* woven cloth */
  cloth: (o) => (u, v) => {
    const n = o.n || 48, a = Math.sin(u * n * 6.2832), b = Math.sin(v * n * 6.2832), ov = (Math.floor(u * n * 2) + Math.floor(v * n * 2)) % 2, h = ov ? Math.abs(a) : Math.abs(b), d = fbm(u, v, 5, 5, 4, 91);
    return [...shade(hex(o.color || 0xffffff), (0.84 + 0.16 * h) * (0.86 + 0.24 * d)), h * 0.6 + d * 0.4, 0.9];
  },
  grass: (o) => (u, v) => { const a = fbm(u, v, 6, 6, 4, 95), b = noise(u, v, 96, 96, 96), c = blend(hex(o.color || 0x4d8a34), hex(o.color2 || 0x9a8a4c), step(0.52, 0.75, a)); return [...shade(c, 0.6 + 0.65 * b), b, 0.95]; },
};
/* surf('planks', {color, n, seed, size, relief, repeat: [x, y], ...}, extra material params): a lit material with relief */
function surf(kind, o = {}, extra = {}) {
  const { repeat, size = 256, relief = 3.5, bump = 1, ...rest } = o, set = texSet(kind + JSON.stringify(rest) + size + relief, size, SURF[kind](rest), relief), t = {};
  for (const k in set) { t[k] = set[k]; if (repeat) { t[k] = set[k].clone(); t[k].repeat.set(repeat[0], repeat[1]); t[k].needsUpdate = true; } }
  return new THREE.MeshStandardMaterial(Object.assign({ ...t, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(bump, bump) }, extra));
}
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/* ---------- light tricks on any lit material ---------- */
function patch(mat, key, fn) { const old = mat.onBeforeCompile, ok = mat.customProgramCacheKey ? mat.customProgramCacheKey() : ''; mat.onBeforeCompile = (s, r) => { if (old) old(s, r); fn(s); }; mat.customProgramCacheKey = () => ok + '|' + key; return mat; }
/* rim: a thin line of light on the silhouette */
function rim(mat, color = 0xffd9a8, power = 3, amount = 0.6) {
  const c = new THREE.Color(color).multiplyScalar(amount);
  return patch(mat, 'rim', (s) => { s.uniforms.uRim = { value: c }; s.uniforms.uRimP = { value: power }; s.fragmentShader = 'uniform vec3 uRim; uniform float uRimP;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += uRim * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), uRimP) * (0.35 + 0.65 * smoothstep(-0.2, 0.8, normal.y));'); });
}
/* glowThrough: paper, cloth or a leaf lit from behind (its own colour map tints the light) */
function glowThrough(mat, color = 0xffa040, amount = 1) { mat.emissive = new THREE.Color(color); mat.emissiveIntensity = amount; if (mat.map) mat.emissiveMap = mat.map; return mat; }
/* interior: a lit room with depth behind a flat window (box projection). Put it on a PlaneGeometry(w, h). */
function interior(o = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uWall: { value: new THREE.Color(o.wall || 0xd98a45) }, uBack: { value: new THREE.Color(o.back || 0xf0b060) }, uFloor: { value: new THREE.Color(o.floor || 0x4a2a18) }, uDepth: { value: o.depth || 1 }, uAsp: { value: o.aspect || 1 }, uLit: { value: o.lit === undefined ? 1.4 : o.lit }, uSeed: { value: o.seed || 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vD; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vec3 d = w.xyz - cameraPosition; vD = vec3(dot(d, normalize(modelMatrix[0].xyz)), dot(d, normalize(modelMatrix[1].xyz)), dot(d, normalize(modelMatrix[2].xyz))); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vD; uniform vec3 uWall, uBack, uFloor; uniform float uDepth, uAsp, uLit, uSeed;
      void main(){ vec3 p = vec3((vUv - 0.5) * vec2(uAsp, 1.0), 0.0), d = normalize(vD); d.z = min(d.z, -1e-3);
        vec3 b = vec3(uAsp * 0.5, 0.5, uDepth); float tx = (sign(d.x) * b.x - p.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), ty = (sign(d.y) * b.y - p.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y), tz = -b.z / d.z, t = min(tz, min(tx, ty));
        vec3 q = p + d * t; vec3 c; if (t == tz) { c = uBack; vec2 sq = vec2((q.x / uAsp + 0.5) * 11.0, (q.y + 0.5) * 5.0), sc = floor(sq), sf = fract(sq); float hs = fract(sin(dot(sc, vec2(12.98, 78.23)) + uSeed * 7.0) * 43758.5); if (sq.y > 1.2 && sq.y < 4.3) { vec3 pc = 0.5 + 0.45 * cos(6.283 * (hs + vec3(0.0, 0.33, 0.6))); c = mix(c * 0.55, pc, step(0.12, sf.x) * step(sf.x, 0.9) * step(sf.y, 0.45 + 0.4 * hs) * step(0.1, sf.y) * 0.85); if (sf.y < 0.1) c = uFloor * 1.4; } float f = smoothstep(0.02, 0.0, abs(abs(q.x + 0.12 * sin(uSeed)) - 0.13 * uAsp) - 0.07 * uAsp) * step(q.y, 0.12); c = mix(c, uFloor, f * 0.75); } else if (t == tx) c = uWall; else c = d.y < 0.0 ? uFloor : uWall * 0.8;
        float l = 0.35 + 0.9 / (1.0 + 5.0 * dot(q - vec3(0.0, 0.32, -uDepth * 0.55), q - vec3(0.0, 0.32, -uDepth * 0.55)));
        gl_FragColor = vec4(c * l * uLit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
/* neon sign: glowing tubes on a transparent plane. lines = [{t, font, color, x, y}] in canvas pixels. power > 1 feeds the bloom. */
function neon(w, h, lines, pw, ph, power = 3) {
  const tex = canvasTex(w, h, (c) => {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = c.lineCap = 'round';
    lines.forEach((l) => { c.font = l.font; c.strokeStyle = c.fillStyle = l.color; const go = (lw) => { c.lineWidth = lw; if (l.draw) l.draw(c); else c.strokeText(l.t, l.x, l.y); }; c.shadowColor = l.color; c.shadowBlur = 14; c.globalAlpha = 0.5; go(l.lw || 7); c.globalAlpha = 1; c.shadowBlur = 0; go(l.lw || 7); c.strokeStyle = 'rgba(255,255,255,.8)'; go((l.lw || 7) * 0.35); });
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: new THREE.Color(power, power, power) })); m.userData.power = power; return m;
}

/* ---------- sky ---------- */
const SKIES = {
  morning: { top: 0x3f8fd0, mid: 0xa8d8ee, low: 0xffe6c4, sun: 0xfff0cc, dir: [-0.5, 0.42, -1], glow: 0.9, cloud: 0xffffff },
  noon: { top: 0x1f78c8, mid: 0x74bfe8, low: 0xd8eef4, sun: 0xffffff, dir: [0.3, 0.9, -1], glow: 0.6, cloud: 0xffffff },
  evening: { top: 0x34265e, mid: 0xc4506a, low: 0xffb35a, sun: 0xffd890, dir: [0.35, 0.09, -1], glow: 2.0, cloud: 0xff8f7a },
  night: { top: 0x070a1c, mid: 0x15224a, low: 0x4a2f62, sun: 0xbfd4ff, dir: [-0.4, 0.5, -1], glow: 0.25, cloud: 0x2a2f5a },
};
function sky(name, r = 60) {
  const s = SKIES[name] || SKIES.evening, c = (h) => ({ value: new THREE.Color(h) });
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: c(s.top), b: c(s.mid), d: c(s.low), sun: c(s.sun), cl: c(s.cloud), dir: { value: new THREE.Vector3(...s.dir).normalize() }, glow: { value: s.glow }, uT: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 a, b, d, sun, cl, dir; uniform float glow, uT;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ vec3 p = normalize(vP); float y = max(p.y, 0.0); vec3 c = mix(d, b, smoothstep(0.0, 0.2, y)); c = mix(c, a, smoothstep(0.12, 0.65, y));
        float s = max(dot(p, dir), 0.0); c += sun * glow * (0.35 * pow(s, 8.0) + 0.5 * pow(s, 60.0)) + sun * (glow > 0.5 ? 6.0 : 1.5) * smoothstep(0.9988, 0.9993, s);
        vec2 q = vec2(atan(p.x, -p.z) * 3.0 + uT * 0.004, y * 11.0); float k = 0.5 * n(q * 1.3) + 0.3 * n(q * 2.9 + 7.0) + 0.2 * n(q * 6.1); c = mix(c, cl * (0.75 + 0.7 * pow(s, 4.0)), smoothstep(0.5, 0.78, k) * 0.7 * smoothstep(0.02, 0.12, y) * smoothstep(0.85, 0.35, y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  m.frustumCulled = false; m.renderOrder = -10; m.userData.tick = (t) => { m.material.uniforms.uT.value = t; }; return m;
}

/* ---------- particles (all moved in the vertex shader) ---------- */
function points(n, box, frag, vert, uniforms, blending) {
  const p = new Float32Array(n * 3), k = new Float32Array(n); for (let i = 0; i < n; i++) { p[i * 3] = h2(i, 1, 7) - 0.5; p[i * 3 + 1] = h2(i, 2, 7); p[i * 3 + 2] = h2(i, 3, 7) - 0.5; k[i] = h2(i, 4, 7); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: blending || THREE.NormalBlending, uniforms: Object.assign({ uT: { value: 0 }, uB: { value: new THREE.Vector3(...box) }, uPx: { value: 800 } }, uniforms),
    vertexShader: 'attribute float k; uniform float uT, uPx; uniform vec3 uB; varying float vA, vK;\n' + vert, fragmentShader: 'varying float vA, vK; uniform vec3 uC;\nvoid main(){ ' + frag + ' }' }));
  m.frustumCulled = false; m.onBeforeRender = (r, s, c) => { m.material.uniforms.uPx.value = r.getDrawingBufferSize(new THREE.Vector2()).y * c.projectionMatrix.elements[5] * 0.5; }; m.userData.tick = (t) => { m.material.uniforms.uT.value = t; }; return m;
}
const SOFT = 'float d = length(gl_PointCoord - 0.5); float s = smoothstep(0.5, 0.0, d);';
/* steam rising from the group's origin: size = width, h = height reached (world units) */
function steam(o = {}) {
  return points(o.n || 22, [o.size || 0.3, o.h || 1, o.size || 0.3], SOFT + ' gl_FragColor = vec4(uC, s * s * vA);',
    'uniform float uS, uA; void main(){ float t = fract(k + uT * uS); vec3 q = position * uB; q.x *= 0.5 + t; q.z *= 0.5 + t; q.y = t * uB.y; q.x += sin(t * 5.0 + k * 20.0) * uB.x * 0.35 * t; vK = k; vA = uA * smoothstep(0.0, 0.15, t) * (1.0 - t) * (1.0 - t); vec4 m = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = uB.x * (0.8 + 2.4 * t) * uPx / -m.z; }',
    { uC: { value: new THREE.Color(o.color || 0xffffff) }, uS: { value: o.speed || 0.22 }, uA: { value: o.alpha || 0.2 } });
}
/* dust or fireflies floating in a box (centred in x/z, from y = 0 up) */
function dust(box, o = {}) {
  return points(o.n || 60, box, SOFT + ' gl_FragColor = vec4(uC * 1.6, s * vA);',
    'uniform float uZ; void main(){ vec3 q = position * uB; q.x += sin(uT * 0.25 + k * 40.0) * 0.12 * uB.x * 0.3; q.y = mod(q.y + uT * 0.02 * uB.y * (0.4 + k), uB.y); q.z += cos(uT * 0.2 + k * 30.0) * 0.05 * uB.z; vK = k; vA = 0.25 + 0.35 * sin(uT * (0.5 + k) + k * 50.0); vec4 m = modelViewMatrix * vec4(q, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = max(1.5, uZ * (0.5 + k) * uPx / -m.z); }',
    { uC: { value: new THREE.Color(o.color || 0xffdca0) }, uZ: { value: o.size || 0.02 } }, THREE.AdditiveBlending);
}
/* rain in a box (centred in x/z, y = 0 to box[1]) */
function rain(box, o = {}) {
  const n = o.n || 260, p = new Float32Array(n * 6), k = new Float32Array(n * 2); for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { p.set([h2(i, 1, 3) - 0.5, h2(i, 2, 3), h2(i, 3, 3) - 0.5], i * 6 + j * 3); k[i * 2 + j] = j; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 1));
  const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uB: { value: new THREE.Vector3(...box) }, uL: { value: o.len || 0.35 }, uC: { value: new THREE.Color(o.color || 0x9fc4e8) }, uA: { value: o.alpha || 0.35 } },
    vertexShader: 'attribute float k; uniform float uT, uL; uniform vec3 uB; varying float vA; void main(){ vec3 q = position * uB; q.y = mod(q.y - uT * uB.y * (1.5 + fract(position.x * 91.0)), uB.y) + k * uL; q.x += k * uL * 0.08; vA = 1.0 - k; gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0); }',
    fragmentShader: 'varying float vA; uniform vec3 uC; uniform float uA; void main(){ gl_FragColor = vec4(uC, uA * vA); }' }));
  m.frustumCulled = false; m.userData.tick = (t) => { m.material.uniforms.uT.value = t; }; return m;
}
/* a visible cone of light, tip at the origin, pointing down */
function beam(rad, h, color = 0xffd9a0, amount = 0.25) {
  const g = new THREE.CylinderGeometry(rad * 0.08, rad, h, 32, 1, true); g.translate(0, -h / 2, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(color) }, uA: { value: amount } },
    vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float vY; varying vec3 vN, vV; uniform vec3 uC; uniform float uA; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uC, uA * f * f * vY * vY); }' })); return m;
}

/* ---------- wet floor: a real mirror image, broken up by the relief and the dry patches ---------- */
class Mirror {
  /* mat: a surf() material of a horizontal mesh at height y; it reflects where its roughness is low */
  constructor(mesh, o = {}) {
    this.mesh = mesh; this.y = o.y || 0; this.k = o.scale || 0.5; this.amount = o.amount === undefined ? 0.9 : o.amount; this.cam = new THREE.PerspectiveCamera(); this.m = new THREE.Matrix4();
    this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.size = new THREE.Vector2();
    const u = this.u = { uMir: { value: this.rt.texture }, uMirM: { value: this.m }, uMirA: { value: this.amount }, uWave: { value: o.wave === undefined ? 0.03 : o.wave } };
    patch(mesh.material, 'mirror', (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = 'uniform mat4 uMirM; varying vec4 vMir;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vMir = uMirM * modelMatrix * vec4(transformed, 1.0);');
      s.fragmentShader = 'uniform sampler2D uMir; uniform float uMirA, uWave; varying vec4 vMir;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
        { vec2 mu = vMir.xy / vMir.w + (normal.xy - normalize(vNormal).xy) * uWave; float wet = 1.0 - smoothstep(0.1, 0.8, roughnessFactor), fr = 0.3 + 0.7 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
          vec3 mc = vec3(0.0); for (int i = -2; i <= 2; i++) mc += textureLod(uMir, mu + vec2(0.0, float(i) * 0.012 * (0.3 + roughnessFactor)), roughnessFactor * 5.0).rgb * 0.2;
          outgoingLight = min(outgoingLight, vec3(4.0)); mc = min(mc, vec3(6.0)); outgoingLight = mix(outgoingLight, outgoingLight * 0.35 + mc, uMirA * fr * (0.12 + 0.88 * wet)); }
        #include <opaque_fragment>`);
    });
  }
  update(r, scene, cam) {
    r.getDrawingBufferSize(this.size); const w = Math.max(8, Math.floor(this.size.x * this.k)), h = Math.max(8, Math.floor(this.size.y * this.k)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    cam.updateMatrixWorld(); const c = this.cam, e = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), f = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld);
    e.y = 2 * this.y - e.y; f.y = -f.y; up.y = -up.y; c.position.copy(e); c.up.copy(up).negate(); c.lookAt(e.clone().add(f)); c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse); c.near = cam.near; c.far = cam.far;
    if (cam.projectionMatrix.elements[9]) { c.projectionMatrix.elements[9] *= -1; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
    this.m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const old = r.getRenderTarget(), au = r.shadowMap.autoUpdate, vis = this.mesh.visible, hid = (this.hide || []).filter((h) => h.visible); this.mesh.visible = false; hid.forEach((h) => { h.visible = false; }); r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(old); r.shadowMap.autoUpdate = au; this.mesh.visible = vis; hid.forEach((h) => { h.visible = true; });
  }
}

/* ---------- the camera work: contact shadows, glow, depth of field, grade ---------- */
const FSQ = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/* objects on this layer (labels, prices) are drawn last, sharp, over the finished picture */
const CRISP = 1;
function crisp(obj) { obj.traverse((o) => o.layers.set(CRISP)); return obj; }
class Fx {
  /* o: bloom, threshold, dof: {focus, range, blur} (distances from the camera), ao, sat, contrast, vignette, tint, lift */
  constructor(renderer, o = {}) {
    this.r = renderer; this.o = Object.assign({ bloom: 0.55, threshold: 1, ao: 0.9, aoR: 0.25, dof: null, sat: 1.08, contrast: 1.06, vignette: 0.35, tint: 0xffffff }, o);
    this.ok = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    this.mirrors = []; this.ticks = []; this.size = new THREE.Vector2(); this.q = window.FX_Q === undefined ? 2 : window.FX_Q; this.lag = 0; this.last = 0; this.base = renderer.getPixelRatio();
    if (!this.ok) return;
    const rt = (extra) => new THREE.WebGLRenderTarget(8, 8, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false }, extra));
    this.main = rt({ depthBuffer: true, samples: 4 }); this.main.depthTexture = new THREE.DepthTexture(8, 8, THREE.UnsignedIntType);
    this.b = [0, 1, 2, 3].map(() => [rt(), rt()]); this.aoT = rt();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    const M = (frag, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: FSQ, fragmentShader: 'varying vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false }, extra)), T = () => ({ value: null }), V = () => ({ value: new THREE.Vector2() });
    this.mBright = M('uniform sampler2D t; uniform vec2 px; uniform float th; void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0; vec3 s = texture2D(t, vUv + o * px).rgb; if (s.r + s.g + s.b < 1e5) c += clamp(s, 0.0, 12.0); } c *= 0.25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c, 1.0) * vec4(vec3(th < 0.0 ? 1.0 : smoothstep(th * 0.8, th * 1.6, l)), 1.0); }', { t: T(), px: V(), th: { value: 1 } });
    this.mBlur = M('uniform sampler2D t; uniform vec2 d; void main(){ vec4 c = texture2D(t, vUv) * 0.227; c += (texture2D(t, vUv + d * 1.385) + texture2D(t, vUv - d * 1.385)) * 0.316; c += (texture2D(t, vUv + d * 3.231) + texture2D(t, vUv - d * 3.231)) * 0.0703; gl_FragColor = c; }', { t: T(), d: V() });
    this.mAO = M(`uniform sampler2D z; uniform mat4 ip, p; uniform float R;
      vec3 P(vec2 u){ vec4 q = ip * vec4(vec3(u, texture2D(z, u).x) * 2.0 - 1.0, 1.0); return q.xyz / q.w; }
      void main(){ float d0 = texture2D(z, vUv).x; if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; } vec3 o = P(vUv), n = normalize(cross(dFdx(o), dFdy(o))); float a = 0.0, r = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) * 6.283;
        for (int i = 0; i < 10; i++) { float f = (float(i) + 0.5) / 10.0, g = r + float(i) * 2.4; vec2 u = vUv + vec2(cos(g) * p[0][0], sin(g) * p[1][1]) * R * f / -o.z * 0.5; vec3 v = P(u) - o; float l = length(v); a += max(0.0, dot(n, v / max(l, 1e-4)) - 0.12) * smoothstep(R * 1.6, 0.0, l); }
        gl_FragColor = vec4(vec3(clamp(1.0 - a / 10.0 * 2.2, 0.0, 1.0)), 1.0); }`, { z: T(), ip: { value: new THREE.Matrix4() }, p: { value: new THREE.Matrix4() }, R: { value: 0.25 } });
    this.mOut = M(`uniform sampler2D t, z, b0, b1, b2, b3, ao, blurT; uniform float bloom, aoK, near, far, focus, range, dofK, sat, con, vig; uniform vec2 px; uniform vec3 tint;
      float dist(vec2 u){ float d = texture2D(z, u).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - d * (far - near)); }
      void main(){ vec3 c = texture2D(t, vUv).rgb; if (!(c.r + c.g + c.b < 1e4)) c = vec3(1.0);
        if (dofK > 0.0) { float k = dofK * smoothstep(0.0, 1.0, (abs(dist(vUv) - focus) - range * 0.35) / range); if (k > 0.01) { vec3 s = vec3(0.0); float w = 0.0; float jt = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) * 6.283; for (int i = 0; i < 20; i++) { float f = sqrt((float(i) + 0.5) / 20.0), g = float(i) * 2.4 + jt; vec2 u = vUv + vec2(cos(g), sin(g)) * f * k * 11.0 * px; float kk = clamp((abs(dist(u) - focus) - range * 0.35) / range, 0.0, 1.0) + 0.02; vec3 q = min(texture2D(blurT, u).rgb, vec3(6.0)); kk *= 1.0 + dot(q, vec3(0.3)); s += q * kk; w += kk; } c = mix(c, s / w, smoothstep(0.0, 0.35, k)); } }
        if (aoK > 0.0) { float a = 0.0; for (int i = 0; i < 9; i++) a += texture2D(ao, vUv + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0) * px * 3.0).r; a /= 9.0; c *= mix(vec3(1.0), vec3(a * a, a, a) * 0.5 + a * 0.5, aoK); }
        c += bloom * (texture2D(b0, vUv).rgb * 0.5 + texture2D(b1, vUv).rgb * 0.55 + texture2D(b2, vUv).rgb * 0.5 + texture2D(b3, vUv).rgb * 0.45);
        c *= tint; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(vec3(0.0), mix(vec3(l), c, sat)); c = pow(c / 0.18, vec3(con)) * 0.18; vec2 v = (vUv - 0.5) * vec2(0.95, 1.05); c *= 1.0 - vig * smoothstep(0.12, 0.62, dot(v, v) * 1.6);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, { t: T(), z: T(), b0: T(), b1: T(), b2: T(), b3: T(), ao: T(), blurT: T(), bloom: { value: 1 }, aoK: { value: 1 }, near: { value: 0.1 }, far: { value: 100 }, focus: { value: 1 }, range: { value: 1 }, dofK: { value: 0 }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0 }, px: V(), tint: { value: new THREE.Color(1, 1, 1) } }, { toneMapped: true });
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  /* slower phones lose the extras first, then some resolution; never the scene */
  watch() {
    if (window.FX_Q !== undefined) return; const now = performance.now(), dt = now - this.last; this.last = now; if (dt > 400) return;
    this.lag = this.lag * 0.95 + dt * 0.05; this.n = (this.n || 0) + 1; if (this.n > 50 && this.lag > 52 && this.q > 0) { this.q--; this.n = 0; this.lag = 33; this.r.setPixelRatio(this.q === 0 ? Math.min(1.25, this.base) : Math.min(1.5, this.base)); }
  }
  render(scene, cam) {
    const r = this.r, o = this.o, t = performance.now() / 1000; this.watch(); scene.traverse((m) => { if (m.userData.tick) m.userData.tick(t); });
    if (!this.ok) { cam.layers.enable(CRISP); r.setRenderTarget(null); r.render(scene, cam); return; }
    r.getDrawingBufferSize(this.size); const w = this.size.x, h = this.size.y, q = this.q;
    if (this.main.width !== w || this.main.height !== h) { this.main.setSize(w, h); this.b.forEach((p, i) => p.forEach((x) => x.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))))); this.aoT.setSize(w >> 1, h >> 1); }
    cam.layers.set(0);
    this.mirrors.forEach((m) => { if (q > 0) m.update(r, scene, cam); m.u.uMirA.value = q > 0 ? m.amount : 0; });
    r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const ac = r.autoClear; r.autoClear = false; let src = this.main.texture;
    this.b.forEach((p, i) => { const u = this.mBright.uniforms; u.t.value = src; u.th.value = i ? -1 : o.threshold; u.px.value.set((i ? 1 : 0.75) / (w >> i), (i ? 1 : 0.75) / (h >> i)); this.pass(this.mBright, p[0]); const d = this.mBlur.uniforms; d.t.value = p[0].texture; d.d.value.set(1 / p[0].width, 0); this.pass(this.mBlur, p[1]); d.t.value = p[1].texture; d.d.value.set(0, 1 / p[0].height); this.pass(this.mBlur, p[0]); src = p[0].texture; });
    const ao = o.ao > 0 && q > 1; if (ao) { const u = this.mAO.uniforms; u.z.value = this.main.depthTexture; u.ip.value.copy(cam.projectionMatrixInverse); u.p.value.copy(cam.projectionMatrix); u.R.value = o.aoR; this.pass(this.mAO, this.aoT); }
    const u = this.mOut.uniforms; u.t.value = u.blurT.value = this.main.texture; u.z.value = this.main.depthTexture; this.b.forEach((p, i) => { u['b' + i].value = p[0].texture; }); u.ao.value = this.aoT.texture; u.bloom.value = o.bloom; u.aoK.value = ao ? o.ao : 0; u.near.value = cam.near; u.far.value = cam.far; u.px.value.set(1 / w, 1 / h);
    u.dofK.value = o.dof && q > 0 ? o.dof.blur || 1 : 0; if (o.dof) { u.focus.value = o.dof.focus; u.range.value = o.dof.range; } u.sat.value = o.sat; u.con.value = o.contrast; u.vig.value = o.vignette; u.tint.value.set(o.tint);
    this.pass(this.mOut, null); r.autoClear = false; const bg = scene.background; scene.background = null; cam.layers.set(CRISP); r.clearDepth(); const au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.render(scene, cam); r.shadowMap.autoUpdate = au; cam.layers.set(0); scene.background = bg; r.autoClear = ac;
  }
}
/* lights only reach layer-0 passes through the scene; labels use basic materials, so nothing else is needed */

export { surf, texSet, canvasTex, patch, rim, glowThrough, interior, neon, sky, steam, dust, rain, beam, Mirror, Fx, crisp, CRISP, noise, fbm };
