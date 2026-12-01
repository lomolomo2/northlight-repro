// Northlight — shared helpers: noise, canvas textures, geometry builder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const h2 = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= 0.5; }
  return s;
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------- canvas textures ----------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function finish(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
// vertical boards; palette = [r,g,b] base, spread
export function plankTexture(base, spread, boards = 8, seed = 1, snow = 0) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rng(seed);
  const bw = S / boards;
  for (let i = 0; i < boards; i++) {
    const k = 1 + (r() - 0.5) * spread;
    g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
    g.fillRect(i * bw, 0, bw, S);
    for (let j = 0; j < 46; j++) { // grain
      const x = i * bw + r() * bw, a = 0.05 + r() * 0.12;
      g.strokeStyle = r() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,220,180,${a * 0.5})`;
      g.lineWidth = 0.6 + r() * 1.4;
      g.beginPath(); g.moveTo(x, 0);
      g.bezierCurveTo(x + (r() - 0.5) * 6, S * 0.33, x + (r() - 0.5) * 6, S * 0.66, x, S); g.stroke();
    }
    if (r() > 0.55) { // knot
      const x = i * bw + bw * (0.3 + r() * 0.4), y = r() * S;
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(x, y, 4, 9, 0, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(i * bw, 0, 2.2, S);
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(i * bw + 2.2, 0, 1.5, S);
  }
  if (snow > 0) {
    const img = g.getImageData(0, 0, S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = fbm(x * 0.02, y * 0.02, 4), k = smooth(0.5 - snow * 0.45, 0.95 - snow * 0.3, n) * 0.92, o = (y * S + x) * 4;
      d[o] = lerp(d[o], 226, k); d[o + 1] = lerp(d[o + 1], 236, k); d[o + 2] = lerp(d[o + 2], 250, k);
    }
    g.putImageData(img, 0, 0);
  }
  return finish(c);
}
// grey tileable-ish noise for bump maps
export function noiseTexture(S = 256, scale = 0.06) {
  const c = canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // blend four shifted copies so the tile wraps
    const u = x / S, v = y / S, X = x * scale, Y = y * scale, P = S * scale;
    const n = fbm(X, Y) * (1 - u) * (1 - v) + fbm(X - P, Y) * u * (1 - v) + fbm(X, Y - P) * (1 - u) * v + fbm(X - P, Y - P) * u * v;
    const o = (y * S + x) * 4, k = clamp(n * 1.5 - 0.2, 0, 1) * 255;
    d[o] = d[o + 1] = d[o + 2] = k; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = finish(c); t.colorSpace = THREE.NoColorSpace; return t;
}
// tileable normal map (xy in rg) for water ripples
export function rippleNormalTexture(S = 256) {
  const H = new Float32Array(S * S), P = 8;
  const per = (x, y) => { // periodic fbm via blending
    const u = x / S, v = y / S, X = u * P, Y = v * P;
    return fbm(X, Y, 5) * (1 - u) * (1 - v) + fbm(X - P, Y, 5) * u * (1 - v) + fbm(X, Y - P, 5) * (1 - u) * v + fbm(X - P, Y - P, 5) * u * v;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) H[y * S + x] = per(x, y);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const hx = H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S];
    const hy = H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x];
    const o = (y * S + x) * 4;
    data[o] = clamp(128 + hx * 1400, 0, 255); data[o + 1] = clamp(128 + hy * 1400, 0, 255);
    data[o + 2] = H[y * S + x] * 255; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
export function glowTexture() {
  const S = 128, c = canvas(S, S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.7)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return finish(c, false);
}
export function puffTexture() {
  const S = 128, c = canvas(S, S), g = c.getContext('2d'), r = rng(7);
  for (let i = 0; i < 26; i++) {
    const x = S / 2 + (r() - 0.5) * S * 0.45, y = S / 2 + (r() - 0.5) * S * 0.45, R = S * (0.14 + r() * 0.16);
    const gr = g.createRadialGradient(x, y, 0, x, y, R);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  return finish(c, false);
}
export function textTexture(draw, w = 512, h = 128) {
  const c = canvas(w, h); draw(c.getContext('2d'), w, h); return finish(c, false);
}
export function crackTexture(S = 1024) {
  const c = canvas(S, S), g = c.getContext('2d'), r = rng(42);
  g.lineCap = g.lineJoin = 'round';
  const walk = (x, y, a, len, w, depth) => {
    const pts = [[x, y]];
    for (let i = 0; i < len; i++) {
      a += (r() - 0.5) * 0.9; x += Math.cos(a) * 16; y += Math.sin(a) * 16; pts.push([x, y]);
      if (depth < 2 && r() < 0.09) walk(x, y, a + (r() > 0.5 ? 1 : -1) * (0.6 + r() * 0.6), len * 0.45 | 0, w * 0.6, depth + 1);
    }
    const stroke = (col, lw, off) => {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      pts.forEach((p, i) => i ? g.lineTo(p[0] + off, p[1] + off) : g.moveTo(p[0] + off, p[1] + off)); g.stroke();
    };
    stroke('rgba(190,235,245,0.55)', w * 2.4, 0); stroke('rgba(18,70,92,0.95)', w, 0);
  };
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.283, R = S * 0.47;
    walk(S / 2 + Math.cos(a) * R, S / 2 + Math.sin(a) * R, a + Math.PI + (r() - 0.5) * 0.8, 14 + r() * 16 | 0, 2.6 + r() * 2.2, 0);
  }
  return finish(c, false);
}

// ---------- geometry builder: merges everything per material ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export class Builder {
  constructor() { this.parts = new Map(); this.M = new THREE.Matrix4(); this.stack = []; }
  frame(x, y, z, ry, fn, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.M.clone());
    this.M.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)));
    fn(); this.M.copy(this.stack.pop());
  }
  toWorld(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.M); }
  add(mat, geom, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    let g = geom.index ? geom.toNonIndexed() : geom.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    g.applyMatrix4(_m); g.applyMatrix4(this.M);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }
  box(mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz); }
  cyl(mat, r1, r2, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 10) { return this.add(mat, new THREE.CylinderGeometry(r1, r2, h, seg), x, y, z, rx, ry, rz); }
  sph(mat, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 12) { return this.add(mat, new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7 | 0)), x, y, z, 0, 0, 0, sx * 1, sy, sz); }
  // rod between two points
  rod(mat, a, b, r = 0.03, seg = 6) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.applyQuaternion(q); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return this.add(mat, g);
  }
  build(parent) {
    const out = [];
    for (const [mat, list] of this.parts) {
      const g = mergeGeometries(list);
      list.forEach(x => x.dispose());
      const s = mat.userData.tri;
      if (s) { // box-projected UVs so plank density is uniform
        const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
          const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
          if (ay > ax && ay > az) uv.setXY(i, p.getX(i) * s, p.getZ(i) * s);
          else if (ax > az) uv.setXY(i, p.getZ(i) * s, p.getY(i) * s);
          else uv.setXY(i, p.getX(i) * s, p.getY(i) * s);
        }
      }
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = mat.userData.cast !== false; mesh.receiveShadow = mat.userData.receive !== false;
      parent.add(mesh); out.push(mesh);
    }
    return out;
  }
}
// soft rounded snow slab: box whose top bulges and whose rim droops
export function snowCap(w, h, d, seed = 1, sx = 8, sz = 8) {
  const g = new THREE.BoxGeometry(w, h, d, sx, 2, sz), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ex = Math.abs(x) / (w / 2), ez = Math.abs(z) / (d / 2), e = Math.max(ex, ez);
    if (y > -h * 0.4) {
      const top = y > h * 0.4 ? 1 : 0.45;
      const round = 1 - Math.pow(e, 5) * 0.75;
      const n = (fbm(x * 1.3 + seed * 7.1, z * 1.3 + seed * 3.3, 3) - 0.5) * h * 0.7;
      p.setY(i, -h / 2 + (y + h / 2) * round + n * top);
      if (e > 0.98) { p.setX(i, x * (1 + 0.02 * top)); p.setZ(i, z * (1 + 0.01 * top)); }
    }
  }
  g.computeVertexNormals();
  return g;
}
