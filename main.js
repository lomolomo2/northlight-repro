// Northlight — The Thawhouse. A from-scratch reproduction; scene assembly, weather, cameras, interface.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { U, makeSky, makeSea, seaState, waveHeight, floeRadius } from './sky.js';
import { makeWorld, floeH, groundH, toCabin, fromCabin, CABIN } from './world.js';
import { makeIcebergs, makeIceBits, makeBoat, makeGulls, makeBuoys } from './craft.js';
import { makeSnow, makeSmoke, makeSpray, makeHalos, setPointScale } from './fx.js';
import { makeAudio } from './audio.js';
import { lerp, clamp, smooth } from './util.js';

const $ = id => document.getElementById(id);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const canvas = $('scene');
const phone = matchMedia('(max-width: 720px), (pointer: coarse)').matches;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let pixelRatio = Math.min(devicePixelRatio || 1, phone ? 1.5 : 2);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a3030, 0.002);
const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 12000);
camera.rotation.order = 'YXZ';

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.6, 0.95);
composer.addPass(bloom); composer.addPass(new OutputPass());

// ---------- world ----------
const sky = makeSky(); scene.add(sky);
const sea = makeSea(); scene.add(sea);
const world = makeWorld(); scene.add(world.group);
const bergs = makeIcebergs(); scene.add(bergs);
const ice = makeIceBits(phone ? 90 : 150); scene.add(ice.mesh);
const addHalo = (p, c, s, f = 0) => { const h = { p, c, s, f }; world.halos.push(h); return h; };
const boat = makeBoat(addHalo); scene.add(boat.root);
const gulls = makeGulls(phone ? 6 : 9); scene.add(gulls.group);
const buoys = makeBuoys(addHalo); scene.add(buoys.group);
const snow = makeSnow(phone ? 3500 : 7000), smoke = makeSmoke(world.chimneyTop), spray = makeSpray(), halos = makeHalos(world.halos);
scene.add(snow.pts, smoke.pts, spray.pts, halos.pts);

const moonAz = Math.atan2(U.uMoonDir.value.x, U.uMoonDir.value.z);
const moon = new THREE.DirectionalLight(0xa9c0ff, 1.3);
moon.position.set(Math.sin(moonAz) * 60, 46, Math.cos(moonAz) * 60); moon.castShadow = true;
moon.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
Object.assign(moon.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 10, far: 160 });
moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.05; scene.add(moon);
const fill = new THREE.DirectionalLight(0x8fa8e0, 0.6); fill.position.set(20, 30, 60); scene.add(fill);
const hemi = new THREE.HemisphereLight(0x5f9fb0, 0x0a2830, 1.0); scene.add(hemi);

// ---------- weather ----------
const WX = {
  calm:     { label: 'Calm',         snow: 0.03, wind: 0.08, wave: 0.22, fog: 0.06, aurora: 0.90, violet: 0.45, cloud: 0.03, spray: 0,    crack: 0.1,  temp: -18 },
  snow:     { label: 'Light snow',   snow: 0.30, wind: 0.28, wave: 0.42, fog: 0.14, aurora: 0.78, violet: 0.30, cloud: 0.32, spray: 0,    crack: 0.1,  temp: -12 },
  storm:    { label: 'Sea storm',    snow: 0.50, wind: 0.80, wave: 1.00, fog: 0.62, aurora: 0.12, violet: 0.1,  cloud: 0.9,  spray: 1,    crack: 0.9,  temp: -8 },
  blizzard: { label: 'Blizzard',     snow: 1.00, wind: 1.00, wave: 0.80, fog: 1.00, aurora: 0.06, violet: 0.1,  cloud: 1.0,  spray: 0.55, crack: 0.3,  temp: -26 },
  thaw:     { label: 'Thaw',         snow: 0.06, wind: 0.22, wave: 0.40, fog: 0.15, aurora: 0.65, violet: 0.3,  cloud: 0.3,  spray: 0,    crack: 1.0,  temp: 3 },
  aurora:   { label: 'Aurora storm', snow: 0.10, wind: 0.18, wave: 0.34, fog: 0.05, aurora: 1.60, violet: 1.0,  cloud: 0.05, spray: 0,    crack: 0.6,  temp: -22 },
};
const WX_KEYS = ['calm', 'snow', 'storm', 'blizzard', 'thaw', 'aurora'];
const FIELDS = ['snow', 'wind', 'wave', 'fog', 'aurora', 'violet', 'cloud', 'spray', 'crack', 'thaw'];
const thawOf = t => smooth(-4, 3, t);
let wxName = 'snow';
const tgt = { ...WX.snow, thaw: thawOf(WX.snow.temp) }, wx = { ...tgt };
function setWeather(name) {
  wxName = name; Object.assign(tgt, WX[name]); tgt.thaw = thawOf(tgt.temp);
  $('sTemp').value = tgt.temp; $('sSnow').value = Math.max(tgt.snow, tgt.wind * 0.9); $('sAurora').value = tgt.aurora; $('tempOut').textContent = fmtT(tgt.temp);
  $('wxLbl').textContent = WX[name].label;
  document.querySelectorAll('[data-wx]').forEach(b => b.classList.toggle('active', b.dataset.wx === name));
}
const fmtT = t => `${t > 0 ? '+' : ''}${(+t).toFixed(0)} °C`.replace('-', '−');
const windDir = V3(0.94, 0, 0.34);
const cA = new THREE.Color(), cB = new THREE.Color();
function applyWeather(dt) {
  const k = 1 - Math.exp(-dt / 1.3);
  for (const f of FIELDS) wx[f] += (tgt[f] - wx[f]) * k;
  U.uAurora.value = wx.aurora; U.uViolet.value = wx.violet; U.uCloud.value = wx.cloud; U.uFog.value = wx.fog;
  const au = Math.min(wx.aurora, 1.3);
  U.uSkyHor.value.setRGB(lerp(0.012, 0.06, wx.fog), lerp(0.060, 0.10, wx.fog) + au * 0.05 * (1 - wx.fog), lerp(0.12, 0.115, wx.fog) + au * 0.03 * (1 - wx.fog));
  const fc = wx.fog * wx.cloud;
  U.uSkyTop.value.setRGB(lerp(0.036, 0.03, fc) + wx.violet * au * 0.05, lerp(0.034, 0.045, fc), lerp(0.16, 0.06, fc) + wx.violet * au * 0.06);
  U.uFogCol.value.setRGB(lerp(0.010, 0.085, wx.fog) + au * 0.02 * (1 - wx.fog), lerp(0.060, 0.125, wx.fog) + au * 0.10 * (1 - wx.fog), lerp(0.090, 0.14, wx.fog) + au * 0.06 * (1 - wx.fog));
  const dens = 0.0010 + Math.pow(wx.fog, 1.6) * 0.011;
  U.uFogDensity.value = dens; scene.fog.density = dens * (0.55 + 0.45 * wx.fog); scene.fog.color.copy(U.uFogCol.value);
  sea.material.uniforms.uWave.value = wx.wave; sea.material.uniforms.uWind.value = wx.wind; seaState.wave = wx.wave;
  moon.intensity = 1.4 * (1 - 0.55 * wx.cloud); fill.intensity = 0.6 * (1 - 0.3 * wx.cloud);
  hemi.color.setRGB(0.30 + wx.violet * au * 0.22, 0.52 + au * 0.16, 0.62 + wx.violet * au * 0.25); hemi.intensity = 0.8 + au * 0.2;
}

// ---------- cameras ----------
const portrait = () => innerWidth < innerHeight * 0.8;
const HOME_T = V3(-1.2, 4.7, -1.5); let HOME_D = 40;
function orbitPose(phi, D, out) {
  HOME_D = portrait() ? 46 : 40;
  out.pos.set(HOME_T.x + Math.sin(phi) * D, (portrait() ? 12.5 : 9.6) + (D - HOME_D) * 0.36, HOME_T.z + Math.cos(phi) * D);
  out.look.set(HOME_T.x, HOME_T.y - (D - HOME_D) * 0.03, HOME_T.z);
}
const free = { pos: V3(0, 20, 60), yaw: 0, pitch: -0.2, vel: V3() };
const walk = { pos: V3(), yaw: 0, pitch: 0 };
let mode = 'free', idle = true, idleT = 0, introT = 0, glide = null, blend = null, tourT = 0;
const lookOff = { yaw: 0, pitch: 0 };
const keys = new Set();
const tmpPose = { pos: V3(), look: V3() }, P = V3(), Q = new THREE.Quaternion(), fwd = V3(), right = V3(), mLook = new THREE.Matrix4(), UP = V3(0, 1, 0);
const camFollow = { gull: V3(), boat: V3(), init: false };
const tour = new THREE.CatmullRomCurve3([V3(-24, 6, 27), V3(-42, 9, 4), V3(-26, 11, -30), V3(8, 16, -40), V3(36, 9, -20), V3(38, 5, 12), V3(16, 3.6, 27), V3(-4, 11, 38)], true, 'centripetal');
// ---------- idle cinema: left alone for a while, the camera cuts between a handful of composed shots, then comes home ----------
const CINE_START = 28, CINE_HOME = 14, ARCH = { x: -125, z: 48, nx: Math.sin(1.15), nz: Math.cos(1.15) };
const lampP = world.waterLights[1], side = V3();
const SHOTS = [
  [14, (u, o) => { const e = u * u * (3 - 2 * u), a = -0.85 * e, D = 46 - 16 * e; o.pos.set(HOME_T.x + Math.sin(a) * D, 18 - 9 * e, HOME_T.z + Math.cos(a) * D); o.look.set(HOME_T.x, 4.2, HOME_T.z); }],        // round to the glazed gable
  [8, (u, o) => { const a = 2.5 + 0.12 * u; o.pos.set(Math.sin(a) * 58, 1.7, Math.cos(a) * 58); o.look.set(-2, 5.5, -3); }],                                              // low over the water
  [12, (u, o) => { o.pos.set(lampP.x - 3.4 + 1.6 * u, lampP.y + 0.5 - 0.5 * u, lampP.z + 3.6 + 1.2 * u); o.look.copy(fromCabin(0, 2.4, 2)).lerp(lampP, 0.55); }],          // the lantern post
  [7, (u, o) => { o.pos.copy(fromCabin(8.6 - 1.6 * u, 0.9, 12.5 - u)); o.look.copy(fromCabin(0.6, 2.9, 1)); }],                                                           // up at the cabin from the ice
  [16, (u, o) => { const s = boat.st; side.set(-s.dir.z, 0, s.dir.x); o.pos.copy(s.pos).addScaledVector(side, -13 + 5 * u).addScaledVector(s.dir, 9 - 15 * u); o.pos.y = 3.6 + 1.4 * u; o.look.copy(s.pos).addScaledVector(s.dir, 1.5); o.look.y += 2.2; }], // alongside the boat
  [7, (u, o) => { const d = -44 + 40 * u; o.pos.set(ARCH.x + ARCH.nx * d, 8.2, ARCH.z + ARCH.nz * d); o.look.set(ARCH.x + ARCH.nx * (d + 30), 8.6, ARCH.z + ARCH.nz * (d + 30)); }], // through the arch
  [12, (u, o) => { const g = gulls.gulls[0]; fwd.set(g.dir.x, 0, g.dir.z).normalize(); o.pos.copy(g.pos).addScaledVector(fwd, -5.5); o.pos.y += 2.2; o.look.copy(g.pos).addScaledVector(fwd, 7); o.look.y -= 1.6; }], // behind a gull
  [12, (u, o) => { const a = 0.6 + 0.35 * u; o.pos.set(Math.sin(a) * 5, 64 - 6 * u, Math.cos(a) * 5 + 1); o.look.set(0, 0, 0); }],                                         // straight down
];
const CINE_LEN = SHOTS.reduce((s, x) => s + x[0], 0) + CINE_HOME;
let cineShot = -1;
function cinePose(o) { // true while a composed shot is on screen
  if (idleT < CINE_START) { cineShot = -1; return false; }
  let tc = (idleT - CINE_START) % CINE_LEN;
  for (let i = 0; i < SHOTS.length; i++) { if (tc < SHOTS[i][0]) { cineShot = i; SHOTS[i][1](tc / SHOTS[i][0], o); return true; } tc -= SHOTS[i][0]; }
  cineShot = -1; return false;
}

const MODE_LABEL = { free: 'Free flight', tour: 'Guided tour', walk: 'Walk the ice', gull: 'Ride a gull', boat: 'Follow boat' };

const setYawPitch = (st, dir) => { st.yaw = Math.atan2(-dir.x, -dir.z); st.pitch = Math.asin(clamp(dir.y, -1, 1)); };
const quatFromYP = (yaw, pitch, q) => q.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
const quatLook = (from, to, q) => q.setFromRotationMatrix(mLook.lookAt(from, to, UP));

function setMode(m) {
  closePanels();
  if (m === 'home') { goHome(); m = 'free'; }
  else if (m === 'free') {
    if (mode !== 'free') { free.pos.copy(camera.position); camera.getWorldDirection(fwd); setYawPitch(free, fwd); free.vel.set(0, 0, 0); idle = false; glide = null; blend = null; }
  } else {
    blend = { pos: camera.position.clone(), quat: camera.quaternion.clone(), t: 0, dur: 2.4 };
    lookOff.yaw = lookOff.pitch = 0;
    if (m === 'tour') tourT = 0;
    if (m === 'walk') { walk.pos.copy(fromCabin(8.2, 0, 11.2)); const d = fromCabin(0.8, 2.3, 2).sub(V3(walk.pos.x, groundH(walk.pos.x, walk.pos.z) + 1.8, walk.pos.z)).normalize(); setYawPitch(walk, d); }
    camFollow.init = false;
  }
  mode = m; $('modeLbl').textContent = MODE_LABEL[m];
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
}
function goHome() {
  if (mode !== 'free') { free.pos.copy(camera.position); camera.getWorldDirection(fwd); setYawPitch(free, fwd); blend = null; }
  orbitPose(0, HOME_D, tmpPose); fwd.subVectors(tmpPose.look, tmpPose.pos).normalize();
  const to = { yaw: 0, pitch: 0 }; setYawPitch(to, fwd);
  glide = { p0: free.pos.clone(), y0: free.yaw, t0: free.pitch, p1: tmpPose.pos.clone(), y1: to.yaw, t1: to.pitch, t: 0, dur: 2.6, then: () => { idle = true; idleT = 0; introT = 1e3; } };
  idle = false; free.vel.set(0, 0, 0);
}
function glideTo(point) {
  if (mode === 'walk') { // stroll over there if it is on the ice
    const r = Math.hypot(point.x, point.z); if (r > floeRadius(Math.atan2(point.z, point.x)) - 1.2) return;
    walk.goal = point.clone(); return;
  }
  if (mode !== 'free') return;
  camera.getWorldDirection(fwd);
  const d = Math.min(14, free.pos.distanceTo(point) * 0.5), p1 = point.clone().addScaledVector(fwd, -d); p1.y = Math.max(p1.y + 2.5, 2.2);
  glide = { p0: free.pos.clone(), y0: free.yaw, t0: free.pitch, p1, y1: free.yaw, t1: free.pitch, t: 0, dur: 1.8 }; idle = false;
}
const userTook = () => { if (mode === 'free') { idle = false; if (glide && !glide.user) glide = null; } };

function updateCamera(t, dt) {
  const sp = (keys.has('shift') ? 3.2 : 1);
  const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const kz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const ky = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
  if (mode === 'free') {
    if (kx || kz || ky) userTook();
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / glide.dur); const e = glide.t * glide.t * (3 - 2 * glide.t);
      free.pos.lerpVectors(glide.p0, glide.p1, e);
      let dy = glide.y1 - glide.y0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      free.yaw = glide.y0 + dy * e; free.pitch = lerp(glide.t0, glide.t1, e);
      if (glide.t >= 1) { const th = glide.then; glide = null; th && th(); }
    } else if (idle) {
      // intro glide in from afar, then a slow breathing drift
      introT += dt; idleT += dt;
      if (!cinePose(tmpPose)) {
        const D = lerp(portrait() ? 80 : 106, HOME_D, smooth(0, portrait() ? 8 : 12, introT)) + 3 * Math.sin(idleT * 0.041) * smooth(18, 40, introT);
        const phi = 0.10 * Math.sin(idleT * 0.11) * smooth(10, 26, introT);
        orbitPose(phi, D, tmpPose);
      }
      free.pos.copy(tmpPose.pos); fwd.subVectors(tmpPose.look, tmpPose.pos).normalize(); setYawPitch(free, fwd);
    } else {
      quatFromYP(free.yaw, free.pitch, Q); fwd.set(0, 0, -1).applyQuaternion(Q); right.set(1, 0, 0).applyQuaternion(Q);
      const acc = 16 * sp;
      P.set(0, 0, 0).addScaledVector(fwd, kz).addScaledVector(right, kx); P.y += ky;
      free.vel.addScaledVector(P, acc * dt * 3.2); free.vel.multiplyScalar(Math.exp(-dt * 3.2));
      free.pos.addScaledVector(free.vel, dt);
    }
    // stay above water and snow
    const r = Math.hypot(free.pos.x, free.pos.z), onIce = r < floeRadius(Math.atan2(free.pos.z, free.pos.x));
    const floor = (onIce ? Math.max(groundH(free.pos.x, free.pos.z), 0) : waveHeight(free.pos.x, free.pos.z)) + 1.1;
    if (free.pos.y < floor) free.pos.y = floor;
    if (r > 900) free.pos.multiplyScalar(900 / r).setY(free.pos.y);
    free.pos.y = Math.min(free.pos.y, 260);
    P.copy(free.pos); quatFromYP(free.yaw, free.pitch, Q);
  } else if (mode === 'walk') {
    quatFromYP(walk.yaw, 0, Q); fwd.set(0, 0, -1).applyQuaternion(Q); right.set(1, 0, 0).applyQuaternion(Q);
    let mx = fwd.x * kz + right.x * kx, mz = fwd.z * kz + right.z * kx;
    if (kx || kz) walk.goal = null;
    if (walk.goal) { const dx = walk.goal.x - walk.pos.x, dz = walk.goal.z - walk.pos.z, d = Math.hypot(dx, dz); if (d < 0.3) walk.goal = null; else { mx = dx / d * 1.6; mz = dz / d * 1.6; } }
    const v = 2.3 * sp; let nx = walk.pos.x + mx * v * dt, nz = walk.pos.z + mz * v * dt;
    const r = Math.hypot(nx, nz), lim = floeRadius(Math.atan2(nz, nx)) - 1.3; if (r > lim) { nx *= lim / r; nz *= lim / r; }
    let [lx, lz] = toCabin(nx, nz);
    for (const [cx, cz, hx, hz] of [[0, 0, 3.55, 4.55], [-4.5, 1.65, 1.65, 2.05]]) { // keep out of the walls (cabin, annex)
      const dx = lx - cx, dz = lz - cz;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        if (hx - Math.abs(dx) < hz - Math.abs(dz)) lx = cx + Math.sign(dx) * hx; else lz = cz + Math.sign(dz) * hz;
        const w = fromCabin(lx, 0, lz); nx = w.x; nz = w.z;
      }
    }
    walk.pos.x = nx; walk.pos.z = nz;
    const moving = (mx || mz) ? 1 : 0, gy = groundH(nx, nz) + 1.8 + Math.sin(t * 9) * 0.035 * moving;
    walk.pos.y = walk.pos.y ? lerp(walk.pos.y, gy, 1 - Math.exp(-dt * 10)) : gy;
    P.copy(walk.pos); quatFromYP(walk.yaw, walk.pitch, Q);
  } else {
    let target;
    if (mode === 'tour') {
      tourT += dt; const u = (tourT / 100) % 1; tour.getPoint(u, P);
      target = V3(CABIN.x + 1 + Math.sin(tourT * 0.05) * 3, 3.2, CABIN.z + 1);
    } else if (mode === 'gull') {
      const g = gulls.gulls[0]; fwd.set(g.dir.x, 0, g.dir.z).normalize();
      tmpPose.pos.copy(g.pos).addScaledVector(fwd, -3.9).add(V3(0, 1.9, 0));
      if (!camFollow.init) { camFollow.gull.copy(tmpPose.pos); camFollow.init = true; }
      camFollow.gull.lerp(tmpPose.pos, 1 - Math.exp(-dt * 6)); P.copy(camFollow.gull);
      target = g.pos.clone().addScaledVector(fwd, 6).add(V3(0, -1.5, 0));
    } else {
      const s = boat.st; tmpPose.pos.copy(s.pos).addScaledVector(s.dir, -16).add(V3(0, 6.4, 0)).addScaledVector(V3(-s.dir.z, 0, s.dir.x), -4.4);
      if (!camFollow.init) { camFollow.boat.copy(tmpPose.pos); camFollow.init = true; }
      camFollow.boat.lerp(tmpPose.pos, 1 - Math.exp(-dt * 2.5)); P.copy(camFollow.boat);
      target = s.pos.clone().addScaledVector(s.dir, 3).add(V3(0, 1.6, 0)).addScaledVector(V3(-s.dir.z, 0, s.dir.x), -0.4);
    }
    quatLook(P, target, Q);
    if (lookOff.yaw || lookOff.pitch) { Q.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, lookOff.yaw)); Q.multiply(new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), lookOff.pitch)); }
    if (!pointers.size) { const k = Math.exp(-dt * 0.9); lookOff.yaw *= k; lookOff.pitch *= k; }
  }
  if (blend) {
    blend.t = Math.min(1, blend.t + dt / blend.dur); const e = blend.t * blend.t * (3 - 2 * blend.t);
    camera.position.lerpVectors(blend.pos, P, e); camera.quaternion.slerpQuaternions(blend.quat, Q, e);
    if (blend.t >= 1) blend = null;
  } else { camera.position.copy(P); camera.quaternion.copy(Q); }
}

// ---------- input ----------
const pointers = new Map(); let pinch = 0, lastTap = 0;
const look = (dx, dy) => {
  const s = 0.0026 * (camera.fov / 50);
  if (mode === 'free') { userTook(); free.yaw += dx * s; free.pitch = clamp(free.pitch + dy * s, -1.5, 1.5); }
  else if (mode === 'walk') { walk.yaw += dx * s; walk.pitch = clamp(walk.pitch + dy * s, -1.3, 1.3); }
  else { lookOff.yaw = clamp(lookOff.yaw + dx * s, -2.6, 2.6); lookOff.pitch = clamp(lookOff.pitch + dy * s, -0.9, 0.9); }
};
const push = amt => { // forward/back
  if (mode === 'free') { userTook(); quatFromYP(free.yaw, free.pitch, Q); fwd.set(0, 0, -1).applyQuaternion(Q); free.vel.addScaledVector(fwd, amt); }
  else if (mode === 'walk') { quatFromYP(walk.yaw, 0, Q); fwd.set(0, 0, -1).applyQuaternion(Q); walk.goal = walk.pos.clone().addScaledVector(fwd, clamp(amt * 0.25, -3, 3)); }
};
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.classList.add('drag'); closePanels(); userTook();
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  if (e.pointerType === 'touch' && pointers.size === 1) { const now = performance.now(); if (now - lastTap < 320) dbl(e); lastTap = now; }
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) look(dx, dy);
  else if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); push((d - pinch) * 0.35); pinch = d; }
});
const up = e => { pointers.delete(e.pointerId); if (!pointers.size) canvas.classList.remove('drag'); };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); push(-clamp(e.deltaY, -240, 240) * 0.11); }, { passive: false });
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), seaPlane = new THREE.Plane(UP, 0);
function dbl(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(world.floe, false)[0]; let pt = hit ? hit.point : ray.ray.intersectPlane(seaPlane, V3());
  if (pt && pt.distanceTo(camera.position) < 700) glideTo(pt);
}
canvas.addEventListener('dblclick', dbl);
const KEYMODE = { f: 'free', t: 'tour', g: 'walk', b: 'gull', v: 'boat', r: 'home' };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT' && e.key.startsWith('Arrow')) return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (e.repeat) return;
  if (KEYMODE[k]) setMode(KEYMODE[k]);
  else if (k >= '1' && k <= '6') setWeather(WX_KEYS[+k - 1]);
  else if (k === 'h') toggleUI();
  else if (k === 'm') toggleSound();
  else if (k === 'escape') closePanels();
  else if (k === '?') togglePanel('helpPanel', 'helpBtn');
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// ---------- interface ----------
const audio = makeAudio();
const panels = [['modePanel', 'modeBtn'], ['wxPanel', 'wxBtn'], ['helpPanel', 'helpBtn']];
function closePanels() { for (const [p, b] of panels) { $(p).hidden = true; $(b).setAttribute('aria-expanded', 'false'); } }
function togglePanel(p, b) { const open = $(p).hidden; closePanels(); if (open) { $(p).hidden = false; $(b).setAttribute('aria-expanded', 'true'); } }
for (const [p, b] of panels) $(b).addEventListener('click', () => togglePanel(p, b));
// the interface fades out when nothing is touched for a while and returns on any movement
let uiTimer = 0;
function wakeUI() { document.body.classList.remove('quiet'); clearTimeout(uiTimer); uiTimer = setTimeout(() => { if (panels.every(([p]) => $(p).hidden)) document.body.classList.add('quiet'); else wakeUI(); }, 11000); }
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, wakeUI, { passive: true, capture: true });
wakeUI();
function toggleUI() { const hid = $('ui').classList.toggle('hidden'); $('showBtn').hidden = !hid; closePanels(); }
// Sound wakes on the visitor's first tap, click or key press (browsers refuse it earlier); the speaker button and M mute it.
let muted = false;
function paintSound() { const b = $('sndBtn'); b.setAttribute('aria-pressed', String(audio.on)); b.title = audio.on ? 'Mute (M)' : 'Sound on (M)'; b.setAttribute('aria-label', b.title); if (audio.on) $('sndHint').classList.add('gone'); }
function wakeSound(e) {
  if (muted || (audio.on && audio.running)) return;
  if (e.type === 'keydown' && (e.key === 'm' || e.key === 'M' || e.metaKey || e.ctrlKey || e.altKey)) return;
  if (e.target && e.target.closest && e.target.closest('#sndBtn')) return;
  try { audio.start(); } catch (err) { console.warn('Audio unavailable', err); muted = true; }
  paintSound();
}
// pointerdown counts as a gesture for mice, touchend/pointerup/click for fingers
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, wakeSound, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && audio.on && !audio.running) { try { audio.start(); } catch { /* next gesture will */ } } });
function toggleSound() { try { muted = audio.toggle() === false; } catch (err) { console.warn('Audio unavailable', err); } paintSound(); }
window.__nlAudio = audio; // read-only handle for level checks
$('hideBtn').addEventListener('click', toggleUI); $('showBtn').addEventListener('click', toggleUI); $('sndBtn').addEventListener('click', toggleSound);
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('[data-wx]').forEach(b => b.addEventListener('click', () => setWeather(b.dataset.wx)));
$('sTemp').addEventListener('input', e => { tgt.temp = +e.target.value; tgt.thaw = thawOf(tgt.temp); tgt.crack = Math.max(WX[wxName].crack, tgt.thaw); $('tempOut').textContent = fmtT(tgt.temp); });
$('sSnow').addEventListener('input', e => { const v = +e.target.value; tgt.snow = v; tgt.wind = 0.06 + v * 0.94; tgt.wave = Math.max(WX[wxName].wave, 0.2 + v * 0.6); tgt.fog = Math.max(WX[wxName].fog * (v > 0.05 ? 1 : 0.5), v * v); tgt.cloud = Math.max(WX[wxName].cloud, v * 0.9); tgt.spray = v > 0.6 ? (v - 0.6) * 2.5 : 0; });
$('sAurora').addEventListener('input', e => { tgt.aurora = +e.target.value; tgt.violet = Math.max(WX[wxName].violet, (tgt.aurora - 0.8) * 1.2); });
setWeather('snow'); setMode('free'); idle = true;

// ---------- resize + loop ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h, false); composer.setPixelRatio(pixelRatio); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = w < h ? 62 : 50; camera.updateProjectionMatrix();
  // world-size → pixels for point sprites
  setPointScale([snow, smoke, spray, halos], h * pixelRatio / (2 * Math.tan(camera.fov * Math.PI / 360)));
}
addEventListener('resize', resize); resize();

const seaL = sea.material.uniforms, lp = seaL.uLPos.value, lc = seaL.uLCol.value;
const clock = new THREE.Clock(); let t = 0, frames = 0, acc = 0, accN = 0, slow = 0;
const stats = window.__northlight = { fps: 0, ms: 0, calls: 0, tris: 0, ready: false, pixelRatio };
function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05); t += dt; U.uTime.value = t; seaState.time = t;
  applyWeather(dt);
  world.update(t, dt, wx); ice.update(t, dt, wx); boat.update(t, dt, wx); gulls.update(t, dt, wx); buoys.update(t);
  updateCamera(t, dt);
  snow.update(dt, wx, windDir); smoke.update(wx, windDir); spray.update(wx); halos.update(t);
  // lamps mirrored in the water
  lp[0].copy(world.waterLights[0]); lc[0].set(1.0, 0.46, 0.13).multiplyScalar(6.5);
  lp[1].copy(world.waterLights[1]); lc[1].set(1.0, 0.55, 0.2).multiplyScalar(7);
  lp[2].copy(world.waterLights[2]); lc[2].set(1.0, 0.6, 0.3).multiplyScalar(3);
  lp[3].copy(boat.st.lightPos); lc[3].set(1.0, 0.8, 0.5).multiplyScalar(2.2);
  lp[4].copy(boat.st.mastPos); lc[4].set(1.0, 0.85, 0.6).multiplyScalar(2);
  lp[5].copy(buoys.list[0].lp); lc[5].set(1.0, 0.08, 0.05).multiplyScalar(3 * (buoys.list[0].on ?? 0));
  seaL.uBoat.value.set(boat.st.pos.x - boat.st.dir.x * 5.5, boat.st.pos.z - boat.st.dir.z * 5.5, boat.st.dir.x, boat.st.dir.z);
  renderer.info.reset(); composer.render();
  // sound follows where you are
  const dc = camera.position.distanceTo(world.chimneyTop);
  audio.update(t, wx, clamp(1 - (dc - 6) / 22, 0, 1), clamp(1.2 - camera.position.y / 60, 0.3, 1));
  // stats + gentle adaptive resolution
  frames++; acc += raw; accN++;
  if (acc > 1) {
    stats.ms = acc / accN * 1000; stats.fps = accN / acc; stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles; stats.pixelRatio = pixelRatio;
    if (frames > 120 && stats.ms > 24 && pixelRatio > 0.75 && ++slow >= 2) { pixelRatio = Math.max(0.75, pixelRatio * 0.82); slow = 0; resize(); }
    else if (stats.ms <= 24) slow = 0;
    acc = accN = 0;
  }
  if (frames === 3) { stats.ready = true; setTimeout(() => $('veil').classList.add('gone'), 500); }
  requestAnimationFrame(frame);
}
renderer.info.autoReset = false;
try { renderer.compile(scene, camera); } catch (e) { console.warn(e); }
requestAnimationFrame(frame);
addEventListener('error', e => { $('veilMsg').textContent = 'The stove would not light: ' + (e.message || 'error'); });
