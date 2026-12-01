// Northlight — icebergs, drifting ice, the boat, gulls and buoys.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Builder, snowCap, textTexture, noiseTexture, fbm, vnoise, smooth, lerp, rng } from './util.js';
import { waveHeight, floeRadius } from './sky.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- icebergs ----------
// smooth-shaded ice: snow settles on the flatter tops, the flanks grade from deep teal at the waterline to pale blue
function colorize(g, seed) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = n.getY(i);
    const snow = smooth(0.34, 0.58, ny + (fbm(x * 0.33 + seed, z * 0.33, 3) - 0.5) * 0.7 + (fbm(x * 1.3, z * 1.3 + seed, 2) - 0.5) * 0.25) * smooth(0.4, 2.2, y);
    const streak = 0.72 + 0.56 * fbm(x * 0.5 + y * 0.9, z * 0.5 + seed, 3), d = smooth(0, 9, y) * (0.55 + 0.45 * Math.max(ny, 0));
    const s = 0.86 + 0.14 * vnoise(x * 0.8, z * 0.8 + seed);
    c[i * 3] = lerp(lerp(0.025, 0.13, d) * streak, 0.80 * s, snow); c[i * 3 + 1] = lerp(lerp(0.15, 0.33, d) * streak, 0.88 * s, snow); c[i * 3 + 2] = lerp(lerp(0.26, 0.52, d) * streak, 1.0 * s, snow);
    uv[i * 2] = x * 0.045 + y * 0.03; uv[i * 2 + 1] = z * 0.045 + y * 0.03;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function heightBerg(size, N, hf, seed) {
  const g = new THREE.PlaneGeometry(size * 2, size * 2, N, N).rotateX(-Math.PI / 2), p = g.attributes.position, r = rng(seed), cell = size * 2 / N;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (r() - 0.5) * cell * 0.35, z = p.getZ(i) + (r() - 0.5) * cell * 0.35;
    p.setXYZ(i, x, hf(x, z), z);
  }
  return colorize(g, seed);
}
function jagged(peaks, size, seed) {
  return heightBerg(size, 64, (x, z) => {
    let h = -4;
    const wx = x + (fbm(x * 0.09 + seed, z * 0.09, 3) - 0.5) * 9, wz = z + (fbm(x * 0.09, z * 0.09 + seed, 3) - 0.5) * 9;
    const ridge = 1 - Math.abs(vnoise(x * 0.17 + seed, z * 0.17) * 2 - 1), fine = 1 - Math.abs(vnoise(x * 0.5, z * 0.5 + seed) * 2 - 1), ledge = 1 - Math.abs(vnoise(x * 1.1 + seed, z * 1.1) * 2 - 1);
    for (const [px, pz, ph, pw] of peaks) {
      const d = Math.hypot(wx - px, wz - pz) / pw;
      h = Math.max(h, ph * 0.74 * Math.pow(Math.max(0, 1 - d), 0.95) * (0.50 + 0.5 * ridge + 0.28 * fine + 0.16 * ledge) + (d < 1.25 ? 2.2 * (1.25 - d) * fine : 0) - (d > 1.2 ? 4 : 0));
    }
    return h;
  }, seed);
}
function tabular(a, bz, H, seed) {
  return heightBerg(Math.max(a, bz) * 1.15, 64, (x, z) => {
    const e = Math.pow(Math.abs(x / a), 4) + Math.pow(Math.abs(z / bz), 4) + (fbm(x * 0.07 + seed, z * 0.07, 3) - 0.5) * 0.9;
    const k = smooth(1.05, 0.72, e);
    const st = Math.floor(k * 4 + vnoise(x * 0.2, z * 0.2) * 0.8) / 4;
    return -4 + (H + 4) * lerp(k, Math.min(1, st), 0.55) + k * (fbm(x * 0.12, z * 0.12 + seed, 3) - 0.4) * 3.6 + (k > 0.2 && k < 0.97 ? (vnoise(x * 0.6, z * 0.6) - 0.5) * 2.4 : 0);
  }, seed);
}
function arch(R, tube, seed) {
  const pts = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (i / 10) * 1.06 - 0.09; pts.push(V3(Math.cos(a) * R, Math.sin(a) * R * 1.12 - 1.5, (vnoise(i * 0.7, seed) - 0.5) * 4)); }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, tube, 12, false), p = g.attributes.position, r = rng(seed);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (fbm(x * 0.25 + seed, y * 0.25 + z * 0.2, 3) - 0.45) * 0.9;
    const cx = x * 0, t = Math.atan2(y + 1.5, x), bx = Math.cos(t) * R, by = Math.sin(t) * R * 1.12 - 1.5, fat = 1 + 0.9 * Math.pow(Math.abs(Math.cos(t)), 3);
    p.setXYZ(i, bx + (x - bx) * k * fat, by + (y - by) * k * (1 + 0.2 * fat), z * k * fat);
  }
  return colorize(g, seed);
}
export function makeIcebergs() {
  const parts = [], put = (g, x, z, ry = 0, s = 1) => { g.rotateY(ry); g.scale(s, s, s); g.translate(x, 0, z); parts.push(g); };
  put(jagged([[0, 0, 27, 15], [11, 3, 17, 10], [-10, 5, 9, 9], [4, -9, 12, 9]], 26, 3), -42, -78, 0.2);
  put(jagged([[0, 0, 34, 16], [12, -2, 26, 11], [-11, 3, 15, 12], [3, 10, 10, 10]], 28, 7), 12, -168, -0.3);
  put(tabular(34, 15, 13, 5), 84, -122, 0.12);
  put(jagged([[-5, 0, 11, 7], [5, 1, 14, 7.5]], 15, 11), -72, -22, 0.3);
  put(jagged([[0, 0, 22, 14], [9, 6, 12, 9]], 22, 13), 150, -30, 1.0);
  put(arch(17, 4.2, 4), -125, 48, 1.15);
  put(jagged([[0, 0, 3.5, 9], [20, 2, 9, 8], [-19, -2, 11, 9]], 30, 17), -125, 48, 1.15 + Math.PI / 2 * 0 , 1);
  put(jagged([[0, 0, 24, 15], [-12, 5, 14, 10]], 24, 19), 70, 150, 2.0);
  put(tabular(26, 13, 9, 9), -70, 170, 0.7);
  put(jagged([[0, 0, 30, 17], [14, 4, 16, 11]], 28, 23), -210, -120, 0.5);
  put(jagged([[0, 0, 20, 12], [-9, -5, 13, 9]], 20, 29), 190, 110, 0.5);
  put(tabular(40, 18, 14, 31), 230, -210, -0.4);
  const bump = noiseTexture(256, 0.09);
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, emissive: 0x0b3a50, emissiveIntensity: 0.30, bumpMap: bump, bumpScale: 5 }));
  // craggy, rimed ice: world-space detail over the vertex colours, and half-faceted normals so the faces catch the light like broken ice
  mesh.material.onBeforeCompile = sh => {
    sh.uniforms.uDet = { value: bump };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position; vWN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; varying vec3 vWN; uniform sampler2D uDet;
      float tri(vec3 p, vec3 n){ vec3 w = pow(abs(n), vec3(4.)); w /= (w.x+w.y+w.z); return texture2D(uDet,p.yz).r*w.x + texture2D(uDet,p.xz).r*w.y + texture2D(uDet,p.xy).r*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 wn = normalize(vWN);
        float a = tri(vWP*0.021, wn), b = tri(vWP*0.071+3.7, wn), c = tri(vWP*0.23+1.3, wn);
        float crag = a*0.45 + b*0.35 + c*0.20, ridged = 1.-abs(b*2.-1.);
        float isSnow = smoothstep(0.40, 0.75, diffuseColor.r);
        float lift = smoothstep(0., 7., vWP.y);
        vec3 ice = mix(vec3(0.012,0.12,0.20), vec3(0.13,0.46,0.58), smoothstep(0.30,0.72,crag)*(0.45+0.55*lift));
        ice = mix(ice, vec3(0.52,0.80,0.88), smoothstep(0.60,0.82, ridged*0.55 + c*0.55)*0.55);       // rime veins
        float sn = clamp(isSnow*1.15 + smoothstep(0.50,0.68, wn.y*0.55 + crag*0.85 - 0.08)*lift - (1.-c)*0.30, 0., 1.);
        diffuseColor.rgb = mix(ice, vec3(0.84,0.91,1.0)*(0.80+0.20*c), sn); }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      { vec3 fN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, fN, 0.55)); }`);
  };
  return mesh;
}

// ---------- drifting ice ----------
export function makeIceBits(count = 150) {
  const r = rng(77), sh = new THREE.Shape(), n = 7;
  for (let i = 0; i < n; i++) { const a = i / n * 6.283, q = 0.75 + r() * 0.5; i ? sh.lineTo(Math.cos(a) * q, Math.sin(a) * q) : sh.moveTo(q, 0); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 1 }).rotateX(-Math.PI / 2).translate(0, -0.36, 0);
  const p = g.attributes.position, c = [];
  for (let i = 0; i < p.count; i++) { const t = smooth(-0.1, 0.2, p.getY(i)); c.push(lerp(0.18, 0.84, t), lerp(0.62, 0.92, t), lerp(0.72, 1.0, t)); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, emissive: 0x18404c, emissiveIntensity: 0.35 }), count);
  const items = [];
  for (let i = 0; i < count; i++) {
    const near = i < count * 0.5, a = r() * 6.283, d = near ? 27 + r() * r() * 60 : 60 + r() * 330;
    items.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: (0.45 + r() * r() * (near ? 1.5 : 4.5)), sx: 0.8 + r() * 0.6, ry: r() * 6.283, w: (r() - 0.5) * 0.05 });
  }
  const o = new THREE.Object3D();
  mesh.frustumCulled = false;
  return {
    mesh, update(t, dt, wx) {
      const dx = dt * (0.12 + wx.wind * 0.5), dz = dt * 0.05;
      for (let i = 0; i < count; i++) {
        const it = items[i]; it.x += dx; it.z += dz;
        if (it.x > 400) it.x -= 800; if (it.z > 400) it.z -= 800;
        // slide around the floe instead of through it
        const d = Math.hypot(it.x, it.z), lim = floeRadius(Math.atan2(it.z, it.x)) + 2.5 + it.s;
        if (d < lim) { it.x *= lim / d; it.z *= lim / d; }
        const h = waveHeight(it.x, it.z), hx = waveHeight(it.x + 1, it.z) - h, hz = waveHeight(it.x, it.z + 1) - h;
        o.position.set(it.x, h, it.z); o.rotation.set(hz * 0.8, it.ry + t * it.w, -hx * 0.8); o.scale.set(it.s * it.sx, 0.4 + it.s * 0.12, it.s);
        o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- fishing boat ----------
export function makeBoat(addHalo) {
  const root = new THREE.Group(), std = o => new THREE.MeshStandardMaterial(o);
  const half = t => 2.15 * Math.min(1, 0.80 + 0.5 * t) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.42) / 0.58), 2.3)));
  const sheer = t => 1.25 + 1.0 * t * t * t + 0.18 * (1 - t) * (1 - t), keel = t => -0.85 + 1.2 * Math.pow(t, 6);
  const NS = 26, LEN = 14, pos = [], col = [], navy = [0.040, 0.070, 0.165], red = [0.36, 0.05, 0.04], white = [0.84, 0.87, 0.90], cap = [0.36, 0.22, 0.12];
  const ring = t => {
    const b = Math.max(half(t), 0.02), s = sheer(t), k = keel(t), z = (t - 0.5) * LEN;
    // antifouling red below the chine, navy topsides with a white rubbing strake, timber cap rail, pale inside of the bulwark
    const pr = [[0, k, red], [0.62, k + 0.3, red], [0.9, 0.2, red], [0.9, 0.2, navy], [0.955, s - 0.52, navy], [0.955, s - 0.52, white], [0.966, s - 0.41, white], [0.966, s - 0.41, navy], [0.995, s - 0.06, navy], [0.995, s - 0.06, cap], [1.0, s, cap], [0.95, s, cap], [0.95, s, white], [0.93, s - 0.38, white]];
    return pr.map(([f, y, c]) => ({ x: f * b, y: Math.max(y, k), z, c }));
  };
  const quad = (a, b2, c, d, flip) => { const L = flip ? [a, c, b2, b2, c, d] : [a, b2, c, b2, d, c]; for (const v of L) { pos.push(v.x, v.y, v.z); col.push(...v.c); } };
  for (let i = 0; i < NS; i++) {
    const A = ring(i / NS), B = ring((i + 1) / NS);
    for (let j = 0; j < A.length - 1; j++) for (const s of [1, -1]) {
      const m = v => ({ x: v.x * s, y: v.y, z: v.z, c: v.c });
      quad(m(A[j]), m(A[j + 1]), m(B[j]), m(B[j + 1]), s > 0);
    }
  }
  { const A = ring(0).map(v => ({ ...v, z: v.z - 0.002 })); for (let j = 0; j < 10; j++) { const m = v => ({ x: -v.x, y: v.y, z: v.z, c: v.c }); quad(m(A[j]), m(A[j + 1]), A[j], A[j + 1], true); } }   // transom (kept apart so its edge stays crisp)
  let hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hg = mergeVertices(hg, 1e-4); hg.computeVertexNormals();   // welded, so the plating is smooth within each colour band
  const hull = new THREE.Mesh(hg, std({ vertexColors: true, roughness: 0.42, metalness: 0.1, side: THREE.DoubleSide })); root.add(hull);
  // deck
  const dsh = new THREE.Shape(); for (let i = 0; i <= NS; i++) { const t = i / NS; dsh[i ? 'lineTo' : 'moveTo'](half(t) * 0.93, (t - 0.5) * LEN); } for (let i = NS; i >= 0; i--) { const t = i / NS; dsh.lineTo(-half(t) * 0.93, (t - 0.5) * LEN); }
  const M = {
    deck: std({ color: 0x7d6148, roughness: 0.9, side: THREE.DoubleSide }), white: std({ color: 0xdfe4e8, roughness: 0.55 }), red: std({ color: 0x9a1f18, roughness: 0.6 }), yellow: std({ color: 0xd9a21e, roughness: 0.55 }),
    black: std({ color: 0x0b0d10, roughness: 0.7 }), orange: std({ color: 0xe2571d, roughness: 0.6 }), wood: std({ color: 0x6c4226, roughness: 0.8 }), metal: std({ color: 0x9aa4ab, roughness: 0.4, metalness: 0.7 }),
    win: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.7, 0.6) }), lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 2) }), green: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 3, 0.9) }),
    snow: std({ color: 0xdbe6f7, roughness: 0.95 }),
  };
  const b = new Builder();
  b.add(M.deck, new THREE.ShapeGeometry(dsh).rotateX(Math.PI / 2), 0, 0.92, 0);
  // wheelhouse
  b.box(M.white, 2.3, 2.1, 2.7, 0, 2.0, 1.4); b.box(M.red, 2.7, 0.14, 3.1, 0, 3.12, 1.4); b.add(M.snow, snowCap(2.5, 0.16, 2.9, 3, 4, 4), 0, 3.25, 1.4);
  for (const s of [-1, 1]) { b.box(M.win, 0.04, 0.55, 0.5, s * 1.16, 2.45, 2.1); b.box(M.win, 0.04, 0.55, 0.5, s * 1.16, 2.45, 1.4); b.box(M.wood, 0.05, 1.5, 0.6, s * 1.16, 1.75, 0.5); }
  b.box(M.win, 1.7, 0.55, 0.04, 0, 2.45, 2.76); b.box(M.win, 0.5, 0.5, 0.04, -0.6, 2.4, 0.04);
  for (const s of [-1, 1]) { for (const z of [2.1, 1.4]) b.box(M.black, 0.03, 0.67, 0.62, s * 1.153, 2.45, z); b.box(M.black, 0.06, 0.6, 0.05, s * 0.29, 2.45, 2.765); }   // window frames, mullions
  b.box(M.black, 1.82, 0.67, 0.03, 0, 2.45, 2.753); b.box(M.white, 2.5, 0.08, 2.9, 0, 0.98, 1.4);
  b.cyl(M.black, 0.23, 0.27, 1.7, 0.5, 1.77, -0.55, 0, 0, 0, 12); b.cyl(M.red, 0.262, 0.268, 0.24, 0.5, 2.25, -0.55, 0, 0, 0, 12);   // funnel
  b.box(M.wood, 0.75, 0.38, 0.52, -0.95, 1.11, -4.5); b.box(M.wood, 0.75, 0.38, 0.52, 0.75, 1.11, -4.35); b.box(M.snow, 0.66, 0.06, 0.44, -0.95, 1.32, -4.5);   // fish boxes
  b.add(M.orange, new THREE.TorusGeometry(0.26, 0.07, 6, 14), 1.2, 2.0, 0.45, 0, Math.PI / 2, 0);
  b.cyl(M.white, 0.22, 0.22, 0.7, 0.5, 3.45, 0.9, 0, 0, Math.PI / 2); b.box(M.metal, 1.3, 0.06, 0.12, 0, 3.8, 1.9); b.cyl(M.metal, 0.03, 0.03, 0.6, 0, 3.5, 1.9);
  // mast
  b.cyl(M.yellow, 0.07, 0.09, 6.2, 0, 4.0, 3.6, 0, 0, 0, 8); b.box(M.yellow, 2.0, 0.07, 0.07, 0, 5.6, 3.6); b.sph(M.lamp, 0.09, 0, 7.15, 3.6);
  b.rod(M.black, V3(0, 7.0, 3.6), V3(0, 1.9, 6.7), 0.012, 3); b.rod(M.black, V3(0, 7.0, 3.6), V3(0, 3.2, 1.4), 0.012, 3); b.rod(M.black, V3(0, 5.6, 3.6), V3(1.1, 3.2, 2.2), 0.01, 3);
  b.rod(M.yellow, V3(0, 1.7, 3.78), V3(0, 4.9, 6.1), 0.055, 6); b.rod(M.black, V3(0, 7.0, 3.6), V3(0, 4.9, 6.1), 0.01, 3); b.rod(M.black, V3(0, 7.0, 3.6), V3(0, 4.45, -5.9), 0.01, 3);   // derrick, topping lift, triatic stay
  b.cyl(M.metal, 0.012, 0.012, 2.6, 0.9, 4.4, 0.4); b.cyl(M.metal, 0.012, 0.012, 2.0, -0.8, 4.1, 0.6);
  // gantry + net drum
  for (const s of [-1, 1]) b.rod(M.yellow, V3(s * 1.65, 0.9, -5.2), V3(s * 1.35, 4.3, -5.9), 0.1, 6);
  b.box(M.yellow, 3.0, 0.2, 0.2, 0, 4.35, -5.9); b.box(M.black, 0.5, 0.14, 0.2, 0.9, 4.2, -5.75); b.sph(M.lamp, 0.08, 0.9, 4.12, -5.7);
  b.cyl(M.black, 0.44, 0.44, 1.8, 0, 1.48, -3.0, 0, 0, Math.PI / 2, 14); b.cyl(M.metal, 0.6, 0.6, 0.06, 0.92, 1.48, -3.0, 0, 0, Math.PI / 2, 14); b.cyl(M.metal, 0.6, 0.6, 0.06, -0.92, 1.48, -3.0, 0, 0, Math.PI / 2, 14);
  for (let i = 0; i < 5; i++) b.sph(M.orange, 0.15, -0.64 + i * 0.32, 1.98, -2.92, 1, 1, 1, 8);
  b.add(M.snow, snowCap(1.5, 0.1, 0.5, 6, 4, 3), 0, 1.9, -3.2);
  b.rod(M.black, V3(0.6, 4.3, -5.9), V3(0.4, 1.9, -3.1), 0.015, 3); b.rod(M.black, V3(-0.6, 4.3, -5.9), V3(-0.4, 1.9, -3.1), 0.015, 3);
  b.box(M.wood, 0.14, 0.9, 0.5, 1.6, 1.5, -6.4); b.box(M.wood, 0.14, 0.9, 0.5, -1.6, 1.5, -6.4);
  // bow rail, tyres, snow
  for (let i = 0; i <= 8; i++) { const t = 0.62 + i * 0.045; for (const s of [-1, 1]) b.cyl(M.metal, 0.015, 0.015, 0.55, s * half(t) * 0.95, sheer(t) + 0.27, (t - 0.5) * LEN, 0, 0, 0, 4); }
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const t0 = 0.62 + i * 0.045, t1 = t0 + 0.045; b.rod(M.metal, V3(s * half(t0) * 0.95, sheer(t0) + 0.54, (t0 - 0.5) * LEN), V3(s * half(t1) * 0.95, sheer(t1) + 0.54, (t1 - 0.5) * LEN), 0.015, 4); }
  for (const s of [-1, 1]) for (const t of [0.18, 0.34, 0.5]) b.add(M.black, new THREE.TorusGeometry(0.27, 0.11, 6, 12), s * (half(t) + 0.1), 0.75, (t - 0.5) * LEN, 0, Math.PI / 2, 0);
  b.add(M.snow, snowCap(2.2, 0.12, 2.6, 2, 4, 4), 0, 0.98, 4.5); b.add(M.snow, snowCap(1.2, 0.1, 1.6, 5, 3, 3), -0.6, 0.97, -1.2);
  b.box(M.green, 0.1, 0.12, 0.12, 1.2, 3.3, 2.6);
  // name boards
  const nameTex = textTexture((g, w, h) => {
    g.fillStyle = '#10161f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e9edf2'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#f1f3f5'; g.font = '700 58px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NORDLYS · TR-47', w / 2, h / 2 + 4);
  }, 640, 128);
  const nameMat = new THREE.MeshStandardMaterial({ map: nameTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: nameTex, emissiveIntensity: 0.25 });
  const stern = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.46), nameMat); stern.position.set(0, 0.95, -LEN / 2 - 0.02); stern.rotation.y = Math.PI; root.add(stern);
  for (const s of [-1, 1]) {
    const t = 0.80, dz = 0.02 * LEN, ang = Math.atan2(half(t + 0.02) - half(t - 0.02), 2 * dz);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.4), nameMat); pl.position.set(s * (half(t) + 0.03) * 0.985, 1.25, (t - 0.5) * LEN); pl.rotation.y = s * (Math.PI / 2 - ang * 1); root.add(pl);
  }
  b.build(root).forEach(m => { m.castShadow = false; m.receiveShadow = false; });
  const light = new THREE.PointLight(0xffc27a, 22, 40, 1.8); light.position.set(0.9, 4.0, -5.4); root.add(light);
  const hl = [addHalo(V3(), [1.0, 0.85, 0.55], 3.4, 0.05), addHalo(V3(), [1.0, 0.8, 0.5], 2.8, 0.05), addHalo(V3(), [0.2, 1.0, 0.5], 1.6, 0)];
  const lp = [V3(0, 7.15, 3.6), V3(0.9, 4.1, -5.7), V3(1.2, 3.3, 2.6)];
  const st = { a: -0.55, pos: V3(), dir: V3(0, 0, 1), lightPos: V3(), mastPos: V3() };
  const RX = 64, RZ = 50;
  return {
    root, st, update(t, dt, wx) {
      st.a -= dt * 0.05;
      const x = Math.cos(st.a) * RX + 2, z = Math.sin(st.a) * RZ - 2, tx = Math.sin(st.a) * RX, tz = -Math.cos(st.a) * RZ, tl = Math.hypot(tx, tz);
      st.dir.set(tx / tl, 0, tz / tl);
      const h = waveHeight(x, z), hf = waveHeight(x + st.dir.x * 5, z + st.dir.z * 5), hb = waveHeight(x - st.dir.x * 5, z - st.dir.z * 5);
      const hl2 = waveHeight(x - st.dir.z * 2, z + st.dir.x * 2), hr = waveHeight(x + st.dir.z * 2, z - st.dir.x * 2);
      root.position.set(x, (h + hf + hb) / 3 + 0.05, z); st.pos.copy(root.position);
      root.rotation.set(0, 0, 0); root.rotation.order = 'YXZ';
      root.rotation.y = Math.atan2(st.dir.x, st.dir.z); root.rotation.x = -Math.atan2(hf - hb, 10) * 0.8; root.rotation.z = Math.atan2(hr - hl2, 4) * 0.7 + Math.sin(t * 0.9) * 0.02;
      root.updateMatrixWorld();
      lp.forEach((p, i) => hl[i].p.copy(p).applyMatrix4(root.matrixWorld));
      st.lightPos.copy(hl[1].p); st.mastPos.copy(hl[0].p);
    },
  };
}

// ---------- gulls ----------
export function makeGulls(n = 9) {
  const group = new THREE.Group(), r = rng(31);
  const plum = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x4a5866, emissiveIntensity: 0.16 });
  const G = [0.37, 0.42, 0.51], Gd = [0.27, 0.31, 0.40], W = [0.93, 0.95, 0.97], K = [0.04, 0.04, 0.055], U = [0.80, 0.83, 0.88];
  const tint = (g, f) => { const p = g.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i)); col.set(k, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g; };
  const mix3 = (a, b2, t) => [lerp(a[0], b2[0], t), lerp(a[1], b2[1], t), lerp(a[2], b2[2], t)];
  const bb = new Builder(), feathered = [];   // feathered parts carry vertex colours, so they skip the Builder's merge
  { // one smooth spindle from tail to crown (beak towards +z): white, with the grey mantle across the back
    const prof = [[0, -0.44], [0.035, -0.40], [0.075, -0.30], [0.112, -0.15], [0.132, 0.0], [0.128, 0.12], [0.104, 0.22], [0.08, 0.30], [0.078, 0.36], [0.07, 0.42], [0.046, 0.47], [0, 0.495]].map(([r2, y]) => new THREE.Vector2(r2, y));
    const g = new THREE.LatheGeometry(prof, 16).rotateX(Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) * 0.9 + 0.035 * smooth(0.16, 0.42, z) + 0.012 * smooth(-0.2, -0.44, z)); }
    g.computeVertexNormals();
    feathered.push(new THREE.Mesh(tint(g, (x, y, z) => mix3(W, G, smooth(0.035, 0.085, y) * smooth(-0.34, -0.22, z) * smooth(0.20, 0.08, z))), plum));
  }
  bb.add(new THREE.MeshStandardMaterial({ color: 0xe2a11c, roughness: 0.55 }), new THREE.ConeGeometry(0.027, 0.15, 8).rotateX(Math.PI / 2 + 0.12), 0, 0.022, 0.545);
  for (const s of [-1, 1]) bb.sph(new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.3 }), 0.012, s * 0.054, 0.062, 0.435, 1, 1, 1, 6);
  { // tail fan, scalloped
    const g = new THREE.BufferGeometry(), v = [0, 0.012, -0.30], N = 12, ix = [];
    for (let i = 0; i <= N; i++) { const a = (i / N - 0.5) * 0.95, R = 0.31 - (i % 2) * 0.022; v.push(Math.sin(a) * R, 0.004, -0.33 - Math.cos(a) * R); }
    for (let i = 1; i <= N; i++) ix.push(0, i + 1, i);
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); feathered.push(new THREE.Mesh(tint(g, () => W), plum));
  }
  const tmpG = new THREE.Group(); const bodyMeshes = [...bb.build(tmpG), ...feathered];
  // wings: thin cambered sections (leading edge, two points over the top, trailing edge, two underneath) lofted from root to tip
  const wing = rows => {
    const v = [], col = [], ix = [], N = 6;
    rows.forEach(([x, lead, trail, cols, y = 0]) => {
      const ch = lead - trail, th = 0.075 * ch;
      v.push(x, y, lead, x, y + th, lead - ch * 0.3, x, y + th * 0.5, lead - ch * 0.7, x, y, trail, x, y - th * 0.3, lead - ch * 0.3, x, y - th * 0.1, lead - ch * 0.7);
      col.push(...cols[0], ...cols[1], ...cols[2], ...cols[3], ...U, ...U);
    });
    for (let i = 0; i < rows.length - 1; i++) { const a = i * N, b2 = a + N; for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 5], [5, 4], [4, 0]]) ix.push(a + p, b2 + p, a + q, a + q, b2 + p, b2 + q); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  };
  const top = [G, G, Gd, W], ARM = 0.46;
  const inner = wing([[0, 0.16, -0.17, [W, G, Gd, W]], [0.12, 0.19, -0.16, top], [0.3, 0.215, -0.12, top], [ARM, 0.225, -0.085, top]]);
  const outer = wing([[0, 0.225, -0.085, top], [0.18, 0.18, -0.115, top, -0.004], [0.36, 0.085, -0.18, [G, Gd, K, K], -0.012], [0.5, -0.02, -0.235, [K, K, K, K], -0.022], [0.6, -0.125, -0.275, [K, K, W, W], -0.032], [0.665, -0.235, -0.295, [W, W, W, W], -0.04]]);
  const wingMat = plum;
  const gulls = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group(); bodyMeshes.forEach(m => g.add(new THREE.Mesh(m.geometry, m.material)));
    const wings = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.085, 0.075, 0.05); sh.scale.x = s;
      const wi = new THREE.Mesh(inner, wingMat), el = new THREE.Group(); el.position.x = ARM; el.add(new THREE.Mesh(outer, wingMat));
      sh.add(wi, el); g.add(sh); wings.push([sh, el, s]);
    }
    g.scale.setScalar(2.1);
    const ride = i === 0;
    gulls.push({
      g, wings, cx: ride ? 6 : (r() - 0.5) * 50, cz: ride ? 8 : (r() - 0.5) * 50, rx: ride ? 95 : 16 + r() * 45, rz: ride ? 62 : 14 + r() * 40,
      h: ride ? 15 : 6 + r() * 13, sp: (ride ? 0.085 : 0.12 + r() * 0.12) * (r() > 0.5 || ride ? 1 : -1), a: ride ? 1.9 : r() * 6.283, ph: r() * 10, pos: V3(), dir: V3(0, 0, 1),
    });
    group.add(g);
  }
  const fwd = V3();
  return {
    group, gulls, update(t, dt, wx) {
      for (const u of gulls) {
        u.a += dt * u.sp * (1 + wx.wind * 0.3);
        const x = u.cx + Math.cos(u.a) * u.rx, z = u.cz + Math.sin(u.a) * u.rz, y = u.h + Math.sin(u.a * 2 + u.ph) * 2.5 + Math.sin(t * 0.7 + u.ph) * 0.5;
        const sg = Math.sign(u.sp); fwd.set(-Math.sin(u.a) * u.rx * sg, Math.cos(u.a * 2 + u.ph) * 0.9 * sg, Math.cos(u.a) * u.rz * sg).normalize();
        u.pos.set(x, y, z); u.dir.copy(fwd); u.g.position.copy(u.pos);
        u.g.rotation.order = 'YXZ'; u.g.rotation.y = Math.atan2(fwd.x, fwd.z); u.g.rotation.x = -Math.asin(fwd.y) * 0.6; u.g.rotation.z = -sg * (u === gulls[0] ? 0.08 : 0.3);
        // glide, with bursts of flapping
        const burst = smooth(0.15, 0.5, Math.sin(t * 0.37 + u.ph * 3)) , f = Math.sin(t * 7.5 + u.ph);
        const up = 0.16 + f * (0.08 + 0.5 * burst), tip = -0.50 - f * (0.06 + 0.3 * burst);
        for (const [sh, el, s] of u.wings) { sh.rotation.z = s * up; el.rotation.z = tip; }
      }
    },
  };
}

// ---------- buoys ----------
export function makeBuoys(addHalo) {
  const group = new THREE.Group(), std = o => new THREE.MeshStandardMaterial(o), list = [];
  const defs = [{ x: -34, z: 8, c: 0xb3201a, lc: [1.0, 0.12, 0.08], blink: true }, { x: 0, z: 39, c: 0x16372c, lc: [0.3, 1.0, 0.6], blink: false }];
  for (const d of defs) {
    const b = new Builder(), g = new THREE.Group(), body = std({ color: d.c, roughness: 0.5 }), dark = std({ color: 0x14181b, roughness: 0.6, metalness: 0.4 }), snow = std({ color: 0xdbe6f7, roughness: 0.95 });
    b.cyl(body, 1.0, 0.8, 0.9, 0, 0.25, 0, 0, 0, 0, 14); b.add(snow, snowCap(1.7, 0.16, 1.7, 3, 4, 4), 0, 0.75, 0);
    for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.4; b.rod(dark, V3(Math.cos(a) * 0.6, 0.7, Math.sin(a) * 0.6), V3(Math.cos(a) * 0.22, 2.9, Math.sin(a) * 0.22), 0.035, 4); }
    b.cyl(dark, 0.42, 0.42, 0.04, 0, 1.7, 0); b.cyl(body, 0.26, 0.3, 0.3, 0, 2.95, 0); b.box(body, 0.6, 0.7, 0.04, 0, 2.2, 0); b.box(body, 0.04, 0.7, 0.6, 0, 2.2, 0);
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(d.lc[0] * 4, d.lc[1] * 4, d.lc[2] * 4) });
    b.sph(lampMat, 0.11, 0, 3.22, 0); b.build(g).forEach(m => { m.castShadow = false; });
    group.add(g); list.push({ g, d, halo: addHalo(V3(), d.lc, d.blink ? 2.6 : 1.4, 0), lampMat, lp: V3() });
  }
  const light = new THREE.PointLight(0xff2a1a, 0, 30, 1.8); group.add(light);
  return {
    group, list, update(t) {
      list.forEach((u, i) => {
        const { x, z } = u.d, h = waveHeight(x, z), hx = waveHeight(x + 1.5, z) - h, hz = waveHeight(x, z + 1.5) - h;
        u.g.position.set(x, h - 0.05, z); u.g.rotation.set(hz * 0.5 + Math.sin(t * 1.1 + i) * 0.05, 0, -hx * 0.5 + Math.cos(t * 0.9 + i) * 0.05);
        u.g.updateMatrixWorld(); u.lp.set(0, 3.22, 0).applyMatrix4(u.g.matrixWorld); u.halo.p.copy(u.lp);
        const on = u.d.blink ? smooth(0.0, 0.25, Math.sin(t * 2.1)) : 0.7;
        u.halo.a = on; u.lampMat.color.setRGB(u.d.lc[0] * 4 * on + 0.1, u.d.lc[1] * 4 * on, u.d.lc[2] * 4 * on);
        if (u.d.blink) { light.position.copy(u.lp); light.intensity = 40 * on; u.on = on; }
      });
    },
  };
}
