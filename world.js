// Northlight — the floe, the cabin and everything standing on the ice.
import * as THREE from 'three';
import { Builder, snowCap, plankTexture, noiseTexture, crackTexture, textTexture, fbm, vnoise, smooth, lerp, rng } from './util.js';
import { FLOE_R, floeRadius } from './sky.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const CABIN = { x: -2.5, z: -3, ry: -0.72, y: 1.08, W: 3.2, L: 4.2, S: 1.25 };
const cabC = Math.cos(CABIN.ry), cabS = Math.sin(CABIN.ry);
export function toCabin(x, z) { const dx = x - CABIN.x, dz = z - CABIN.z; return [(dx * cabC - dz * cabS) / CABIN.S, (dx * cabS + dz * cabC) / CABIN.S]; }
export function fromCabin(x, y, z) { x *= CABIN.S; y *= CABIN.S; z *= CABIN.S; return V3(CABIN.x + x * cabC + z * cabS, CABIN.y + y, CABIN.z - x * cabS + z * cabC); }

export function floeH(x, z) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x), f = r / floeRadius(th);
  let h = 0.72 + 0.62 * fbm(x * 0.085 + 5, z * 0.085 + 2, 3) + 0.10 * fbm(x * 0.45, z * 0.45, 2);
  const k = smooth(15.5, 9, Math.hypot(x - CABIN.x - 1, z - CABIN.z - 1.5));
  h = lerp(h, CABIN.y, k);
  return h * (1 - 0.14 * smooth(0.93, 1.0, f));
}
// height someone on foot stands at (deck included)
export function groundH(x, z) {
  const [lx, lz] = toCabin(x, z);
  if ((Math.abs(lx) < 3.8 && lz > 4.0 && lz < 7.6) || (lx > 3.0 && lx < 5.4 && lz > -1 && lz < 7.6)) return CABIN.y + 0.5 * CABIN.S;
  return floeH(x, z);
}

function floeGeometry(skirt) {
  const NA = 200, NR = 44, r = rng(5);
  const jag = []; let cur = 1;
  for (let a = 0; a < NA; a++) { if (r() < 0.22) cur = 1 + (r() - 0.5) * 0.07; jag.push(cur + (r() - 0.5) * 0.012); }
  const rings = [];
  for (let i = 0; i <= NR; i++) rings.push({ f: Math.pow(i / NR, 0.8), top: true });
  if (skirt) rings.push({ f: 1.003, wall: true }, { f: 1.008, y: 0.05 }, { f: 1.0, y: -0.5 }, { f: 0.9, y: -3.2 });
  const pos = [], col = [], uv = [], idx = [];
  rings.forEach((R, ri) => {
    for (let a = 0; a < NA; a++) {
      const th = a / NA * 6.2832, rad = R.f * floeRadius(th) * lerp(1, jag[a], R.f * R.f);
      const x = Math.cos(th) * rad, z = Math.sin(th) * rad;
      const y = R.top ? floeH(x, z) + (skirt ? 0 : 0.035) : R.wall ? floeH(x, z) - 0.10 : R.y + (R.y > 0 ? (jag[a] - 1) * 3 : 0);
      pos.push(x, y, z); uv.push(x / 52 + 0.5, z / 52 + 0.5);
      if (R.top) { const s = 0.80 + 0.2 * fbm(x * 0.22, z * 0.22, 3); col.push(0.78 * s, 0.84 * s, 1.0 * s); }
      else if (R.wall) col.push(0.30, 0.78, 0.86); else if (R.y > 0) col.push(0.06, 0.42, 0.56); else if (R.y > -1) col.push(0.05, 0.46, 0.56); else col.push(0.02, 0.26, 0.32);
    }
  });
  for (let ri = 0; ri < rings.length - 1; ri++) for (let a = 0; a < NA; a++) {
    const a1 = (a + 1) % NA, i0 = ri * NA + a, i1 = ri * NA + a1, j0 = i0 + NA, j1 = i1 + NA;
    idx.push(i0, i1, j0, i1, j1, j0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function makeWorld() {
  const group = new THREE.Group();
  const halos = [];            // {p:Vector3, c:[r,g,b], s:size, f:flicker}
  const addHalo = (p, c, s, f = 0) => { const h = { p, c, s, f }; halos.push(h); return h; };
  const noiseTex = noiseTexture(256, 0.07);

  // ---------- materials ----------
  const std = (o, ud = {}) => { const m = new THREE.MeshStandardMaterial(o); Object.assign(m.userData, ud); return m; };
  const darkTex = plankTexture([27, 21, 19], 0.5, 8, 3), warmTex = plankTexture([196, 112, 50], 0.3, 6, 9);
  const deckTex = plankTexture([150, 146, 142], 0.16, 6, 4, 0.42), crateTex = plankTexture([170, 112, 62], 0.3, 4, 12, 0.25);
  const M = {
    dark: std({ map: darkTex, roughness: 0.92 }, { tri: 1 / 1.7 }),
    warm: std({ map: warmTex, roughness: 0.7 }, { tri: 1 / 1.5 }),
    deck: std({ map: deckTex, roughness: 0.8 }, { tri: 1 / 1.2 }),
    crate: std({ map: crateTex, roughness: 0.8 }, { tri: 1 / 0.9 }),
    inner: std({ map: warmTex, emissive: 0xffffff, emissiveMap: warmTex, emissiveIntensity: 0.62, roughness: 0.9 }, { tri: 1 / 1.5, cast: false }),
    black: std({ color: 0x0c1012, roughness: 0.55, metalness: 0.3 }),
    roof: std({ color: 0x181513, roughness: 0.9 }),
    snow: std({ color: 0xdbe6f7, roughness: 0.92, bumpMap: noiseTex, bumpScale: 1.2 }, { tri: 0.5 }),
    metal: std({ color: 0xb9c2c9, roughness: 0.35, metalness: 0.8 }),
    red: std({ color: 0xb5261c, roughness: 0.6 }), orange: std({ color: 0xe0712a, roughness: 0.7 }),
    teal: std({ color: 0x1d6a66, roughness: 0.8, emissive: 0x1d6a66, emissiveIntensity: 0.55 }, { cast: false }),
    green: std({ color: 0x2f7a3c, roughness: 0.8, emissive: 0x2f7a3c, emissiveIntensity: 0.5 }, { cast: false }),
    cushion: std({ color: 0xe98a2c, emissive: 0xe98a2c, emissiveIntensity: 0.7 }, { cast: false }),
    rope: std({ color: 0xa48f6e, roughness: 1 }), bark: std({ color: 0x4d3323, roughness: 1 }), logEnd: std({ color: 0xd9b88a, roughness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.0, 0.9) }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.9, 1.0) }),
    win: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.62, 0.2) }),
    ember: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 1.1, 0.2) }),
    hole: std({ color: 0x02161c, roughness: 0.08, metalness: 0.5 }, { cast: false }),
    grey: std({ color: 0x7c868c, roughness: 0.9 }), white: std({ color: 0xe9edf0, roughness: 0.6 }),
    panel: std({ map: textTexture((g, w, h) => { // solar cells
      g.fillStyle = '#0a1326'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3d5273'; g.lineWidth = 2;
      for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8, h); g.moveTo(0, i * h / 8); g.lineTo(w, i * h / 8); g.stroke(); }
      g.strokeStyle = '#aab6c4'; g.lineWidth = 7; g.strokeRect(3, 3, w - 6, h - 6); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    }, 256, 256), roughness: 0.25, metalness: 0.6 }),
  };
  M.glow.userData.cast = M.lamp.userData.cast = M.win.userData.cast = M.ember.userData.cast = false;

  // ---------- floe ----------
  // in a thaw the floe comes apart along fracture lines: open leads widen between the slabs (the cabin's slab stays whole)
  const uThaw = { value: 0 };
  const fracture = (mat, lip) => {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uThaw = uThaw;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vFP; uniform float uThaw;
        vec2 fh2(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
        float leadDist(vec2 x){ vec2 n = floor(x), f = fract(x), mg, mr; float md = 8.;
          for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g = vec2(float(i),float(j)); vec2 r = g + fh2(n+g) - f; float d = dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
          md = 8.;
          for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g = mg + vec2(float(i),float(j)); vec2 r = g + fh2(n+g) - f; if(dot(mr-r,mr-r)>1e-5) md = min(md, dot(0.5*(mr+r), normalize(r-mr))); }
          return md; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        if (uThaw > 0.02) {
          float e = leadDist(vFP.xz/8.5 + vec2(3.1,1.7))*8.5;
          float keep = smoothstep(8.5, 12.5, length(vFP.xz - vec2(${(CABIN.x + 1).toFixed(2)}, ${(CABIN.z + 1.5).toFixed(2)})));
          float fr = length(vFP.xz)/${FLOE_R.toFixed(1)};
          float gap = uThaw*keep*(0.14 + 0.72*fr*fr);
          if (e < gap) discard;
          ${lip ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20,0.70,0.82), smoothstep(gap+0.55, gap, e)*step(0.02, gap)*0.85);' : ''}
        }`);
    };
    mat.customProgramCacheKey = () => 'fracture' + lip;
    return mat;
  };
  const floeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, bumpMap: noiseTex, bumpScale: 2.2, emissive: 0x0a3540, emissiveIntensity: 0.22 });
  floeMat.bumpMap = noiseTex.clone(); floeMat.bumpMap.repeat.set(9, 9); floeMat.bumpMap.needsUpdate = true;
  fracture(floeMat, true);
  const floe = new THREE.Mesh(floeGeometry(true), floeMat); floe.receiveShadow = true;
  const floeGroup = new THREE.Group(); group.add(floeGroup); floeGroup.add(floe);
  const cracks = new THREE.Mesh(floeGeometry(false), new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  cracks.material.color.setRGB(0.8, 0.9, 1.0); fracture(cracks.material, false);
  floeGroup.add(cracks);
  const meltGeo = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
  { const p = meltGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = floeRadius(Math.atan2(z, x)) * 0.8; p.setX(i, x * k); p.setZ(i, z * k); } }
  const melt = new THREE.Mesh(meltGeo,
    new THREE.MeshStandardMaterial({ color: 0x175866, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0, depthWrite: false, emissive: 0x06262e, emissiveIntensity: 0.6 }));
  melt.position.y = 0.8; floeGroup.add(melt); fracture(melt.material, false);
  // loose slabs hugging the edge
  {
    const b = new Builder(), r = rng(11), ice = std({ color: 0xd4e3f5, roughness: 0.9, bumpMap: noiseTex, bumpScale: 1.5 }, { tri: 0.4, cast: false });
    const side = std({ color: 0x3aaab8, roughness: 0.5, emissive: 0x0a3a44, emissiveIntensity: 0.4 }, { cast: false });
    for (const [th, off, s] of [[0.12, 3.6, 3.6], [0.42, 2.2, 1.6], [-0.5, 1.8, 1.9], [2.1, 2.3, 2.2], [3.5, 2.0, 1.5], [4.4, 2.6, 2.4], [5.3, 1.9, 1.3], [1.2, 1.6, 1.2]]) {
      const R = floeRadius(th) + off, n = 6 + (r() * 3 | 0), sh = new THREE.Shape();
      for (let i = 0; i < n; i++) { const a = i / n * 6.283, q = s * (0.7 + r() * 0.5); i ? sh.lineTo(Math.cos(a) * q * 1.3, Math.sin(a) * q) : sh.moveTo(q * 1.3, 0); }
      const top = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), ry = r() * 6;
      b.add(ice, top, Math.cos(th) * R, 0.42, Math.sin(th) * R, 0, ry, 0);
      b.add(side, new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false }).rotateX(Math.PI / 2), Math.cos(th) * R, 0.41, Math.sin(th) * R, 0, ry, 0);
    }
    b.build(floeGroup);
  }

  // ---------- cabin ----------
  const b = new Builder();
  const { W, L } = CABIN, WH = 3.4, RH = 6.0, A = Math.atan((RH - WH) / W), tanA = Math.tan(A);
  const roofSnow = [], spin = [], AW = 2.5, AD = 3.3, AH = 2.95, AZ = L - 0.9 - 3.3 / 2;
  let chimneyTop, cabinGroup = new THREE.Group();
  cabinGroup.position.set(CABIN.x, CABIN.y, CABIN.z); cabinGroup.rotation.y = CABIN.ry; cabinGroup.scale.setScalar(CABIN.S); group.add(cabinGroup);
  const gable = (inset = 0) => { const s = new THREE.Shape(); s.moveTo(-W + inset, 0.5); s.lineTo(W - inset, 0.5); s.lineTo(W - inset, WH - inset * 0.3); s.lineTo(0, RH - inset * 1.2); s.lineTo(-W + inset, WH - inset * 0.3); s.closePath(); return s; };
  b.frame(CABIN.x, CABIN.y, CABIN.z, CABIN.ry, () => {
    b.box(M.black, 6.3, 0.5, 8.3, 0, 0.25, 0);
    for (const s of [-1, 1]) b.box(M.dark, 0.2, WH - 0.5, 2 * L, s * (W - 0.1), (WH + 0.5) / 2, 0);
    b.add(M.dark, new THREE.ExtrudeGeometry(gable(), { depth: 0.2, bevelEnabled: false }), 0, 0, -L);
    // glazed gable
    for (const x of [-W + 0.08, -1.6, 0, 1.6, W - 0.08]) { const top = WH + (W - Math.abs(x)) * tanA; b.box(M.black, 0.13, top - 0.5, 0.16, x, (top + 0.5) / 2, L); }
    b.box(M.black, 2 * W, 0.12, 0.16, 0, 3.05, L); b.box(M.black, 2 * W, 0.16, 0.2, 0, 0.56, L);
    for (const s of [-1, 1]) b.box(M.black, W / Math.cos(A) + 0.1, 0.2, 0.2, s * W / 2, (WH + RH) / 2 - 0.02, L, 0, 0, -s * A);
    // interior, self-lit
    b.add(M.inner, new THREE.ShapeGeometry(gable(0.15)), 0, 0, -L + 0.24);
    for (const s of [-1, 1]) {
      b.box(M.inner, 0.04, WH - 0.5, 2 * L - 0.3, s * (W - 0.23), (WH + 0.5) / 2, 0);
      b.box(M.inner, W / Math.cos(A), 0.04, 2 * L - 0.3, s * W / 2, (WH + RH) / 2 - 0.22, 0, 0, 0, -s * A);
      b.box(M.warm, 0.14, 0.2, 2 * L - 0.4, s * 1.5, WH + 1.5 * tanA * 0 + (W - 1.5) * tanA - 0.3, 0, 0, 0, -s * A); // rafters
    }
    b.box(M.inner, 2 * W - 0.4, 0.04, 2 * L - 0.3, 0, 0.53, 0);
    b.box(M.cushion, 2.4, 0.03, 1.6, -0.6, 0.57, 2.0);                                   // rug
    b.box(M.teal, 0.9, 0.5, 2.2, -2.3, 0.85, 1.6); b.box(M.teal, 0.25, 0.9, 2.2, -2.65, 1.2, 1.6);   // sofa
    b.sph(M.cushion, 0.32, -2.25, 1.3, 2.2, 1, 0.8, 1);
    b.box(M.inner, 1.3, 0.08, 0.8, -0.7, 1.15, 2.0); for (const [x, z] of [[-1.25, 1.7], [-0.15, 1.7], [-1.25, 2.3], [-0.15, 2.3]]) b.box(M.inner, 0.07, 0.6, 0.07, x, 0.85, z);
    b.cyl(M.white, 0.07, 0.06, 0.13, -0.6, 1.26, 2.0);
    b.cyl(M.black, 0.2, 0.16, 0.35, -2.5, 0.72, 3.5); for (let i = 0; i < 6; i++) b.sph(M.green, 0.22, -2.5 + Math.sin(i * 2.3) * 0.25, 1.15 + (i % 3) * 0.22, 3.5 + Math.cos(i * 1.7) * 0.25, 1, 0.7, 1, 8);
    b.box(M.black, 0.9, 1.1, 0.8, 1.8, 1.08, -2.6); b.box(M.ember, 0.5, 0.4, 0.04, 1.8, 1.0, -2.19);   // stove
    b.cyl(M.black, 0.11, 0.11, 6.9 - 1.6, 1.8, (6.9 + 1.6) / 2, -2.6); b.cyl(M.black, 0.17, 0.17, 0.2, 1.8, 6.95, -2.6);
    chimneyTop = b.toWorld(1.8, 7.1, -2.6);
    b.cyl(M.black, 0.008, 0.008, 1.9, 1.3, 4.05, 2.9); b.sph(M.lamp, 0.27, 1.3, 3.0, 2.9);          // pendant globe
    b.box(M.inner, 1.6, 0.06, 0.3, -1.4, 2.3, -L + 0.4); for (let i = 0; i < 5; i++) b.box(i % 2 ? M.teal : M.cushion, 0.12, 0.3 + (i % 3) * 0.06, 0.2, -2 + i * 0.28, 2.5, -L + 0.4);
    // roof
    const slab = (W + 0.5) / Math.cos(A);
    for (const s of [-1, 1]) {
      const cx = s * (W + 0.5) / 2, cy = RH - (W + 0.5) / 2 * tanA;
      b.box(M.roof, slab, 0.16, 2 * L + 0.9, cx, cy + 0.1, 0, 0, 0, -s * A);
      b.box(M.black, 0.1, 0.22, 2 * L + 0.94, s * (W + 0.5), RH - (W + 0.5) * tanA + 0.06, 0, 0, 0, -s * A);
      const sn = new THREE.Mesh(snowCap(slab + 0.12, 0.42, 2 * L + 1.05, s + 3, 8, 14), M.snow);
      sn.geometry.translate(0, 0.21, 0);
      sn.position.set(cx + s * Math.sin(A) * 0.1, cy + 0.1 + Math.cos(A) * 0.1, 0); sn.rotation.z = -s * A; sn.castShadow = true;
      cabinGroup.add(sn); roofSnow.push(sn);
    }
    // door side (+X)
    b.box(M.warm, 0.08, 2.35, 1.2, W + 0.02, 0.5 + 1.175, 2.3); b.box(M.black, 0.06, 2.5, 0.08, W + 0.03, 1.75, 1.66); b.box(M.black, 0.06, 2.5, 0.08, W + 0.03, 1.75, 2.94); b.box(M.black, 0.06, 0.08, 1.36, W + 0.03, 2.96, 2.3);
    b.cyl(M.metal, 0.02, 0.02, 0.9, W + 0.1, 1.7, 2.7);
    b.box(M.black, 1.0, 0.06, 1.9, W + 0.5, 3.22, 2.3, 0, 0, -0.12); b.add(M.snow, snowCap(0.95, 0.14, 1.85, 5, 4, 6), W + 0.5, 3.31, 2.3, 0, 0, -0.12);
    b.box(M.black, 0.1, 0.34, 0.12, W + 0.06, 2.5, 1.25); b.box(M.lamp, 0.06, 0.1, 0.08, W + 0.09, 2.3, 1.25);
    b.box(M.win, 0.05, 0.95, 2.1, W + 0.005, 2.25, -1.6); b.box(M.black, 0.08, 0.08, 2.26, W + 0.02, 2.76, -1.6); b.box(M.black, 0.08, 0.08, 2.26, W + 0.02, 1.74, -1.6);
    for (const z of [-2.69, -1.95, -1.25, -0.51]) b.box(M.black, 0.08, 1.02, 0.07, W + 0.02, 2.25, z);
    b.add(M.snow, snowCap(0.3, 0.12, 2.3, 8, 3, 6), W + 0.12, 1.72, -1.6);
    // side annex (-X): a lower dark box with its own lit windows and a flat snowy roof
    b.frame(-W - AW / 2, 0, AZ, 0, () => {
      b.box(M.black, AW + 0.1, 0.4, AD + 0.1, 0, 0.2, 0);
      b.box(M.dark, AW, AH - 0.4, 0.16, 0, (AH + 0.4) / 2, -AD / 2 + 0.08); b.box(M.dark, 0.16, AH - 0.4, AD, -AW / 2 + 0.08, (AH + 0.4) / 2, 0);
      // front wall around the window
      b.box(M.dark, AW, 0.75, 0.16, 0, 0.4 + 0.375, AD / 2 - 0.08); b.box(M.dark, AW, 0.42, 0.16, 0, AH - 0.21, AD / 2 - 0.08);
      for (const s of [-1, 1]) b.box(M.dark, 0.34, AH - 0.4, 0.16, s * (AW / 2 - 0.17), (AH + 0.4) / 2, AD / 2 - 0.08);
      b.box(M.win, AW - 0.66, AH - 1.56, 0.05, 0, (AH + 0.73) / 2, AD / 2 - 0.1);
      b.box(M.black, 0.07, AH - 1.5, 0.09, 0, (AH + 0.73) / 2, AD / 2 - 0.03);
      for (const y of [1.15, AH - 0.42]) b.box(M.black, AW - 0.56, 0.08, 0.1, 0, y, AD / 2 - 0.03);
      for (const s of [-1, 1]) b.box(M.black, 0.08, AH - 1.5, 0.1, s * (AW / 2 - 0.32), (AH + 0.73) / 2, AD / 2 - 0.03);
      b.add(M.snow, snowCap(AW - 0.5, 0.1, 0.26, 12, 3, 2), 0, 1.2, AD / 2 + 0.06);
      // small window on the outer side
      b.box(M.win, 0.05, 0.8, 1.1, -AW / 2 - 0.005, 1.95, -0.3); b.box(M.black, 0.08, 0.9, 0.07, -AW / 2 - 0.02, 1.95, -0.3);
      for (const y of [1.52, 2.38]) b.box(M.black, 0.08, 0.08, 1.24, -AW / 2 - 0.02, y, -0.3);
      // roof
      b.box(M.roof, AW + 0.3, 0.14, AD + 0.4, -0.1, AH + 0.07, 0); b.box(M.black, AW + 0.36, 0.2, 0.08, -0.1, AH + 0.04, AD / 2 + 0.2); b.box(M.black, 0.08, 0.2, AD + 0.44, -AW / 2 - 0.26, AH + 0.04, 0);
      const cap = new THREE.Mesh(snowCap(AW + 0.34, 0.34, AD + 0.44, 14, 6, 8), M.snow); cap.geometry.translate(0, 0.17, 0);
      cap.position.set(-W - AW / 2 - 0.1, AH + 0.14, AZ); cap.castShadow = true; cabinGroup.add(cap); roofSnow.push(cap);
    });
    // solar panels on the -X slope, propped clear of the snow
    {
      const u = 1.55, cx = -(W + 0.5 - u * Math.cos(A)), cy = RH - (W + 0.5) * tanA + u * Math.sin(A) + 0, nx = -Math.sin(A), ny = Math.cos(A);
      for (const z of [0.55, 2.55]) {
        b.box(M.panel, 2.3, 0.05, 1.9, cx + nx * 0.62, cy + ny * 0.62, z, 0, 0, A); b.box(M.black, 2.36, 0.04, 1.96, cx + nx * 0.585, cy + ny * 0.585, z, 0, 0, A);
        for (const dz of [-0.7, 0.7]) b.box(M.black, 0.06, 0.5, 0.06, cx + nx * 0.36, cy + ny * 0.36, z + dz, 0, 0, A);
      }
    }
    // skis, boots, woodpile, block + axe
    b.box(M.warm, 0.03, 2.0, 0.12, W + 0.3, 1.45, 0.55, 0, 0, 0.2); b.box(M.warm, 0.03, 2.0, 0.12, W + 0.34, 1.45, 0.75, 0, 0, 0.22);
    b.cyl(M.black, 0.09, 0.1, 0.34, W + 0.5, 0.74, 1.3); b.cyl(M.black, 0.09, 0.1, 0.34, W + 0.55, 0.74, 1.55);
    const r = rng(3);
    b.frame(W + 0.55, 0, -3.0, 0, () => {
      for (const z of [-0.75, 0.75]) { b.box(M.black, 0.05, 1.7, 0.05, -0.3, 0.85, z); b.box(M.black, 0.05, 1.7, 0.05, 0.3, 0.85, z); }
      b.box(M.black, 0.7, 0.05, 1.55, 0, 0.2, 0);
      for (let row = 0; row < 6; row++) for (let i = 0; i < 6; i++) {
        const z = -0.6 + i * 0.24 + (row % 2) * 0.1, y = 0.34 + row * 0.21;
        b.cyl(r() > 0.4 ? M.bark : M.logEnd, 0.11, 0.11, 0.66 + r() * 0.08, 0, y, z, 0, 0, Math.PI / 2, 7);
        b.cyl(M.logEnd, 0.085, 0.085, 0.02, 0.36, y, z, 0, 0, Math.PI / 2, 7);
      }
      b.add(M.snow, snowCap(0.8, 0.3, 1.6, 2, 4, 6), 0, 1.68, 0);
    });
    b.cyl(M.bark, 0.36, 0.4, 0.5, W + 2.4, 0.2, -2.0); b.cyl(M.logEnd, 0.35, 0.35, 0.02, W + 2.4, 0.455, -2.0); b.add(M.snow, snowCap(0.5, 0.1, 0.4, 4, 3, 3), W + 2.35, 0.5, -2.05);
    b.box(M.warm, 0.05, 0.05, 0.9, W + 2.3, 0.72, -1.7, 0.6, 0.3, 0); b.box(M.metal, 0.04, 0.2, 0.14, W + 2.42, 0.5, -2.02, 0.6, 0.3, 0);
    b.cyl(M.logEnd, 0.1, 0.1, 0.6, W + 3.2, 0.08, -2.4, 0, 0.5, Math.PI / 2, 7);
    // sign
    const signMat = std({ map: textTexture((g, w, h) => {
      g.fillStyle = '#1d4a7a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e8eef5'; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
      g.fillStyle = '#f2f5f8'; g.translate(w / 2, h * 0.42); g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, R = i % 2 ? 16 : (i % 4 ? 46 : 74); g.lineTo(Math.sin(a) * R, -Math.cos(a) * R); } g.fill();
      g.font = '600 30px Georgia, serif'; g.textAlign = 'center'; g.fillText('THAWHOUSE', 0, 108);
    }, 256, 256), roughness: 0.7, emissive: 0x223344, emissiveIntensity: 0.4 });
    b.box(M.black, 0.9, 0.05, 0.05, W + 0.45, 3.32, L - 0.2); b.box(signMat, 0.8, 0.8, 0.04, W + 0.5, 2.88, L - 0.2);
    // deck
    b.box(M.deck, 7.6, 0.14, 3.4, 0, 0.43, L + 1.7); b.box(M.deck, 2.2, 0.14, 8.6, W + 1.1, 0.43, 3.3);
    b.box(M.dark, 7.6, 0.3, 0.1, 0, 0.22, L + 3.36); b.box(M.dark, 0.1, 0.3, 8.6, W + 2.16, 0.22, 3.3);
    b.box(M.deck, 0.55, 0.12, 1.8, W + 2.5, 0.27, 2.3); b.box(M.deck, 0.55, 0.12, 2.0, W + 3.0, 0.1, 2.3);
    b.box(M.deck, 2.0, 0.12, 0.55, 0.6, 0.27, L + 3.7); b.box(M.deck, 2.3, 0.12, 0.55, 0.6, 0.1, L + 4.2);
    b.add(M.snow, snowCap(2.6, 0.16, 1.2, 9, 5, 4), -2.2, 0.56, L + 2.6); b.add(M.snow, snowCap(1.4, 0.12, 1.0, 7, 4, 4), W + 1.3, 0.55, 5.6);
    // railing: front-left of the deck
    const rail = (x0, z0, x1, z1) => {
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.25));
      for (let i = 0; i <= n; i++) b.box(M.black, 0.06, 1.0, 0.06, lerp(x0, x1, i / n), 1.0, lerp(z0, z1, i / n));
      for (const y of [1.48, 0.95]) b.rod(M.black, V3(x0, y, z0), V3(x1, y, z1), 0.028, 4);
    };
    rail(-3.74, L + 0.1, -3.74, L + 3.34); rail(-3.74, L + 3.34, -0.6, L + 3.34); rail(1.9, L + 3.34, W + 2.14, L + 3.34);
    // chairs
    for (const [x, z, ry] of [[-2.4, L + 1.9, 0.25], [-0.9, L + 2.0, -0.2]]) b.frame(x, 0.5, z, ry, () => {
      b.box(M.warm, 0.62, 0.05, 0.62, 0, 0.36, 0.02, 0.14); b.box(M.warm, 0.62, 1.0, 0.05, 0, 0.78, -0.36, -0.36);
      for (const s of [-1, 1]) { b.box(M.warm, 0.1, 0.04, 0.8, s * 0.37, 0.6, 0); b.box(M.warm, 0.06, 0.6, 0.06, s * 0.36, 0.3, 0.32); b.box(M.warm, 0.06, 0.4, 0.06, s * 0.36, 0.2, -0.3); }
      b.add(M.snow, snowCap(0.5, 0.08, 0.5, x, 3, 3), 0, 0.42, 0.05);
    });
    b.cyl(M.black, 0.22, 0.22, 0.04, -1.65, 0.95, L + 2.5); b.cyl(M.black, 0.03, 0.03, 0.42, -1.65, 0.73, L + 2.5); b.cyl(M.white, 0.05, 0.045, 0.1, -1.6, 1.02, L + 2.5);
    // drifts against the walls
    b.sph(M.snow, 1, -W - 0.3, 0.1, -2.6, 0.9, 0.5, 1.7); b.sph(M.snow, 1, -W - AW - 0.2, 0.05, AZ, 0.7, 0.4, 1.9); b.sph(M.snow, 1, 0, 0.1, -L - 0.3, 3.0, 0.55, 0.9); b.sph(M.snow, 1, W + 0.2, 0.05, -4.2, 1.2, 0.5, 1.0);
  }, 0, 0, CABIN.S);
  // ridge snow + icicles (in cabin space)
  {
    const ridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 2 * L + 0.4, 4, 10).rotateX(Math.PI / 2), M.snow);
    ridge.position.set(0, RH + 0.28, 0); ridge.scale.set(1.5, 1, 1); ridge.castShadow = true; ridge.userData.ridge = true; cabinGroup.add(ridge); roofSnow.push(ridge);
    const N = 120, r = rng(8), ic = new THREE.InstancedMesh(new THREE.ConeGeometry(0.028, 1, 5).translate(0, -0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0xcfe9f7, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.8, emissive: 0x223844, emissiveIntensity: 0.4 }), N);
    const d = new THREE.Object3D(), ey = RH - (W + 0.5) * tanA;
    for (let i = 0; i < N; i++) {
      if (i < 90) { const s = i % 2 ? 1 : -1; d.position.set(s * (W + 0.5), ey + 0.02, (r() - 0.5) * (2 * L + 0.8)); }
      else if (i < 106) { const x = (r() - 0.5) * 2 * W; d.position.set(x, WH + (W - Math.abs(x)) * tanA - 0.12, L + 0.1); }
      else d.position.set(W + 0.95, 3.14, 1.45 + r() * 1.7);
      const len = 0.1 + Math.pow(r(), 2.5) * 0.55; d.scale.set(0.7 + len, len, 0.7 + len); d.updateMatrix(); ic.setMatrixAt(i, d.matrix);
    }
    cabinGroup.add(ic);
    const glass = new THREE.Mesh(new THREE.ShapeGeometry(gable(0.05)), new THREE.MeshStandardMaterial({ color: 0xffc27a, transparent: true, opacity: 0.10, roughness: 0.05, metalness: 0.2, emissive: 0xff9a40, emissiveIntensity: 0.22, depthWrite: false }));
    glass.position.z = L - 0.02; cabinGroup.add(glass);
  }

  // ---------- things on the ice (world space) ----------
  const on = (x, z, ry, fn) => b.frame(x, floeH(x, z), z, ry, fn);
  const catenary = (a, c, sag, n = 14) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n, p = a.clone().lerp(c, t); p.y -= 4 * sag * t * (1 - t); pts.push(p); } return pts; };
  const wire = (mat, pts, r = 0.012) => b.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, r, 4));
  // string lights
  const poleTop = (x, z, h) => V3(x, floeH(x, z) + h, z);
  const poles = [[-11.8, 9.6, 3.0], [-15.2, 5.6, 3.0], [-17.2, 0.4, 3.1]];
  for (const [x, z, h] of poles) on(x, z, 0, () => { b.cyl(M.dark, 0.07, 0.09, h + 0.1, 0, h / 2, 0, 0, 0, 0, 6); b.add(M.snow, snowCap(0.24, 0.1, 0.24, 1, 2, 2), 0, h + 0.1, 0); });
  const chain = [fromCabin(-W - 0.4, 3.25, L + 0.3), ...poles.map(p => poleTop(...p))];
  const bulbs = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const pts = catenary(chain[i], chain[i + 1], 0.55, 16); wire(M.black, pts);
    const cv = new THREE.CatmullRomCurve3(pts), n = Math.round(chain[i].distanceTo(chain[i + 1]) / 0.7);
    for (let k = 1; k < n; k++) bulbs.push(cv.getPoint(k / n).add(V3(0, -0.07, 0)));
  }
  {
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), M.lamp, bulbs.length), d = new THREE.Object3D();
    bulbs.forEach((p, i) => { d.position.copy(p); d.updateMatrix(); im.setMatrixAt(i, d.matrix); addHalo(p, [1.0, 0.72, 0.36], 0.8, 0.15).soft = 0.5; });
    group.add(im);
  }
  // hanging lantern on the last pole + rope fence
  const lanternPos = poleTop(-17.2, 0.4, 2.3).add(V3(0.45, 0, 0));
  b.box(M.dark, 0.6, 0.06, 0.06, -16.9, lanternPos.y + 0.45, 0.4); { const { x: lx, y: ly, z: lz } = lanternPos;   // storm lantern: glass, cage, cap
    b.cyl(M.glow, 0.10, 0.12, 0.30, lx, ly, lz, 0, 0, 0, 8); b.cyl(M.black, 0.04, 0.17, 0.10, lx, ly + 0.21, lz, 0, 0, 0, 8); b.cyl(M.black, 0.15, 0.13, 0.07, lx, ly - 0.19, lz, 0, 0, 0, 8);
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.box(M.black, 0.018, 0.32, 0.018, lx + dx * 0.105, ly, lz + dz * 0.105);
    b.box(M.black, 0.015, 0.2, 0.015, lx, ly + 0.36, lz); }
  addHalo(lanternPos, [1.0, 0.6, 0.25], 3.2, 0.25);
  const fence = [[-5.5, 13.6], [-9.5, 13.8], [-13.4, 12.0], [-16.4, 8.6], [-18.6, 4.0]];
  fence.forEach(([x, z]) => on(x, z, 0, () => { b.cyl(M.dark, 0.06, 0.07, 1.0, 0, 0.45, 0, 0, 0, 0, 6); b.add(M.snow, snowCap(0.18, 0.07, 0.18, 2, 2, 2), 0, 0.98, 0); }));
  for (let i = 0; i < fence.length - 1; i++) wire(M.rope, catenary(poleTop(fence[i][0], fence[i][1], 0.8), poleTop(fence[i + 1][0], fence[i + 1][1], 0.8), 0.28, 8), 0.022);
  // clothes line with a few woollens between cabin corner and first fence post
  {
    const a = fromCabin(-W - 0.2, 2.2, L - 0.2), c = poleTop(-9.5, 13.8, 0.95).add(V3(0, 1.0, 0));
    b.cyl(M.dark, 0.05, 0.05, 2.0, -9.5, floeH(-9.5, 13.8) + 1.0, 13.8, 0, 0, 0, 6);
    const pts = catenary(a, c, 0.3, 10); wire(M.rope, pts, 0.012);
    [[3, M.red], [4, M.white], [6, M.cushion], [7, M.red]].forEach(([i, m]) => b.box(m, 0.03, 0.5, 0.24, pts[i].x, pts[i].y - 0.27, pts[i].z, 0, CABIN.ry + 1.2, 0));
  }
  // wind turbine
  const turb = V3(10.5, floeH(10.5, -6.5), -6.5), TH = 7.2;
  on(10.5, -6.5, 0, () => {
    b.cyl(M.metal, 0.06, 0.09, TH, 0, TH / 2, 0, 0, 0, 0, 8); b.box(M.grey, 0.8, 0.3, 0.8, 0, 0.1, 0); b.add(M.snow, snowCap(0.9, 0.16, 0.9, 6, 3, 3), 0, 0.3, 0);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; b.rod(M.black, V3(0, TH * 0.62, 0), V3(Math.cos(a) * 3.6, 0.05, Math.sin(a) * 3.6), 0.012, 3); }
    b.box(M.white, 0.2, 0.2, 0.7, 0, TH + 0.05, 0.05); b.box(M.red, 0.03, 0.5, 0.5, 0, TH + 0.12, -0.5);
  });
  const rotor = new THREE.Group(); rotor.position.set(turb.x, turb.y + TH + 0.05, turb.z + 0.45);
  for (let i = 0; i < 3; i++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.03).translate(0, 0.78, 0), M.white); bl.rotation.z = i * 2.094; bl.rotation.y = 0.15; rotor.add(bl); }
  rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.white)); group.add(rotor);
  // flag pole with pennant
  const flagP = V3(7.6, floeH(7.6, 5.2), 5.2), FH = 6.2;
  on(7.6, 5.2, 0, () => {
    b.cyl(M.metal, 0.045, 0.06, FH, 0, FH / 2, 0, 0, 0, 0, 8); b.sph(M.metal, 0.08, 0, FH + 0.04, 0);
    for (let i = 0; i < 4; i++) b.box(M.grey, 0.5, 0.22, 0.34, Math.cos(i * 1.57) * 0.3, 0.08, Math.sin(i * 1.57) * 0.3, 0, -i * 1.57, 0);
  });
  const flagGeo = new THREE.PlaneGeometry(1.9, 1.0, 14, 5); flagGeo.translate(0.95, 0, 0);
  {
    const c = [], p = flagGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = p.getY(i); (Math.abs(v) < 0.18) ? c.push(0.9, 0.92, 0.95) : c.push(0.88, 0.36, 0.1); }
    flagGeo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  }
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.position.set(flagP.x, flagP.y + FH - 0.6, flagP.z); flag.castShadow = true; group.add(flag);
  const flagBase = flagGeo.attributes.position.array.slice();
  // sled
  on(-9.0, 10.6, 0.5, () => {
    for (const s of [-1, 1]) {
      const pts = [V3(-1.1, 0.06, s * 0.3), V3(0.7, 0.06, s * 0.3), V3(1.05, 0.14, s * 0.3), V3(1.22, 0.36, s * 0.3), V3(1.12, 0.52, s * 0.3)];
      b.add(M.warm, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.035, 5));
      for (const x of [-0.8, 0, 0.6]) b.box(M.warm, 0.05, 0.3, 0.05, x, 0.2, s * 0.3);
    }
    for (let i = 0; i < 5; i++) b.box(M.warm, 1.9, 0.03, 0.1, -0.15, 0.36, -0.28 + i * 0.14);
    b.box(M.red, 0.7, 0.2, 0.5, -0.5, 0.48, 0); b.add(M.snow, snowCap(0.75, 0.1, 0.55, 3, 3, 3), -0.5, 0.6, 0);
    wire(M.rope, [V3(1.12, 0.5, 0.3), V3(1.6, 0.1, 0.1), V3(2.1, 0.03, -0.2), V3(1.12, 0.5, -0.3)], 0.015);
  });
  // crates + barrel
  on(13.5, 9.0, 0.3, () => {
    for (const [x, y, z, s, ry] of [[0, 0.4, 0, 0.9, 0], [1.05, 0.33, 0.3, 0.7, 0.4], [0.15, 1.1, 0.05, 0.6, 0.7], [-1.2, 0.3, 0.9, 0.6, 1.1]]) {
      b.box(M.crate, s, s, s, x, y - 0.05, z, 0, ry, 0);
      b.frame(x, y - 0.05 + s / 2, z, ry, () => b.add(M.snow, snowCap(s * 1.02, 0.14, s * 1.02, s * 9, 3, 3), 0, 0.05, 0));
    }
    b.cyl(M.red, 0.3, 0.3, 0.85, 1.6, 0.4, -0.9); b.add(M.snow, snowCap(0.6, 0.12, 0.6, 4, 3, 3), 1.6, 0.86, -0.9);
    b.box(M.black, 0.16, 0.34, 0.16, 0.6, 0.18, 1.1); b.box(M.glow, 0.1, 0.2, 0.1, 0.6, 0.2, 1.1); addHalo(b.toWorld(0.6, 0.25, 1.1), [1.0, 0.6, 0.25], 2.0, 0.25);
  });
  // upturned dinghy
  on(14.5, -1.5, 0.9, () => {
    b.add(M.red, new THREE.SphereGeometry(1, 14, 8, 0, 6.283, 0, 1.5708), 0, 0.0, 0, 0, 0, 0, 0.8, 0.62, 1.9);
    b.box(M.white, 0.06, 0.1, 3.5, 0, 0.6, 0); b.add(M.snow, snowCap(1.0, 0.18, 2.6, 2, 4, 6), 0.15, 0.56, 0, 0, 0, -0.25);
    b.sph(M.snow, 1, 0, 0, 0, 1.5, 0.22, 2.4);
  });
  // ice-fishing hole
  const hole = V3(4.5, floeH(4.5, 12.5), 12.5);
  on(4.5, 12.5, 0, () => {
    b.add(M.hole, new THREE.CircleGeometry(0.6, 20).rotateX(-Math.PI / 2), 0, 0.06, 0);
    b.add(M.snow, new THREE.TorusGeometry(0.72, 0.16, 6, 20).rotateX(Math.PI / 2), 0, 0.03, 0);
    b.cyl(M.warm, 0.2, 0.2, 0.05, 1.1, 0.42, 0.2); for (let i = 0; i < 3; i++) b.cyl(M.warm, 0.02, 0.02, 0.42, 1.1 + Math.cos(i * 2.1) * 0.14, 0.2, 0.2 + Math.sin(i * 2.1) * 0.14, 0, 0, 0, 5);
    b.rod(M.warm, V3(0.75, 0.05, -0.5), V3(0.1, 0.85, -0.05), 0.014, 4); b.rod(M.white, V3(0.1, 0.85, -0.05), V3(0.02, 0.08, 0), 0.004, 3);
    b.rod(M.warm, V3(0.6, 0.02, -0.75), V3(0.9, 0.5, -0.25), 0.02, 4); b.rod(M.warm, V3(1.0, 0.02, -0.45), V3(0.6, 0.5, -0.5), 0.02, 4);
    b.cyl(M.metal, 0.15, 0.12, 0.28, -0.9, 0.16, 0.5); b.box(M.red, 0.34, 0.2, 0.22, -0.8, 0.12, -0.7);
    b.box(M.black, 0.15, 0.3, 0.15, 0.2, 0.2, 1.05); b.box(M.glow, 0.09, 0.18, 0.09, 0.2, 0.2, 1.05); addHalo(b.toWorld(0.2, 0.25, 1.05), [1.0, 0.6, 0.25], 1.8, 0.25);
  });
  // drifts
  { const r = rng(21); for (let i = 0; i < 16; i++) { const a = r() * 6.283, d = 6 + r() * 12, x = Math.cos(a) * d, z = Math.sin(a) * d; const [lx, lz] = toCabin(x, z); if (Math.abs(lx) < 6.5 && lz > -6 && lz < 10) continue; b.sph(M.snow, 1, x, floeH(x, z) - 0.12, z, 1.2 + r() * 1.6, 0.26 + r() * 0.2, 1 + r() * 1.3, 18); } }
  b.build(group);

  // footprints
  {
    const paths = [[fromCabin(W + 3.4, 0, 2.3), hole.clone().add(V3(0.6, 0, -1.2))], [fromCabin(W + 3.4, 0, 2.0), V3(12.5, 0, 8.6)], [fromCabin(0.6, 0, L + 4.7), V3(-8.2, 0, 11.4)], [fromCabin(W + 3.3, 0, 2.6), V3(9.9, 0, -5.9)], [fromCabin(W + 3.3, 0, 1.8), fromCabin(W + 2.4, 0, -1.2)]];
    const list = [], r = rng(4);
    for (const [a, c] of paths) {
      const d = c.clone().sub(a), len = Math.hypot(d.x, d.z), n = Math.floor(len / 0.42), ang = Math.atan2(d.x, d.z), bend = (r() - 0.5) * 2.5;
      for (let i = 0; i < n; i++) { const t = i / n, s = i % 2 ? 1 : -1; const off = Math.sin(t * Math.PI) * bend + s * 0.13; const x = a.x + d.x * t + Math.cos(ang) * off, z = a.z + d.z * t - Math.sin(ang) * off; list.push([x, z, ang + (r() - 0.5) * 0.3]); }
    }
    const im = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3f5f85, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), list.length);
    const o = new THREE.Object3D();
    list.forEach(([x, z, a], i) => { o.position.set(x, floeH(x, z) + 0.03, z); o.rotation.set(0, a, 0); o.scale.set(0.2, 1, 0.42); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    group.add(im);
  }

  // ---------- lights ----------
  const spot = new THREE.SpotLight(0xffa45a, 300, 50, 1.15, 1, 1.9);
  spot.position.copy(fromCabin(0, 3.2, 1.5)); spot.target.position.copy(fromCabin(0, 0.2, 14)); group.add(spot, spot.target);
  const porch = new THREE.PointLight(0xffb070, 7, 14, 1.8); porch.position.copy(fromCabin(W + 0.8, 2.5, 1.3)); group.add(porch);
  const lant = new THREE.PointLight(0xff9a50, 26, 16, 1.8); lant.position.copy(lanternPos); group.add(lant);
  const sideWin = new THREE.PointLight(0xff9a50, 5, 10, 1.8); sideWin.position.copy(fromCabin(W + 1.2, 2.2, -1.6)); group.add(sideWin);
  const annexWin = new THREE.PointLight(0xff9a50, 9, 11, 1.8); annexWin.position.copy(fromCabin(-W - AW / 2, 1.9, AZ + AD / 2 + 0.9)); group.add(annexWin);
  addHalo(fromCabin(-W - AW / 2, 1.95, AZ + AD / 2), [1.0, 0.6, 0.25], 2.6, 0.03).soft = 0.14;
  addHalo(fromCabin(W + 0.2, 2.35, 1.25), [1.0, 0.75, 0.45], 2.6, 0.05);
  addHalo(fromCabin(1.3, 3.0, 2.9), [1.0, 0.8, 0.5], 2.4, 0.03).soft = 0.4;
  addHalo(fromCabin(0, 2.6, L + 0.2), [1.0, 0.55, 0.2], 12, 0.04).soft = 0.08;

  const tmp = new THREE.Vector3();
  return {
    group, halos, chimneyTop, floe, cabinGroup, hole,
    waterLights: [fromCabin(0, 2.6, L + 0.5), lanternPos, fromCabin(W + 0.8, 2.5, 1.3)],
    update(t, dt, wx) {
      rotor.rotation.z -= dt * (1.5 + wx.wind * 16);
      const p = flagGeo.attributes.position, w = 2 + wx.wind * 7, amp = 0.05 + wx.wind * 0.1;
      for (let i = 0; i < p.count; i++) {
        const x = flagBase[i * 3], y = flagBase[i * 3 + 1];
        p.setZ(i, Math.sin(x * 4.2 - t * w + y * 1.5) * amp * x * 1.6 + Math.sin(x * 9 - t * w * 1.7) * 0.02 * x);
        p.setY(i, y - x * x * (0.16 - wx.wind * 0.13) + Math.sin(x * 3 - t * w * 0.8) * 0.03 * x);
      }
      p.needsUpdate = true; flagGeo.computeVertexNormals();
      flag.rotation.y = -0.6 + Math.sin(t * 0.3) * 0.15;
      const fl = 1 + Math.sin(t * 9.1) * 0.04 + Math.sin(t * 23.7) * 0.03;
      spot.intensity = 300 * fl; lant.intensity = 26 * (1 + Math.sin(t * 13.3) * 0.12 + Math.sin(t * 31) * 0.06);
      // thaw: floe sinks a touch, melt pools spread, roof sheds snow, cracks open
      floeGroup.position.y = -0.22 * wx.thaw;
      uThaw.value = wx.thaw; melt.material.opacity = Math.min(0.22, wx.thaw * 0.4); melt.position.y = 0.8 + 0.25 * wx.thaw; melt.visible = wx.thaw > 0.01;
      cracks.material.opacity = Math.min(1, 0.12 + wx.crack * 0.85);
      roofSnow.forEach(s => { if (s.userData.ridge) s.scale.set(1.5 - 0.5 * wx.thaw, 1 - 0.7 * wx.thaw, 1); else s.scale.y = 1 - 0.72 * wx.thaw; });
      M.snow.color.setRGB(lerp(0.86, 0.66, wx.thaw), lerp(0.90, 0.76, wx.thaw), lerp(0.97, 0.86, wx.thaw));
    },
  };
}
