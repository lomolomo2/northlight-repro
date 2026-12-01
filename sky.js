// Northlight — night sky dome (aurora, moon, stars, clouds) and the sea that mirrors it.
import * as THREE from 'three';
import { rippleNormalTexture } from './util.js';

export const FLOE_R = 20;
export const floeRadius = th => FLOE_R * (1 + 0.07 * Math.sin(2 * th + 1.3) + 0.05 * Math.sin(3 * th + 4.0) + 0.03 * Math.sin(5 * th + 0.5) + 0.015 * Math.sin(9 * th + 2.0));

// shared between sky and sea (same uniform objects)
export const U = {
  uTime: { value: 0 },
  uMoonDir: { value: new THREE.Vector3(-0.13, 0.215, -0.95).normalize() },
  uAurora: { value: 0.7 }, uViolet: { value: 0.2 }, uCloud: { value: 0.3 }, uFog: { value: 0.2 },
  uFogCol: { value: new THREE.Color(0.1, 0.3, 0.3) }, uFogDensity: { value: 0.002 },
  uSkyTop: { value: new THREE.Color(0.012, 0.035, 0.11) }, uSkyHor: { value: new THREE.Color(0.05, 0.27, 0.27) },
};

const SKY_GLSL = /* glsl */`
uniform float uTime, uAurora, uViolet, uCloud, uFog, uFogDensity;
uniform vec3 uMoonDir, uFogCol, uSkyTop, uSkyHor;
// integer lattice hash: exact, so neighbouring cells always agree on their shared corners
float hash21(vec2 p){ uvec2 q = uvec2(ivec2(floor(p+0.5)))*uvec2(1597334673u,3812015801u); uint n = (q.x^q.y)*1597334673u; n ^= n>>15; n *= 2246822519u; n ^= n>>13; return float(n)*(1./4294967295.); }
float ss(float a, float b, float x){ float t = clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(17.1,9.2); a*=.5; } return s; }
vec2 ghash(vec2 p){ float a = hash21(p)*6.2832; return vec2(cos(a),sin(a)); }
float gnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  return 0.5+0.7*mix(mix(dot(ghash(i),f),dot(ghash(i+vec2(1,0)),f-vec2(1,0)),u.x), mix(dot(ghash(i+vec2(0,1)),f-vec2(0,1)),dot(ghash(i+vec2(1,1)),f-vec2(1,1)),u.x), u.y); }
float cfbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*gnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(17.1,9.2); a*=.5; } return s; }
float fbm2(vec2 p){ return .6*vnoise(p)+.4*vnoise(p*2.1+vec2(5.2,1.3)); }

// curtains: three wavy bands hung at different heights, each a sharp lower hem fading upward,
// combed into vertical rays. Defined on (azimuth, elevation) so it is cheap enough to mirror in the sea.
vec3 aurora(vec3 d, float q){
  vec3 acc = vec3(0.);
  vec2 az = normalize(d.xz + 1e-5);
  float a = atan(az.x, az.y), t = uTime;
  float boost = clamp(uAurora-0.9, 0., 1.);
  for(int i=0;i<3;i++){
    float fi = float(i);
    float base = (i==0?0.035:(i==1?0.19:0.44))*(1.+0.25*boost) + 0.028*(1.+fi)*sin(a*(2.+fi) + t*0.035*(1.+fi*0.4) + fi*2.1) + 0.012*sin(a*7. - t*0.05 + fi);
    float hN = vnoise(az*(2.6+fi) + vec2(t*0.03, fi*7.3));
    float hgt = (i==0?0.075:(i==1?0.14:0.24))*(0.4+1.1*hN)*(1.+1.2*boost);
    float y = d.y - base;
    float hem = smoothstep(-0.012-0.01*fi, 0.012, y);
    float body = hem*exp(-max(y,0.)/hgt);
    float rays = vnoise(az*(34.+fi*9.) + vec2(fi*13., t*0.11));
    float fine = vnoise(az*(120.+fi*30.) + vec2(t*0.25, fi*5.));
    float comb = 0.10 + 1.25*smoothstep(0.18, 0.9, rays) + 0.30*fine*q;
    float patchy = smoothstep(0.30, 0.66, vnoise(az*(1.5+fi*0.7) + vec2(fi*4.4 - t*0.012, t*0.02)));
    float w = (i==0?0.9:(i==1?0.55+0.35*boost:0.16+0.6*boost)) * (0.05+0.95*patchy+0.25*boost);
    float up = clamp(y/(hgt*1.6),0.,1.);
    float vio = clamp(up*(0.12+uViolet*1.3) + uViolet*uViolet*0.16, 0., 1.)*(0.55+0.45*vnoise(az*3.1+vec2(fi*3.,t*0.02)));
    vec3 tint = mix(vec3(0.0,1.0,0.36), vec3(0.42,0.10,1.0)*1.6, vio);
    tint = mix(tint, vec3(0.25,1.0,0.62), hem*exp(-max(y,0.)/(hgt*0.18))*0.3);
    acc += tint*body*comb*w;
  }
  return acc*min(uAurora, 0.7+0.2*uAurora)*0.46;
}
// q = 1: full sky (stars, moon disc); q = 0: cheaper version for reflections
vec3 skyColor(vec3 d, float q, float dither){
  float y = max(d.y,0.);
  vec3 col = mix(uSkyHor, uSkyTop, pow(y,0.3));
  col += vec3(0.02,0.40,0.24)*uAurora*exp(-y*11.)*0.07;                 // green air-glow low down
  if(q>0.5){
    vec3 s = d*190.; vec3 c = floor(s); vec3 f = fract(s)-.5;
    float hh = fract(sin(dot(c,vec3(12.9898,78.233,37.719)))*43758.5453);
    col += step(0.9935,hh)*ss(0.32,0.0,length(f))*(0.5+hh*1.2)*(1.-uFog)*smoothstep(0.02,0.2,y);
  }
  col += aurora(d, q)*(1.-0.8*uCloud);
  // moon glow + clouds
  float md = max(dot(d,uMoonDir),0.);
  col += vec3(0.5,0.62,0.7)*(pow(md,40.)*0.12 + pow(md,600.)*0.5);
  vec2 cp = d.xz/(d.y+0.22);
  float cl = cfbm(cp*1.1 + vec2(uTime*0.01,0.) + 0.6*vec2(gnoise(cp*0.7), gnoise(cp*0.7+7.3)));
  cl = smoothstep(0.60-uCloud*0.22, 0.80-uCloud*0.22, cl)*smoothstep(-0.02,0.12,d.y);
  vec3 ccol = mix(vec3(0.10,0.15,0.19), vec3(0.42,0.50,0.54), 0.25+0.75*pow(md,6.));
  col = mix(col, ccol, cl*(0.4+0.55*uCloud));
  if(q>0.5){
    vec3 r = normalize(cross(vec3(0.,1.,0.),uMoonDir)); vec3 u = cross(uMoonDir,r);
    vec2 m = vec2(dot(d,r),dot(d,u))/0.024;
    float disc = ss(1.0,0.93,length(m))*step(0.,dot(d,uMoonDir));
    float cut = ss(1.0,0.9,length(m-vec2(0.52,0.2))/1.02);
    col += vec3(1.25,1.22,1.1)*3.0*disc*(1.-cut)*(1.-0.75*cl)*(1.-0.6*uFog);
  }
  float haze = uFog*(1.-smoothstep(0.0,0.75-0.4*uFog,y));
  col = mix(col, uFogCol, clamp(haze + (1.-smoothstep(0.,0.045,y)),0.,1.));
  return col;
}`;

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix*vec4(position,0.); gl_Position = projectionMatrix*vec4(p.xyz,1.); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `varying vec3 vDir; ${SKY_GLSL}
      void main(){ vec3 d = normalize(vDir); vec3 c = skyColor(d,1.,0.5);
        if(d.y<0.){ c = mix(c, uFogCol, 1.); }
        gl_FragColor = vec4(c,1.); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

// ---------- sea ----------
// vertical-only wave sum, mirrored in JS so floating things ride the same surface
export const WAVES = [ // dirx, dirz, wavelength, amplitude
  [0.95, 0.31, 61, 0.50], [-0.55, 0.83, 38, 0.42], [0.60, -0.80, 23, 0.26], [-0.29, 0.96, 14, 0.15], [0.87, 0.49, 8.5, 0.08],
].map(([x, z, L, a]) => { const k = 6.2832 / L; return [x * k, z * k, Math.sqrt(9.8 * k) * 0.55, a]; });
export const seaState = { wave: 0.45, time: 0 };
export function waveHeight(x, z) {
  let h = 0; const t = seaState.time;
  for (const w of WAVES) h += w[3] * Math.sin(w[0] * x + w[1] * z + w[2] * t);
  const r = Math.hypot(x, z), d = Math.min(1, Math.max(0, (r - FLOE_R * 0.8) / (FLOE_R * 1.6)));
  return h * seaState.wave * 1.7 * d * d * (3 - 2 * d);
}
export const NLIGHT = 6;
export function makeSea() {
  // polar grid, dense in the middle
  const NA = 256, NR = 200, RMAX = 4200, K = 6.3;
  const pos = new Float32Array((NA * (NR + 1)) * 3), idx = [];
  for (let r = 0; r <= NR; r++) {
    const rad = RMAX * (Math.exp(K * r / NR) - 1) / (Math.exp(K) - 1);
    for (let a = 0; a < NA; a++) {
      const th = (a + (r % 2) * 0.5) / NA * 6.2832, o = (r * NA + a) * 3;
      pos[o] = Math.cos(th) * rad; pos[o + 1] = 0; pos[o + 2] = Math.sin(th) * rad;
    }
  }
  for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) {
    const a1 = (a + 1) % NA, i0 = r * NA + a, i1 = r * NA + a1, j0 = i0 + NA, j1 = i1 + NA;
    idx.push(i0, i1, j0, i1, j1, j0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RMAX);
  const uniforms = {
    ...U,
    uWave: { value: 0.45 }, uWind: { value: 0.3 }, uRipple: { value: rippleNormalTexture() },
    uDeep: { value: new THREE.Color(0.003, 0.008, 0.030) },
    uLPos: { value: Array.from({ length: NLIGHT }, () => new THREE.Vector3()) },
    uLCol: { value: Array.from({ length: NLIGHT }, () => new THREE.Vector3()) },
    uBoat: { value: new THREE.Vector4() }, // x,z, dirx, dirz
    uFloeY: { value: 0 },
  };
  const waveDecl = WAVES.map((w, i) => `const vec4 W${i} = vec4(${w.map(v => v.toFixed(5)).join(',')});`).join('\n');
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: false,
    vertexShader: /* glsl */`
      uniform float uTime, uWave; varying vec3 vW; ${waveDecl}
      float wv(vec4 w, vec2 p, float fade){ return w.w*sin(dot(w.xy,p)+w.z*uTime)*fade; }
      void main(){
        vec3 p = position; float r = length(p.xz);
        float h = wv(W0,p.xz,1.) + wv(W1,p.xz,1.) + wv(W2,p.xz,1./(1.+r*r*1e-5)) + wv(W3,p.xz,1./(1.+r*r*4e-5)) + wv(W4,p.xz,1./(1.+r*r*1.5e-4));
        p.y = h*uWave*1.7 / (1.+r*r*2e-7) * smoothstep(16.0, 48.0, r);
        vW = p; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vW; uniform float uWave, uWind, uFloeY; uniform sampler2D uRipple; uniform vec3 uDeep;
      uniform vec3 uLPos[${NLIGHT}]; uniform vec3 uLCol[${NLIGHT}]; uniform vec4 uBoat;
      ${SKY_GLSL} ${waveDecl}
      vec2 dw(vec4 w, vec2 p){ return w.xy*w.w*cos(dot(w.xy,p)+w.z*uTime); }
      float floeR(float th){ return ${FLOE_R.toFixed(1)}*(1.+0.07*sin(2.*th+1.3)+0.05*sin(3.*th+4.0)+0.03*sin(5.*th+0.5)+0.015*sin(9.*th+2.0)); }
      void main(){
        vec2 p = vW.xz; float dist = length(cameraPosition - vW);
        vec2 g = (dw(W0,p)+dw(W1,p)+dw(W2,p)+dw(W3,p)+dw(W4,p))*uWave*1.7*smoothstep(16.0, 48.0, length(p));
        float t = uTime;
        vec3 r1 = texture2D(uRipple, p*0.031 + vec2(t*0.011, t*0.007)).xyz;
        vec3 r2 = texture2D(uRipple, p*0.083 + vec2(-t*0.019, t*0.013)).xyz;
        vec3 r3 = texture2D(uRipple, p.yx*0.21 + vec2(t*0.03, -t*0.022)).xyz;
        vec3 r4 = texture2D(uRipple, p*0.0071 + vec2(-t*0.004, t*0.003)).xyz;
        float rs = (0.30 + 0.55*uWind + 0.35*uWave);
        vec2 dn = ((r1.xy-.5)*1.25 + (r2.xy-.5)*0.8 + (r3.xy-.5)*0.45/(1.+dist*0.02) + (r4.xy-.5)*1.5)*rs;
        dn /= (1. + dist*0.0016);
        vec3 n = normalize(vec3(-g.x - dn.x, 1., -g.y - dn.y));
        vec3 V = normalize(cameraPosition - vW);
        float nv = max(dot(n,V),0.);
        float fres = 0.03 + 0.97*pow(1.-nv,5.);
        vec3 R = reflect(-V,n); R.y = abs(R.y)+0.02; R = normalize(R);
        vec3 refl = skyColor(R,0.,0.5);
        float crest = clamp(vW.y*0.35+0.5,0.,1.) * (0.4+0.6*r4.z);
        vec3 body = uDeep + vec3(0.0,0.016,0.034)*crest*(0.5+uWave*0.7) + uSkyHor*0.03;
        float sheen = 0.35 + 1.3*smoothstep(0.32,0.70,r4.z*0.8+r1.z*0.2);   // slicks and ruffled patches
        vec3 col = mix(body, refl*0.62*sheen, fres);
        // moon glitter
        float ms = max(dot(R,uMoonDir),0.);
        col += vec3(0.75,0.86,0.95)*(pow(ms,900.)*3.6 + pow(ms,140.)*0.42*sheen)*(1.-0.7*uFog)*(1.-0.5*uCloud);
        // warm lamps
        for(int i=0;i<${NLIGHT};i++){
          vec3 L = uLPos[i]-vW; float d = length(L); L/=d;
          vec3 H = normalize(L+V);
          float s = pow(max(dot(n,H),0.),240.)*1.6 + pow(max(dot(n,H),0.),40.)*0.10;
          col += uLCol[i]*s*90./(60.+d*d);
        }
        // the floe: glowing shelf of submerged ice + foam fringe
        float th = atan(p.y,p.x); float fr = length(p)/floeR(th);
        float shelf = ss(1.17,1.0,fr);
        col = mix(col, vec3(0.03,0.30,0.33)*(0.5+0.5*r1.z), shelf*shelf*0.55);
        float foam = ss(1.03+0.07*uWave,1.0,fr + (r2.z-0.5)*0.05)*smoothstep(0.3,0.75,r3.z+ r2.z*0.5 - 0.15 + uWave*0.25);
        col = mix(col, vec3(0.50,0.72,0.78), foam*(0.45+0.4*uWave)*step(0.9,fr));
        // boat wake
        vec2 bd = uBoat.zw; vec2 rel = p - uBoat.xy; float along = -dot(rel,bd); float side = dot(rel,vec2(-bd.y,bd.x));
        float wk = 0.7*smoothstep(-6.,2.,along)*exp(-max(along,0.)*0.075)*ss(2.2+along*0.16,0.4+along*0.05,abs(side));
        wk *= smoothstep(0.25,0.75,r2.z*0.7+r3.z*0.6+wk*0.25);
        col = mix(col, vec3(0.45,0.62,0.68), clamp(wk,0.,1.)*0.7);
        // whitecaps in rough weather
        float cap = smoothstep(0.55,1.0,uWave)*smoothstep(0.62,0.9,crest*0.6+r1.z*0.35+r2.z*0.25);
        col = mix(col, vec3(0.5,0.66,0.7), cap*0.5/(1.+dist*0.004));
        float fogF = 1.-exp(-dist*uFogDensity*(0.55+0.45*uFog));
        fogF = max(fogF, smoothstep(700.,3600.,dist));
        col = mix(col, uFogCol, fogF);
        gl_FragColor = vec4(col,1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.renderOrder = -5;
  return mesh;
}
