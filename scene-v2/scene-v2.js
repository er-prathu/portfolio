/* =====================================================================================================================
   THE COASTAL ROOM (scene v2) — the Blender-built environment for the 3D desk (room.html's default).
   room.html builds the interactive things (television logic, tapes, menus, weather, camera, picking) and hands this file
   the groups it should fill. This file loads the 13 GLBs and the runtime sky/sea, puts each model into its group, lights
   the room, and blends its moods. It adds no renderer, no loop and no second picture surface.

   Space: every GLB shares one origin (the floor under the desk's centre). The desk stands at z = -0.5 in the room, so
   the whole set hangs from one group at (0, 0, DZ).
   Light: the bounced daylight and lamplight were baked into a small 3D texture (light/volume.bin, three groups of
   first-order SH: window, room, lamp) and a desk map (light/desk.png). Colours come from the mood at run time.
   ===================================================================================================================== */
(() => {
  'use strict';
  const BASE = 'scene-v2/', REV = ((document.currentScript || {}).src || '').match(/\?v=\w+$|$/)[0];   // the build stamps a version, so a new release never mixes with cached files
  // [file, needed]: the room can't stand without the needed ones; a missing optional one only leaves a gap in the view
  const FILES = [['room', 1], ['window', 1], ['desk', 1], ['crt-tv', 1], ['vcr', 1], ['desk-lamp', 1], ['vhs-tapes', 1], ['books', 1], ['coffee-mug', 1],
    ['curtains', 0], ['indoor-plant', 0], ['palm-trees', 0], ['beach', 0], ['runtime/ocean', 0], ['runtime/sky', 1]];
  const EXT = /^(palm|beach|runtime)/;
  const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'clearcoatRoughnessMap', 'clearcoatMap', 'clearcoatNormalMap', 'specularIntensityMap', 'specularColorMap'];

  /* the look, tuned against the Blender renders (exp: exposure; vr/sky/vl: baked window, sky-bounce and lamp light) */
  const MOOD = {
    afternoon: { exp: .83, sun: 3.9, env: .75, hemi: .6, crt: .08, glow: [.18, .165, .145], tint: [1, .98, .94], vr: [1.30, 1.23, 1.12], sky: [.95, .97, 1], vsi: 6, vl: [0, 0, 0], tr: .28, ff: .8 },
    sunset: { exp: .89, sun: 4.6, env: .42, hemi: .5, crt: .08, glow: [.34, .18, .09], tint: [1.1, .84, .62], vr: [1.18, .82, .54], sky: [1, .78, .60], vsi: 2.8, vl: [0, 0, 0], tr: .12, ff: .6 },
    night: { exp: 1.33, sun: .24, env: .28, hemi: .05, crt: .07, glow: [.004, .005, .008], tint: [1.2, .95, .7], vr: [.036, .036, .040], sky: [.54, .70, 1], vsi: .75, vl: [.36, .18, .075], tr: .28, ff: 1 },
  };
  MOOD.morning = Object.assign({}, MOOD.afternoon, { exp: .89, sun: 2.9 });
  const LAMP = 6.2, SHADE = 1.6, BOUNCE = .42;   // the desk lamp, its glowing shade, and its pool on the desk

  /* images that look the same at half their size: under 0.06 % of the pixels moved by more than 4 of 255 in any of the site's
     shots, measured one by one (README, "Texture sizes"). The rest (floor, desk top, book and tape labels, the set's front)
     stay whole. Computers with a dense screen keep every image as it is. */
  const HALF = new Set(['tv_orm_1024', 'tv_normal_1024', 'vcr_color_1024', 'vcr_orm_1024', 'vcr_normal_1024', 'props_orm_1024', 'mug_basecolor_1024', 'lamp_color_1024', 'lamp_orm_1024', 'lamp_normal_1024',
    'win_paint_color', 'win_paint_orm', 'win_paint_normal', 'atlas_color_v3', 'pothos_orm_1024', 'pothos_atlas_normal', 'arch_plaster_color', 'arch_plaster_normal', 'arch_oak_orm', 'arch_oak_normal', 'desk_wear_coatrough_1024x512']);

  const clamp01 = x => Math.max(0, Math.min(1, x));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function grab(url, as) {   // two tries: a dropped connection on a phone shouldn't cost the scene
    for (let i = 0; ; i++) {
      try { const r = await fetch(BASE + url + REV); if (!r.ok) throw new Error('HTTP ' + r.status); return await r[as](); }
      catch (e) { if (i) throw new Error(url + ': ' + (e.message || e)); await wait(500); }
    }
  }
  const hex = b => [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
  const quickHash = b => { const u = new Uint8Array(b); let h = 2166136261; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619); return u.length + ':' + (h >>> 0); };   // crypto.subtle is missing on plain http
  /* the image behind each texture of a GLB, by content: six images are stored in two files each */
  async function imageHashes(buf) {
    const n = new DataView(buf).getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))), bin = 28 + n, out = [];
    for (const im of j.images || []) {
      const v = j.bufferViews[im.bufferView], part = buf.slice(bin + (v.byteOffset || 0), bin + (v.byteOffset || 0) + v.byteLength);
      out.push(window.crypto && crypto.subtle ? hex(await crypto.subtle.digest('SHA-256', part)) : quickHash(part));
    }
    return (j.textures || []).map(t => [out[t.source], (j.images[t.source] || {}).name]);
  }

  /* ---------- two shader-chunk edits, shared by every lit material ---------- */
  function patchChunks(T, DZ) {
    const C = T.ShaderChunk, sub = (s, a, b) => { const r = s.replace(a, b); if (r === s) console.warn('scene v2: a shader chunk did not match', String(a).slice(0, 60)); return r; };
    // light bounced around the room still reaches the lamp's shadow
    C.lights_fragment_begin = sub(C.lights_fragment_begin, /directLight\.color \*= (.*getShadow\( spotShadowMap.*) : 1\.0;/, 'directLight.color *= mix(.16,1.,$1 : 1.0);');
    // indoors, sun and moon only arrive through the window opening: nothing leaks round the walls, and nothing beyond
    // the reach of the shadow map is lit by mistake
    C.lights_fragment_begin = sub(C.lights_fragment_begin, 'getDirectionalLightInfo( directionalLight, geometry, directLight );', `getDirectionalLightInfo( directionalLight, geometry, directLight );
    #ifndef OUTDOOR
    { vec3 wp = (vec4(geometry.position, 0.) * viewMatrix).xyz + cameraPosition, sd = inverseTransformDirection(directLight.direction, viewMatrix);
      float st = (${(DZ - .47).toFixed(3)} - wp.z) / min(sd.z, -1e-3); vec2 sh = wp.xy + sd.xy * st;
      directLight.color *= st < 0. || sd.z > -1e-3 ? 1. : step(abs(sh.x), .70) * step(.94, sh.y) * step(sh.y, 2.66); }
    #endif`);
  }

  window.DeskV2 = {
    async load(X) {
      const { T, renderer, scene, camera, spot, sun, hemi, tvLight, bounce, shade, DZ, W, reduce, touch } = X;
      const t0 = performance.now(), stats = { files: {}, missing: [] };
      let tier = X.tier;   // 2 high, 1 medium, 0 low
      patchChunks(T, DZ);
      const ANI = Math.min([2, 4, touch ? 4 : 8][tier], renderer.capabilities.getMaxAnisotropy());
      const v3 = () => ({ value: new T.Vector3() });
      const U = { time: { value: 0 }, wind: { value: 1 }, inWind: { value: 0 }, glow: v3(), trans: { value: .28 }, haze: v3(), vol: { value: null }, desk: { value: null }, vr: v3(), vs: v3(), vl: v3(), x0: v3(), sz: v3(), vk: { value: new T.Vector2() }, ff: { value: 1 } };

      /* one patch for every material: wind, light through leaves and linen, baked room light, haze, wear on the desk */
      const z = n => (n + DZ).toFixed(3);
      function patch(m, add) {
        const o = m.userData.v2 = Object.assign(m.userData.v2 || {}, add);
        m.onBeforeCompile = q => {
          Object.assign(q.uniforms, { uVol: U.vol, uDesk: U.desk, uVR: U.vr, uVS: U.vs, uVL: U.vl, uX0: U.x0, uSZ: U.sz, uVK: U.vk, uFF: U.ff, uT: U.time, uW: o.phase ? U.wind : U.inWind, uGlow: U.glow, uTr: U.trans, uHz: U.haze });
          let v = q.vertexShader, f = q.fragmentShader;
          if (o.wind) v = 'attribute float _wind;' + (o.phase ? 'attribute float _phase;' : '') + 'uniform float uT,uW;\n' + v.replace('#include <begin_vertex>', `#include <begin_vertex>
            { float ph = ${o.phase ? '_phase*6.2832' : '0.'}; float a = uW*_wind*${o.wind.toFixed(4)};
              transformed.x += a*(sin(uT*.9+ph)+.35*sin(uT*2.3+ph*1.7+position.y*3.)); transformed.z += a*(${(o.push || 0).toFixed(2)}+.6*sin(uT*.7+ph*1.3+1.)); transformed.y -= a*.25*(1.+sin(uT*.8+ph)); }`);
          if (o.hazeAttr) { v = 'attribute float _haze;varying float vHz;\n' + v.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHz=_haze;'); f = 'uniform vec3 uHz;varying float vHz;\n' + f.replace('#include <output_fragment>', '#include <output_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,uHz,vHz);'); }
          else if (o.haze) f = 'uniform vec3 uHz;\n' + f.replace('#include <output_fragment>', `#include <output_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,uHz,${o.haze.toFixed(3)});`);
          if (o.vol || o.trans) {
            v = 'varying vec3 vWP;\n' + v.replace('#include <project_vertex>', `#include <project_vertex>
            { vec4 wq = vec4(transformed, 1.);
            #ifdef USE_INSTANCING
              wq = instanceMatrix * wq;
            #endif
              vWP = (modelMatrix * wq).xyz; }`);
            f = 'varying vec3 vWP;\n' + f;
          }
          if (o.vol) f = `uniform highp sampler3D uVol;uniform sampler2D uDesk;uniform vec3 uVR,uVS,uVL,uX0,uSZ;uniform vec2 uVK;uniform float uFF;
            vec4 vsh(vec3 p, float c) { p.z = clamp(p.z, .5/32., 1.-.5/32.); vec4 t = texture(uVol, vec3(p.xy, (p.z+c)/3.)); t.x *= t.x; return vec4(t.x, (t.yzw*2.-1.)*t.x); }
            ` + f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
            { vec3 wn = inverseTransformDirection(geometry.normal, viewMatrix), wr = inverseTransformDirection(reflect(-geometry.viewDir, geometry.normal), viewMatrix), p = (vWP + wn*.045 - uX0)/uSZ;
              vec4 a = vsh(p, 0.), b = vsh(p, 1.)*uVK.x, l = vsh(p, 2.)*uVK.y;
              float er = max(0., a.x+2.*dot(a.yzw, wn)), es = max(0., b.x+2.*dot(b.yzw, wn)), el = max(0., l.x+2.*dot(l.yzw, wn));
              float so = clamp((a.x+b.x+2.2*dot(a.yzw+b.yzw, wr))*1.25, 0., 1.);
              ${o.desk ? `if (wn.y > .9) { vec4 d = texture2D(uDesk, vec2((vWP.x+.81)/1.62, (vWP.z-(${z(-.37)}))/.74)); er = d.r; es = d.g*uVK.x; so = clamp(d.r*1.1+d.g*.5, 0., 1.); }` : ''}
              iblIrradiance = vec3(0.); er *= mix(.45, 1.12, smoothstep(.2, .68, er))*mix(1., uFF, smoothstep(${z(-.36)}, ${z(.15)}, vWP.z));
              float fo = ${o.curtain ? `mix(.38, 1.12, smoothstep(${z(-.415)}, ${z(-.325)}, vWP.z))` : '1.'}; irradiance = PI*fo*(uVR*er+uVS*es+uVL*el);
              float sk = mix(.32+.68*so*so, sqrt(so), metalnessFactor); radiance *= sk;
              #ifdef USE_CLEARCOAT
                clearcoatRadiance *= so*so;
              #endif
            }`);
          if (o.trans) {
            f = 'uniform float uTr;uniform vec3 uGlow;\n' + f.replace('#include <lights_physical_pars_fragment>', T.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n reflectedLight.directDiffuse += uTr * saturate( dot( - geometry.normal, directLight.direction ) ) * directLight.color * material.diffuseColor;'));
            if (o.curtain) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*uGlow*mix(.45,1.1,smoothstep(${z(-.415)},${z(-.325)},vWP.z))*(1.-smoothstep(.72,1.3,abs(vWP.x)))*smoothstep(.55,1.3,vWP.y);`);
          }
          if (o.matte) f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directSpecular*=.1;reflectedLight.indirectSpecular*=.35;');
          if (o.spec !== undefined) f = f.replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.directSpecular*=${o.spec.toFixed(2)};reflectedLight.indirectSpecular*=vec3(${(o.specTint || [1, 1, 1]).map(x => (x * o.spec).toFixed(3)).join()});`);
          if (o.envx) f = f.replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.indirectSpecular*=${o.envx.toFixed(2)};`);
          if (o.uv2coat) {   // the desk's wear map sits on the second UV set, which r147 only reads for AO and light maps
            v = 'varying vec2 vWearUv;\n' + (/attribute vec2 uv2;/.test(v) ? '' : 'attribute vec2 uv2;\n') + v.replace('#include <uv_vertex>', '#include <uv_vertex>\nvWearUv=uv2;');
            f = 'varying vec2 vWearUv;\n' + f.replace('#include <lights_physical_fragment>', T.ShaderChunk.lights_physical_fragment.replace('texture2D( clearcoatRoughnessMap, vUv )', 'texture2D( clearcoatRoughnessMap, vWearUv )'));
          }
          q.vertexShader = v; q.fragmentShader = f;
        };
        m.customProgramCacheKey = () => 'v2:' + JSON.stringify(o); m.needsUpdate = true;
      }

      /* ---------- load everything at once ---------- */
      let got = 0; const total = FILES.length + 6, tick = () => X.progress && X.progress(++got / total);
      const TL = new T.TextureLoader();
      const tex = (f, set) => new Promise((ok, no) => { const go = n => TL.load(BASE + f + REV, t => { set(t); tick(); ok(t); }, undefined, () => (n ? wait(500).then(() => go(n - 1)) : no(new Error(f)))); go(1); });
      const rt = (f, srgb) => tex('runtime/' + f, t => { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = ANI; if (srgb) t.encoding = T.sRGBEncoding; });
      const halve = !X.keep && (touch || tier < 2 || (window.devicePixelRatio || 1) < 1.5);
      const N = {}, GT = {}, borrow = [], pool = new Map(), gl3 = new T.GLTFLoader(); let shared = 0;
      // halved step by step (each step averages 2x2 texels, so nothing is skipped); on a canvas, then the original is let go
      const small = (im, max) => {
        let w = im.width, h = im.height, from = im; if (Math.max(w, h) <= max) return im;
        while (Math.max(w, h) > max) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(from, 0, 0, w, h); if (from !== im) from.width = from.height = 0; from = c; }
        if (im.close) im.close(); return from;
      };
      async function glb([f, needed]) {
        try {
          const a = performance.now(), buf = await grab(f + '.glb', 'arrayBuffer'), hs = await imageHashes(buf);
          const g = await new Promise((ok, no) => gl3.parse(buf, '', ok, no));
          let tris = 0;
          g.scene.traverse(o => {
            if (o.name) N[o.name] = o;
            if (!o.isMesh) return;
            o.userData.file = f; tris += o.geometry.index.count / 3;
            for (const k of SLOTS) {
              const t = o.material[k]; if (!t) continue;
              const as = g.parser.associations.get(t), [h, img] = as && hs[as.textures] || []; t.anisotropy = ANI;
              if (!h) continue;
              if (t.image.width === 1) { borrow.push([o.material, k, img, t]); continue; }   // the picture is in another file: see below
              const key = [h, t.encoding, t.wrapS, t.flipY].join();
              if (!pool.has(key)) { pool.set(key, t); t.name = img || ''; t.image = small(t.image, !tier || (halve && HALF.has(img)) ? 512 : 4096); } else if (pool.get(key) !== t) { o.material[k] = pool.get(key); shared++; }
            }
          });
          GT[f] = g.scene; stats.files[f] = { kb: Math.round(buf.byteLength / 1024), ms: Math.round(performance.now() - a), tris };
        } catch (e) { if (needed) throw e; console.warn('scene v2: left out', f, e.message || e); stats.missing.push(f); }
        tick();
      }
      const SH = ['sky', 'ocean', 'foam-skirt', 'sand'];
      const [M, vj, vb, sky, sea, sand, deskMap, src] = await Promise.all([
        grab('runtime/moods.json', 'json'), grab('light/volume.json', 'json'), grab('light/volume.bin', 'arrayBuffer').then(b => { tick(); return b; }),
        rt(halve ? 'sky-data-1k.jpg' : 'sky-data-2k.jpg'), rt('sea-data-1k.jpg'), rt('sand-512.jpg', true),
        tex('light/desk.png', t => { t.flipY = false; t.generateMipmaps = false; t.minFilter = T.LinearFilter; }),
        Promise.all(SH.map(n => Promise.all([grab(`runtime/${n}.vert.glsl`, 'text'), grab(`runtime/${n}.frag.glsl`, 'text')]))).then(s => { tick(); return s; }),
        ...FILES.map(glb),
      ]);

      // pictures two models share are only in one of their files (scripts/dedupe-scene-v2.py)
      for (const [m, k, name, dot] of borrow) {
        let t = [...pool.values()].find(x => x.name === name && x.encoding === dot.encoding);
        if (!t) { const like = [...pool.values()].find(x => x.name === name); if (!like) throw new Error('missing picture ' + name); t = like.clone(); t.encoding = dot.encoding; t.needsUpdate = true; pool.set(name + t.encoding, t); }
        m[k] = t; dot.dispose(); shared++;
      }

      const vt = new T.Data3DTexture(new Uint8Array(vb), vj.G[0], vj.G[1], vj.G[2] * 3);
      vt.format = T.RGBAFormat; vt.minFilter = vt.magFilter = T.LinearFilter; vt.unpackAlignment = 1; vt.needsUpdate = true;
      U.vol.value = vt; U.desk.value = deskMap; U.x0.value.set(vj.X0[0], vj.X0[1], vj.X0[2] + DZ); U.sz.value.set(...vj.SZ); U.vk.value.set(1 / vj.winS, vj.lm);

      /* the generated exterior shaders, with the motion Blender's stills didn't need: the swell drifts, the wash runs up the
         sand and back, clouds cross the sky. Distant water moves less, so it never sparkles. */
      const swap = (s, pairs) => { for (const [a, b] of pairs) { if (!s.includes(a)) console.warn('scene v2: shader line not found:', a); s = s.replace(a, b); } return s; };
      /* one clock for everything at the water's edge: a wave lands every 9 s, a little earlier or later along the shore, runs
         up to 4.5 m over the sand and slides back. Sea and sand both read it, so they agree where the two meshes meet. */
      const SHORE = `uniform float uT;
float beat(float az) { return uT/9.0 + .008*az + .12*sin(az*.11) + 1.0; }
float runup(float q) { float p = fract(q); return 4.5*(.7 + .3*sin(floor(q)*2.4))*ss(0.0, .3, p)*(1.0 - ss(.3, 1.0, p)); }
float thin(float x, float R) { return 1.0 - .4*ss(1.0, 5.0, x + R)*ss(0.0, 1.0, R); }
`;
      const MOVE = {
        /* foam edges are drawn at least a pixel wide: far out they are thinner than that, and crawled */
        sky: [['void main() {', 'uniform float uT;\nvoid main() {'], ['+ p_cl_off;', '+ p_cl_off + uT*.00035;'], ['(n46.rgb).z * p_stars', '(n46.rgb).z*smoothstep(.07,.2,(n46.rgb).z)*p_stars']],
        ocean: [['void main() {', SHORE + 'uniform float uSwell;\nfloat ssw(float a, float b, float x, float w) { w = min(w, 4.0*(b - a)); return ss(a - w*.5, b + w*.5, x); }\nvoid main() {\n  float q = beat(v_az), p = fract(q), id = mod(floor(q), 97.0), R = runup(q);'],
          // ripples at a real speed (one tile is about 27 m), the two layers crossing so the light on them keeps changing
          ['vec4 n80 = texture2D(t_sea, (n79).xy);', 'vec4 n80 = texture2D(t_sea, (n79).xy + uT*vec2(.012, -.034));'], ['vec4 n89 = texture2D(t_sea, (n88).xy);', '\n#ifdef SIMPLE\n  vec4 n89 = n80;\n#else\n  vec4 n89 = texture2D(t_sea, (n88).xy + uT*vec2(-.009, -.013));\n#endif\n'],
          ['vec4 n102 = texture2D(t_sea, (n101).xy);', 'vec4 n102 = texture2D(t_sea, (n101).xy + uT*vec2(.0008, -.0012));'],
          // three breakers walk in from 44 m to the sand, one place further each beat; each keeps its own gaps in the foam
          ['float n25 = n20 * 0.8;', 'float n25 = n20 * mix(.8, .55, p);'], ['float n27 = n26 - 10.0;', 'float n27 = n26 - mix(13.0, 0.0, p);'], ['float n33 = n32 + 3.7;', 'float n33 = n32 + 3.7 + id*.381;'], ['float n35 = ss(0.1, 0.35, n34);', 'float n35 = ss(mix(.1, -.5, p), mix(.35, -.2, p), n34);'],
          ['float n38 = n20 * 1.3;', 'float n38 = n20 * mix(1.3, .8, p);'], ['float n40 = n39 - 23.0;', 'float n40 = n39 - mix(27.0, 13.0, p);'], ['float n46 = n45 + 8.5100002;', 'float n46 = n45 + 3.7 + (id + 1.0)*.381;'], ['float n48 = ss(0.35, 0.62, n47);', 'float n48 = ss(mix(.4, .1, p), mix(.66, .35, p), n47);'], ['float n50 = n49 * 0.92;', 'float n50 = n49 * mix(.85, 1.0, p);'],
          ['float n51 = n20 * 1.8;', 'float n51 = n20 * mix(1.8, 1.3, p);'], ['float n53 = n52 - 41.0;', 'float n53 = n52 - mix(44.0, 27.0, p);'], ['float n59 = n58 + 15.1700001;', 'float n59 = n58 + 3.7 + (id + 2.0)*.381;'], ['float n61 = ss(0.55, 0.8, n60);', 'float n61 = ss(mix(.7, .4, p), mix(.95, .66, p), n60);'], ['float n63 = n62 * 0.8;', 'float n63 = n62 * .85 * ss(0.0, .5, p);'],
          ['float n171 = n170 * 0.8;', 'float n171 = n170 * mix(.8, 1.0, p);'],
          // the wash: the last breaker's foam thins and slides back until the next one lands on it
          ['float n23 = ss(0.3, 5.1999998, n22);', 'float n23w = fwidth(n22), n23 = ssw(0.3, mix(5.2, 1.8, ss(.15, .7, p)), n22, n23w);'], ['float n24 = 1.0 - n23;', 'float n24 = (1.0 - n23) * thin(n22, R);'],
          // the swell further out: long low bands travelling in, gone before they are too thin to draw
          ['float n107 = n106 - 0.5;', 'float sw = v_ds + n20*1.6 + uT*3.1, fs = max(fwidth(v_ds), 0.0);\n  float n107 = n106 - 0.5 + uSwell*ss(14.0, 40.0, v_ds)*(1.0 - ss(200.0, 480.0, v_ds))*(.12*sin(sw*.2417)*(1.0 - ss(5.0, 12.0, fs)) + .07*sin(sw*.137 + v_az*.13 + 1.3)*(1.0 - ss(9.0, 20.0, fs)));'],
          ...[['n28', '-0.5, 0.35', 'n27'], ['n41', '-0.5, 0.35', 'n40'], ['n54', '-0.5, 0.35', 'n53'], ['n29', '0.5, 5.5', 'n27'], ['n42', '0.5, 6.0', 'n40'], ['n55', '0.5, 4.5', 'n53'], ['n67', '0.78, 1.1799999', 'n66']].map(([o, e, x]) => [`float ${o} = ss(${e}, ${x});`, `float ${o} = ssw(${e}, ${x}, fwidth(${x}));`]),
          ['vec4 n13 = texture2D(t_sea, (n12).xy);', 'vec4 n13 = texture2D(t_sea, (n12).xy + uT*vec2(.004, .003));']],
        'foam-skirt': [['void main() {', 'uniform float uT;\nvoid main() {'], ['float n5 = ss(0.8, 1.25, n4);', 'float n5w = min(1.5, fwidth(n4)), n5 = ss(0.8 - n5w*.5, 1.25 + n5w*.5, n4);'], ['vec4 n2 = texture2D(t_sea, (n1).xy);', 'vec4 n2 = texture2D(t_sea, (n1).xy + uT*vec2(.004, .007));']],
        sand: [['void main() {', SHORE + 'void main() {\n  float R = runup(beat(v_az));'],
          ['float n20 = ss(-2.4000001, 0.4, n19);', 'float n20 = ss(-2.4 - R, .4 - R, n19) * thin(n19, R);'],
          ['float n25 = n24 * 0.34;', 'float n25 = n24*.34 + .4*ss(-1.2 - R, .6 - R, n19)*ss(0.0, 1.0, R);']],   // a film of water behind the edge
      };
      const maps = { t_sky: sky, t_sea: sea, t_sand: sand }, ext = {}, skyT = { value: 0 }, seaT = { value: 0 }, swell = { value: 1 };
      SH.forEach((n, i) => {
        const u = { uT: n === 'sky' ? skyT : seaT, uSwell: swell };
        for (const k in M.exterior.sunset) { const v = M.exterior.sunset[k]; u['p_' + k] = { value: Array.isArray(v) ? new T.Vector3(...v) : v }; }
        for (const k in maps) u[k] = { value: maps[k] };
        const see = n === 'foam-skirt';
        ext[n] = new T.ShaderMaterial({ name: 'V2_' + n, vertexShader: src[i][0], fragmentShader: swap(src[i][1], MOVE[n]), uniforms: u, side: T.DoubleSide, transparent: see, depthWrite: !see && n !== 'sky' });
      });

      /* the tube's picture has 192 scanline pairs and 480 rows of grain on a screen that is often 100 pixels tall: detail finer
         than the pixels turned into moving bands and speckle. Each now fades out as it drops below what the screen can show. */
      if (X.crt) {
        X.crt.fragmentShader = swap(X.crt.fragmentShader, [
          ['col *= mix(1.0, .82 + .18 * sin(uv.y * 384.0 * 3.14159), uCRT);', 'float rows = 192.0 * length(vec2(dFdx(vUv.y), dFdy(vUv.y)));\n        col *= mix(1.0, .82 + .18 * sin(uv.y * 384.0 * 3.14159) * (1.0 - smoothstep(.2, .45, rows)), uCRT);'],
          ['col += (hash(uv * vec2(640.0, 480.0) + uTime * 13.7) - .5) * .045 * uCRT;', 'col += (hash(floor(uv * vec2(320.0, 240.0)) + floor(uTime * 24.0) * 1.37) - .5) * .045 * uCRT * (1.0 - smoothstep(.25, .7, rows));']]);
        X.crt.needsUpdate = true;
      }

      /* ---------- materials ---------- */
      const fresh = [], known = new Set();
      for (const f in GT) GT[f].traverse(o => { if (o.isMesh) fresh.push(o); });
      for (const o of fresh) {
        const n = o.name, f = o.userData.file, out = EXT.test(f), m = o.material, sheer = m.transparent;
        o.castShadow = !out && !sheer && !/Lamp_Bulb|CRT_Screen/.test(n); o.receiveShadow = !out && !sheer; m.shadowSide = T.DoubleSide;
        if (out) { m.defines = Object.assign(m.defines || {}, { OUTDOOR: '' }); m.fog = false; }
        if (n === 'Ocean_Surface') o.material = ext.ocean;
        if (n === 'Ocean_FoamSkirts') o.material = ext['foam-skirt'];
        if (n === 'Beach_Sand') o.material = ext.sand;
        if (n === 'Sky_Dome') { o.material = ext.sky; o.renderOrder = -2; }
        if (o.material !== m) continue;
        if (n === 'Headlands') patch(m, { hazeAttr: 1 });
        if (/^Curtain_[LR](_\d)?$/.test(n)) patch(m, { wind: .035, push: .9, trans: 1, curtain: 1 });
        if (n === 'Pothos_Foliage') patch(m, { wind: .008, trans: 1 });
        if (/Fronds$/.test(n)) {

          patch(m, { wind: n === 'Palm_Mid_Fronds' ? .05 : .06, phase: 1, matte: 1, haze: n === 'Palm_Mid_Fronds' ? .15 : 0 });
        }
        if (n === 'Beach_Plants') patch(m, { wind: .03, phase: 1, matte: 1, haze: .15 });
        if (n === 'Beach_Rocks') patch(m, { matte: 1, haze: .15 });
        if (n === 'Palm_Trunks') patch(m, { matte: 1, haze: .04 });
        if (n === 'Desk_Top') patch(m, { uv2coat: 1, desk: 1 });
        if (/^(CRT_Body|VCR_Body)$/.test(n)) patch(m, { envx: 2 });
        if (/Hardware/.test(n)) patch(m, { spec: .75 });
        if (n === 'Lamp_Body') patch(m, { spec: .6 });
        if (n === 'Mug_Coffee') patch(m, { spec: .45, specTint: [1, .8, .62] });
        if (!out && m.isMeshStandardMaterial && !sheer && !/Bulb/.test(n)) patch(m, { vol: 1 });
        if (sheer) m.depthWrite = false;
        if (n === 'Room_ContactAO') o.renderOrder = 1;
        m.userData.env0 = 1; if (out) m.userData.envFix = .6;
        known.add(m);
      }

      /* ---------- put the models into the room's own groups ---------- */
      const root = new T.Group(); root.name = 'V2_Room'; root.position.z = DZ;
      for (const f in GT) root.add(GT[f]);
      root.updateMatrixWorld(true);
      X.adopt(N, root);   // room.html empties its groups, moves the models in, and keeps the handles it animates
      scene.add(root);
      // what stays from the room (bookshelf, armchair, laptop, phone…) stands in the same baked light
      scene.traverse(o => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) {
          if (known.has(m) || !m.isMeshStandardMaterial) continue;
          known.add(m); m.userData.env0 = m.envMapIntensity;
          if (!m.transparent && !Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) patch(m, { vol: 1 });
        }
      });

      /* ---------- lights: the room's own, set to the baked room ---------- */
      renderer.shadowMap.type = T.VSMShadowMap;
      const sized = (l, n) => { const s = l.shadow; s.mapSize.setScalar(n); ['map', 'mapPass'].forEach(k => { if (s[k]) { s[k].dispose(); s[k] = null; } }); };
      Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: .5, far: 14 }); sun.shadow.camera.updateProjectionMatrix();
      Object.assign(sun.shadow, { bias: -.0004, normalBias: .022 });
      sun.target.position.set(0, 1.1, .2 + DZ);
      Object.assign(spot, { distance: 1.55, angle: 1.05, penumbra: 1, decay: 2 }); spot.color.setRGB(1, .58, .31);
      spot.position.set(-.31, 1.075, .143 + DZ); spot.target.position.set(-.31 + .614, 1.075 - .756, .143 + .226 + DZ);
      Object.assign(spot.shadow, { bias: -.0006, normalBias: .006 }); spot.shadow.camera.near = .05;
      /* what each level draws. The blur is counted in texels, so it shrinks with the map and the shadow's edge stays as soft.
         Low also leaves out the lamp's own shadow, the dune plants, a third of the palm leaflets and one layer of waves. */
      const LV = [{ sun: 512, sunBlur: 6, lamp: 0, lampBlur: 8 }, { sun: 1024, sunBlur: 8, lamp: 512, lampBlur: 12 }, { sun: 1024, sunBlur: 10, lamp: 1024, lampBlur: 20 }];
      function level() {
        const L = LV[tier], low = !tier; sized(sun, L.sun); Object.assign(sun.shadow, { radius: 1.9 * L.sun / 1024, blurSamples: L.sunBlur });
        sized(spot, L.lamp || 512); Object.assign(spot.shadow, { radius: 9 * (L.lamp || 512) / 1024, blurSamples: L.lampBlur }); spot.castShadow = !!L.lamp;
        if (N.Beach_Plants) N.Beach_Plants.visible = !low;
        for (const n of ['Palm_L_Fronds', 'Palm_R_Fronds', 'Palm_Mid_Fronds']) { const g = N[n] && N[n].geometry; if (!g) continue; g.userData.all = g.userData.all || g.index; if (low && !g.userData.few) g.userData.few = fewer(g); g.setIndex(low ? g.userData.few : g.userData.all); }
        ext.ocean.defines = low ? { SIMPLE: '' } : {}; ext.ocean.needsUpdate = true;
      }
      function fewer(g) {   // every third leaflet goes; the ribs (longer strips) stay
        const ix = g.index.array, out = []; let start = 0, n = 0;
        while (start < ix.length) { let top = Math.max(ix[start], ix[start + 1], ix[start + 2]), end = start + 3; while (end < ix.length && Math.min(ix[end], ix[end + 1], ix[end + 2]) <= top) { top = Math.max(top, ix[end], ix[end + 1], ix[end + 2]); end += 3; } if (end - start > 9 || n++ % 3) for (let i = start; i < end; i++) out.push(ix[i]); start = end; }
        return new T.BufferAttribute(new ix.constructor(out), 1);
      }
      level();
      tvLight.position.set(0, 1.09, .24 + DZ); tvLight.distance = 2.6; tvLight.decay = 2;
      shade.position.set(-.30, 1.075, .10 + DZ); shade.distance = .45; shade.decay = 2; shade.color.setRGB(1, .6, .3);
      bounce.position.set(-.47, .93, .13 + DZ); bounce.distance = .75; bounce.decay = 2; bounce.color.setRGB(1, .62, .36);
      N.Lamp_Bulb.material.emissive.setRGB(1, .62, .32);
      const coast = N.Coast_Lights; if (coast) { coast.material.emissive.setRGB(1, .72, .4); coast.visible = false; }

      /* reflections: a small probe room per mood, baked once each when first needed */
      const envs = {}; let pm = null;
      function env(name) {
        if (envs[name]) return envs[name];
        pm = pm || new T.PMREMGenerator(renderer);
        const p = MOOD[name], L = M.lighting[name], E = M.exterior[name], night = name === 'night', es = new T.Scene(), g = new T.Group(), c = a => new T.Color(...a); es.add(g);
        const box = new T.Mesh(new T.BoxGeometry(6.6, 4, 5.7), [0, 1, 2, 3, 4, 5].map(i => new T.MeshBasicMaterial({ side: T.BackSide, color: c(L.roomFillColor.map((v, k) => v * p.tint[k])).multiplyScalar((night ? .018 : .42) * (i === 3 ? .3 : i === 2 ? .9 : .75)) })));
        box.position.set(0, 2, 2.25); g.add(box);
        for (const x of [-.36, .36]) {
          const q = c(E.sky1), grey = (q.r + q.g + q.b) / 3; if (!night) q.lerp(new T.Color(grey, grey, grey), .75);
          const w = new T.Mesh(new T.PlaneGeometry(.62, 1.7), new T.MeshBasicMaterial({ color: q.multiplyScalar(night ? 1.4 : 1.5) })); w.position.set(x, 1.85, -.5); g.add(w);
        }
        const tv = new T.Mesh(new T.PlaneGeometry(.26, .2), new T.MeshBasicMaterial({ color: new T.Color(.064, .16, .6) })); tv.position.set(0, 1.1, .1); g.add(tv);
        g.position.set(0, -1.05, -.75);
        const out = envs[name] = pm.fromScene(es, .02, .05, 20).texture;
        es.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()); } });
        return out;
      }

      /* ---------- moods: night → sunset → day, plus the weather, worked out only when something changed ---------- */
      const mix = (a, b, k) => a + (b - a) * k, isA = Array.isArray;
      const into = (o, a, b, k) => {
        for (const n in b) {
          const y = b[n], x = a[n] === undefined ? y : a[n];
          if (isA(y)) { const t = isA(o[n]) ? o[n] : (o[n] = [0, 0, 0]); for (let i = 0; i < 3; i++) t[i] = mix(x[i], y[i], k); }
          else if (typeof y === 'number') o[n] = mix(x, y, k);
        }
      };
      const E = {}, P = {}, L = {}, tmp = new T.Color(), rainy = M.exterior.rain || M.exterior.afternoon;
      const cur = { key: '', envName: '', lampBase: 0, crt: .09, day: -1, dm: '', over: 0, nk: 0 };
      function setMood(s) {   // s: { day 0..1, dayMood, lamp 0..1, shut 0..1 }; returns true when the sun moved
        const d = s.day, dm = s.dayMood, w = W;
        const key = d.toFixed(3) + dm + [s.lamp, s.shut, w.rain, w.storm, w.fog, w.cloud, w.snow, w.clear, w.flash].map(x => x.toFixed(3)).join();
        if (key === cur.key) return false;
        const moved = d !== cur.day || dm !== cur.dm; cur.key = key; cur.dm = dm; cur.day = d;
        const low = dm === 'sunset' || d <= .5, A = low ? 'night' : 'sunset', B = low ? 'sunset' : dm, k = dm === 'sunset' ? d : low ? d * 2 : d * 2 - 1;
        into(E, M.exterior[A], M.exterior[B], k); into(P, MOOD[A], MOOD[B], k); into(L, M.lighting[A], M.lighting[B], k);
        const near = k < .5 ? A : B, nk = low ? 1 - k : 0;   // nk: how much of the night is left
        // weather: a grey sky by day, a closed dark one by night; fog swallows the horizon; lightning floods it all
        const over = clamp01(.88 * Math.min(1, w.rain) + .6 * w.fog + .45 * w.storm + .55 * w.cloud * w.cloud + .5 * w.snow - .3 * w.clear), dim = 1 - .35 * w.storm;
        for (const n in E) if (isA(E[n]) && isA(rainy[n]) && n !== 'sunvec') for (let i = 0; i < 3; i++) E[n][i] = mix(E[n][i], rainy[n][i] * mix(1, .035, nk), over * .92) * dim;
        E.stars *= 1 - over; E.sun_disc *= 1 - over; E.glit *= 1 - .9 * over; E.halo *= 1 - .8 * over;
        E.cover = mix(E.cover, .55, over); E.cl_op = mix(E.cl_op, .8, over);
        const fogK = clamp01(w.fog * .85);
        if (fogK > .01) for (const n of ['sky0', 'sky1', 'sky2', 'sea_far', 'refl', 'cl_lit', 'cl_sh']) for (let i = 0; i < 3; i++) E[n][i] = mix(E[n][i], E.haze[i], fogK);
        E.gain *= 1 + w.flash * mix(.5, 9, nk);
        for (const n in ext) for (const e in E) { const u = ext[n].uniforms['p_' + e]; if (u) { if (isA(E[e])) u.value.set(E[e][0], E[e][1], E[e][2]); else u.value = E[e]; } }
        U.haze.value.set(...E.haze); U.trans.value = P.tr; U.ff.value = P.ff;
        const open = 1 - .78 * s.shut, soft = (1 - .3 * over * (1 - nk)) * dim * open, day = 1 - nk;
        const cool = over * day * .75, vr = P.vr, gy = (vr[0] + vr[1] + vr[2]) / 3, fl = w.flash * open;
        U.vr.value.set(mix(vr[0], gy * .92, cool), mix(vr[1], gy * .99, cool), mix(vr[2], gy * 1.06, cool)).multiplyScalar(soft);
        U.vr.value.x += fl * .55; U.vr.value.y += fl * .62; U.vr.value.z += fl * .8;
        U.vs.value.set(...P.sky).multiplyScalar(P.vsi * (1 - .9 * over) * open); U.vl.value.set(...P.vl).multiplyScalar(s.lamp); U.glow.value.set(...P.glow).multiplyScalar(soft * (1 - .5 * over));
        renderer.toneMappingExposure = P.exp + w.flash * .12;
        sun.color.setRGB(...L.sunColor); sun.intensity = P.sun * (1 - mix(.93, .6, nk) * over) * (1 - s.shut) + w.flash * 1.6;   // shut linen leaves only its own glow
        if (moved) sun.position.set(...L.sunDirection).normalize().multiplyScalar(-9).add(sun.target.position);
        hemi.color.setRGB(L.skyFillColor[0] * P.tint[0], L.skyFillColor[1] * P.tint[1], L.skyFillColor[2] * P.tint[2]);
        hemi.groundColor.setHex(0x8a6a50).lerp(tmp.setHex(0x201812), nk); hemi.intensity = P.hemi * dim + w.flash * .5;
        // the desk lamp: on at night; by day its switch still answers, faintly, as a bulb does in daylight
        cur.lampBase = LAMP * mix(.05, 1, L.lamp) * s.lamp; bounce.intensity = BOUNCE * L.lamp * s.lamp; shade.intensity = SHADE * mix(.05, 1, L.lamp) * s.lamp;
        N.Lamp_Bulb.material.emissiveIntensity = 6 * s.lamp * mix(.12, 1, L.lamp);
        cur.crt = P.crt / .9;
        if (coast) { coast.visible = nk > .02; coast.material.emissiveIntensity = 1.1 * nk * (1 - .7 * w.fog); }
        if (near !== cur.envName) { cur.envName = near; scene.environment = env(near); }
        known.forEach(m => { m.envMapIntensity = m.userData.envFix || m.userData.env0 * P.env; });
        cur.over = over; cur.nk = nk;
        return moved;
      }

      /* the lamp's own shade is left out of the lamp's shadow map: a point source would cut a hard edge the wide bulb
         doesn't make. A camera looking at nothing draws that map alone, so the room itself is only drawn once. */
      const blind = new T.PerspectiveCamera(1, 1, .01, .02); blind.position.set(0, 500, 0); blind.lookAt(0, 501, .001); blind.updateMatrixWorld();
      const hide = [N.Lamp_Body, N.Lamp_Switch].filter(Boolean); let lampDirty = true, sunDirty = true;
      spot.shadow.autoUpdate = sun.shadow.autoUpdate = false;
      function draw() {
        if (lampDirty && spot.castShadow) {
          hide.forEach(o => { o.castShadow = false; }); spot.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true;
          renderer.render(scene, blind); hide.forEach(o => { o.castShadow = true; });
        }
        lampDirty = false;
        if (sunDirty) { sun.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true; sunDirty = false; }
        renderer.render(scene, camera); stats.calls = renderer.info.render.calls;
      }

      /* submit every shader first, let the driver compile them side by side, then read the results. r147 asks for each
         program's uniforms straight after linking, which makes the driver finish one before it starts the next. */
      /* put every texture on the GPU now, then let go of the decoded pictures: they took as much memory again on the CPU side.
         (Safari may hand out <img> elements, which it frees by itself.) A lost context reloads the page, so nothing needs them. */
      function release() {
        const all = new Set(), own = new Set([...pool.values(), sky, sea, sand, deskMap]); let b = 0;
        scene.traverse(o => { for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k] && m[k].isTexture) all.add(m[k]); for (const k in m.uniforms || {}) { const t = m.uniforms[k].value; if (t && t.isTexture) all.add(t); } } }); all.add(vt); all.add(deskMap);
        // the room's own painted surfaces that stay (shelf wood) are 1024-2048 wide for the far corner: half does there
        if (halve) all.forEach(t => { const i = t.image; if (!own.has(t) && i && i.getContext && i.width >= 1024 && i.width >= i.height * 2) { t.dispose(); t.source = new T.Source(small(i, i.width / 2)); t.needsUpdate = true; } });
        const mb = t => { const i = t.image; return i && i.width && !t.isRenderTargetTexture ? i.width * i.height * (i.depth || 1) * 4 * (t.generateMipmaps && t.minFilter > 1006 ? 4 / 3 : 1) / 1048576 : 0; };
        stats.tex = [...all].map(t => { const i = t.image || {}, m = mb(t); b += m; return [t.name || (own.has(t) ? 'v2' : 'page'), (i.width || 0) + 'x' + (i.height || 0), +m.toFixed(2)]; }).sort((a, c) => c[2] - a[2]);
        stats.texMB = Math.round(b);
        for (const t of own) { renderer.initTexture(t); const im = t.image; if (im && im.close && !X.keep) { const w = im.width, h = im.height; im.close(); t.source.data = { width: w, height: h, gone: true }; } }
        renderer.initTexture(vt); vt.image.data = null;   // (in this order: without its light the room is black)
      }
      async function warm() {
        const gl = renderer.getContext(), par = gl.getExtension('KHR_parallel_shader_compile'), real = gl.getProgramParameter, had = new Set(renderer.info.programs);
        const chk = renderer.debug.checkShaderErrors, t1 = performance.now(); renderer.debug.checkShaderErrors = false; gl.getProgramParameter = (p, k) => (k === gl.ACTIVE_UNIFORMS ? 0 : real.call(gl, p, k));
        try { renderer.compile(scene, camera); } finally { delete gl.getProgramParameter; renderer.debug.checkShaderErrors = chk; }
        const list = renderer.info.programs.filter(p => !had.has(p));
        if (par) while (performance.now() - t1 < 20000 && !list.every(p => gl.getProgramParameter(p.program, par.COMPLETION_STATUS_KHR))) await wait(8);
        let C, bad = 0;
        for (const p of list) {
          if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) { bad++; console.error('scene v2: shader failed: ' + p.name + ' ' + gl.getProgramInfoLog(p.program)); continue; }
          const u = p.getUniforms(); C = u.constructor; const f = new C(gl, p.program); u.seq = f.seq; u.map = f.map;
        }
        if (bad) throw new Error(bad + ' shaders failed on this GPU');
        scene.traverse(o => { for (const m of [].concat(o.material || [])) { const mp = renderer.properties.get(m); if (mp.currentProgram && C) mp.uniformsList = C.seqWithValue(mp.currentProgram.getUniforms().seq, mp.uniforms); } });
        release(); stats.readyMs = performance.now(); stats.programs = list.length; stats.compileMs = Math.round(performance.now() - t1);
      }

      stats.shared = shared; stats.images = pool.size; stats.loadMs = Math.round(performance.now() - t0);
      return {
        N, U, E, P, stats, MOOD, setMood, draw, warm, cur, root,
        dirty(lamp) { sunDirty = true; if (lamp) lampDirty = true; },
        /* once a frame: only clocks, the lamp's faint flicker and the screen's spill */
        frame(t, dt, s) {
          if (setMood(s)) sunDirty = true;
          const run = reduce ? 0 : t; U.time.value = run; skyT.value = run;
          seaT.value = reduce ? t * .6 : t; swell.value = 1 + .5 * Math.min(1, W.rain) + .7 * W.storm;   // with reduced motion only the water moves, slower
          U.wind.value = .8 + .9 * Math.min(1, W.rain) + 1.6 * W.storm;
          U.inWind.value += (s.breeze - U.inWind.value) * (1 - Math.exp(-dt * 1.4));
          spot.intensity = cur.lampBase * (reduce ? 1 : 1 + Math.sin(t * 23) * .008 + Math.sin(t * 7.1) * .006);
          tvLight.intensity *= cur.crt;
        },
/* a change of level: shadow maps are made again; only low builds new shaders (one shadow fewer) */
        quality(t) {
          if (t === tier) return; const shade = !t !== !tier; tier = t; level(); lampDirty = !!LV[t].lamp; sunDirty = true;
          if (shade) scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
        },
      };
    },
  };
})();
