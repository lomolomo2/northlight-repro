// Northlight — particles: snowfall, chimney smoke, sea spray and lamp halos.
import * as THREE from 'three';
import { glowTexture, puffTexture, rng } from './util.js';
import { floeRadius, U } from './sky.js';

export function makeSnow(count) {
  const r = rng(1), pos = new Float32Array(count * 3), rnd = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { pos[i * 3] = r(); pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r(); rnd[i * 2] = i / count; rnd[i * 2 + 1] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 2));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uAmount: { value: 0.3 }, uWind: { value: new THREE.Vector3(1, 0, 0.3) }, uBox: { value: new THREE.Vector3(70, 44, 70) }, uScale: { value: 800 }, uFogCol: U.uFogCol, uOff: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */`
      attribute vec2 aRnd; uniform float uTime, uAmount, uScale; uniform vec3 uWind, uBox, uOff; varying float vA;
      void main(){
        vec3 p = position*uBox + uOff*(0.75+0.5*aRnd.y);
        p.x += sin(uTime*0.7+aRnd.y*40.)*0.6; p.z += cos(uTime*0.6+aRnd.y*31.)*0.6;
        p = mod(p - cameraPosition, uBox) - uBox*0.5 + cameraPosition;
        vec4 mv = viewMatrix*vec4(p,1.);
        float d = -mv.z;
        float sz = (0.035+0.05*aRnd.y)*uScale/max(d,0.5);
        float big = smoothstep(14.,40.,sz);
        gl_PointSize = clamp(sz, 1.3, 46.);
        vA = step(aRnd.x, uAmount) * (0.85 - 0.6*big) * smoothstep(0.4,2.,d) * (1.-smoothstep(uBox.x*0.3, uBox.x*0.5, d));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord-.5); float a = (1.-smoothstep(0.12,0.5,r))*vA; if(a<0.01) discard; gl_FragColor = vec4(vec3(0.82,0.9,1.0)*1.15, a); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 20;
  const off = mat.uniforms.uOff.value;
  return { pts, update(dt, wx, windDir) { mat.uniforms.uAmount.value = wx.snow; const w = 1.5 + wx.wind * 22; off.x += windDir.x * w * dt; off.z += windDir.z * w * dt; off.y -= (1.6 + wx.wind * 3.5) * dt; } };
}

export function makeSmoke(origin) {
  const N = 46, r = rng(2), ph = new Float32Array(N * 2), pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { ph[i * 2] = i / N; ph[i * 2 + 1] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uOrigin: { value: origin.clone() }, uWind: { value: new THREE.Vector3(1, 0, 0.3) }, uW: { value: 0.3 }, uScale: { value: 800 }, uMap: { value: puffTexture() }, uFogCol: U.uFogCol },
    vertexShader: /* glsl */`
      attribute vec2 aPh; uniform float uTime, uW, uScale; uniform vec3 uOrigin, uWind; varying float vA; varying float vR;
      void main(){
        float life = 9.0; float age = fract(aPh.x + uTime/life); float s = age*life;
        vec3 p = uOrigin + vec3(0., s*(1.5 - uW*0.9), 0.) + uWind*(s*s*(0.05+uW*0.55) + s*uW*1.2);
        p += vec3(sin(s*0.9+aPh.y*20.), 0.3*sin(s*0.6+aPh.y*9.), cos(s*0.8+aPh.y*13.))*(0.12+age*1.1);
        vec4 mv = viewMatrix*vec4(p,1.);
        gl_PointSize = (0.5+age*4.2)*uScale/max(-mv.z,1.);
        vA = smoothstep(0.,0.06,age)*pow(1.-age,1.3)*0.75; vR = aPh.y*6.28 + s*0.2;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uFogCol; varying float vA; varying float vR;
      void main(){ vec2 c = gl_PointCoord-.5; float s = sin(vR), k = cos(vR); c = vec2(c.x*k-c.y*s, c.x*s+c.y*k)+.5;
        float a = texture2D(uMap,c).a*vA; if(a<0.004) discard; gl_FragColor = vec4(mix(vec3(0.5,0.54,0.58), uFogCol, 0.25), a); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 15;
  return { pts, update(wx, windDir) { mat.uniforms.uW.value = wx.wind; mat.uniforms.uWind.value.copy(windDir); } };
}

export function makeSpray() {
  const E = 22, P = 120, N = E * P, r = rng(9), base = new Float32Array(N * 3), vel = new Float32Array(N * 3), ph = new Float32Array(N * 3);
  for (let e = 0; e < E; e++) {
    const th = (e + r() * 0.8) / E * 6.2832, R = floeRadius(th) + 0.4, per = 3 + r() * 4, off = r() * 10, str = 0.6 + r() * 0.8;
    for (let i = 0; i < P; i++) {
      const o = (e * P + i) * 3, sp = (r() - 0.5) * 1.0, jet = Math.pow(r(), 0.6);
      base[o] = Math.cos(th) * R - Math.sin(th) * sp; base[o + 1] = 0.1; base[o + 2] = Math.sin(th) * R + Math.cos(th) * sp;
      const out = (r() - 0.35) * 1.5 * (0.5 + jet), along = (r() - 0.5) * 2.6 * (0.45 + jet * 0.6);
      vel[o] = Math.cos(th) * out - Math.sin(th) * along; vel[o + 1] = (3.0 + jet * 9.5) * str; vel[o + 2] = Math.sin(th) * out + Math.cos(th) * along;
      ph[o] = per; ph[o + 1] = off + r() * 0.07; ph[o + 2] = r();
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setAttribute('aVel', new THREE.BufferAttribute(vel, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uAmt: { value: 0 }, uScale: { value: 800 }, uMap: { value: glowTexture() } },
    vertexShader: /* glsl */`
      attribute vec3 aVel, aPh; uniform float uTime, uAmt, uScale; varying float vA;
      void main(){
        float tt = mod(uTime + aPh.y*aPh.x, aPh.x); float life = 2.3;
        vec3 p = position + aVel*tt + vec3(0.,-4.9*tt*tt,0.);
        float on = step(tt, life)*step(aPh.z, 0.25+uAmt*0.75);
        vec4 mv = viewMatrix*vec4(p,1.);
        float mist = step(0.86, aPh.z);                       // a few soft puffs drift off each burst; the rest are tight droplets
        gl_PointSize = mix(0.34+aPh.z*0.5+tt*0.42, 1.2+tt*1.7, mist)*uScale/max(-mv.z,1.);
        vA = on*uAmt*(1.-tt/life)*mix(1.1, 0.35, mist)*step(0.,p.y);
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA; void main(){ float a = texture2D(uMap,gl_PointCoord).a*vA*1.6; if(a<0.004) discard; gl_FragColor = vec4(vec3(0.9,0.95,1.0), min(a,0.95)); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 16;
  return { pts, update(wx) { mat.uniforms.uAmt.value = wx.spray; pts.visible = wx.spray > 0.02; } };
}

export function makeHalos(halos) {
  const N = halos.length, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 800 }, uMap: { value: glowTexture() }, uFog: U.uFog },
    vertexShader: `attribute vec4 aCol; attribute float aSize; uniform float uScale, uFog; varying vec4 vC;
      void main(){ vec4 mv = viewMatrix*vec4(position,1.); float d = -mv.z; gl_PointSize = min(aSize*(1.+uFog*0.35)*uScale/max(d,1.), 420.); vC = aCol; vC.a *= 1./(1.+d*0.004); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying vec4 vC; void main(){ float a = texture2D(uMap,gl_PointCoord).a; gl_FragColor = vec4(vC.rgb*a*vC.a, 1.); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 30;
  return {
    pts, update(t) {
      for (let i = 0; i < N; i++) {
        const h = halos[i]; pos[i * 3] = h.p.x; pos[i * 3 + 1] = h.p.y; pos[i * 3 + 2] = h.p.z;
        const fl = 1 - h.f + h.f * (0.6 + 0.4 * Math.sin(t * (7 + i % 5) + i * 1.7) * Math.sin(t * 13.1 + i));
        col[i * 4] = h.c[0]; col[i * 4 + 1] = h.c[1]; col[i * 4 + 2] = h.c[2]; col[i * 4 + 3] = (h.a ?? 1) * (h.soft ?? 0.75) * fl; size[i] = h.s;
      }
      g.attributes.position.needsUpdate = g.attributes.aCol.needsUpdate = g.attributes.aSize.needsUpdate = true;
    },
  };
}
export function setPointScale(list, v) { for (const o of list) o.pts.material.uniforms.uScale.value = v; }
