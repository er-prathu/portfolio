'use strict';
/* Guards for things a browser would only reveal at runtime: scripts that fail to parse, and the lab's SQL console. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'room.html'), 'utf8');
const lab = fs.readFileSync(path.join(ROOT, 'lab.js'), 'utf8');

test('every inline script in the page parses', () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(scripts.length >= 3);
  // the main script is an async IIFE; wrapping it in an async function lets the parser accept its awaits
  scripts.forEach((src, i) => assert.doesNotThrow(() => new Function(`return (async () => {\n${src}\n})`), `inline script ${i + 1}`));
  for (const f of ['lab.js', 'pano.js']) assert.doesNotThrow(() => new Function(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
});

// pull runSql out of lab.js and run it against sample rows
const src = lab.slice(lab.indexOf('  function runSql('), lab.indexOf('  function sqlConsole('));
const runSql = new Function(src + '\nreturn runSql;')();
const leads = [
  { id: 1, name: 'A', email: 'a@example.test', status: 'new', subject: 'Deposit not returned', message: 'landlord kept my deposit' },
  { id: 2, name: 'B', email: 'b@example.test', status: 'contacted', subject: 'Contract', message: 'builder stopped' },
  { id: 3, name: 'C', email: 'c@example.test', status: 'new', subject: 'Refund for a flight', message: 'airline' },
  { id: 4, name: 'D', email: 'd@example.test', status: 'closed', subject: 'Parking fine', message: 'dispute' },
];
const q = sql => runSql(sql, { leads });

test('SQL console: filters, sorting, limits', () => {
  assert.deepEqual(q("SELECT id FROM leads WHERE status = 'new' ORDER BY id DESC").rows, [[3], [1]]);
  assert.deepEqual(q('SELECT id, name FROM leads LIMIT 2').rows, [[1, 'A'], [2, 'B']]);
  assert.deepEqual(q("SELECT id FROM leads WHERE subject LIKE '%refund%' OR message LIKE '%deposit%'").rows, [[1], [3]]);
  assert.deepEqual(q('SELECT id FROM leads WHERE id IN (1, 4) AND NOT status = \'closed\'').rows, [[1]]);
  assert.deepEqual(q('SELECT id FROM leads WHERE id >= 3').rows, [[3], [4]]);
});

test('SQL console: grouping, counting, distinct', () => {
  assert.deepEqual(q('SELECT status, COUNT(*) AS n FROM leads GROUP BY status ORDER BY n DESC LIMIT 1').rows, [['new', 2]]);
  assert.deepEqual(q('SELECT COUNT(*) FROM leads').rows, [[4]]);
  assert.deepEqual(q('SELECT DISTINCT status FROM leads ORDER BY status').rows, [['closed'], ['contacted'], ['new']]);
  assert.deepEqual(q('SELECT * FROM leads LIMIT 1').header, ['id', 'name', 'email', 'status', 'subject', 'message']);
});

test('SQL console: read-only and helpful errors', () => {
  for (const bad of ['DELETE FROM leads', 'UPDATE leads SET status = 1', 'DROP TABLE leads', "INSERT INTO leads VALUES (1)"])
    assert.throws(() => q(bad), /Read-only/);
  assert.throws(() => q('SELECT nope FROM leads'), /Unknown column/);
  assert.throws(() => q('SELECT id FROM users'), /Unknown table/);
  assert.throws(() => q('SELECT id, status FROM leads GROUP BY status'), /grouped column/);
  assert.throws(() => q("SELECT id FROM leads WHERE"), /ended too early|Expected/);
  assert.throws(() => q("SELECT id FROM leads WHERE name = 'A"), /closing quote/);
  assert.throws(() => q('SELECT id FROM leads LIMIT -1'), /Negative numbers/);
  assert.throws(() => q(''), /SELECT/);
});

test('the lab labels every simulation and never claims production access', () => {
  assert.match(lab, /isolated Web Worker/);
  assert.match(lab, /no database server is connected/);
  assert.match(lab, /runs in the visitor's browser on sample data/i);
});

test('the 3D start: shaders are prepared before the first frame, and a slow GPU is not taken for a hang', () => {
  const warm = html.slice(html.indexOf('function warmShaders()'), html.indexOf('function warmShaders()') + 1400);
  assert.match(warm, /renderer\.compile\(scene, camera\)/, 'every shader compiles up front');
  assert.match(warm, /restartGuard\(\d+\)/, 'the start guard restarts once the slow part is over');
  assert.match(warm, /setTimeout\(go, \d+\)/, 'a background tab still gets past it');
  assert.match(html, /Preparing the 3D desk/);
  assert.match(html, /const startGuard = \(\) => \{ if \(cityActive \|\| document\.hidden\)/, 'no time-out while the opening plays or the tab is hidden');
  // the room's loop starts only after the shaders are ready
  const start = html.slice(html.indexOf('Promise.race([Promise.all([fontsReady, cityReady])'));
  assert.ok(start.indexOf('warmShaders().then') < start.indexOf('requestAnimationFrame(loop);\n      startLive()'.replace('\n', html.includes('\r\n') ? '\r\n' : '\n')));
});

test('film grain: drawn on the GPU over each frame, calm on phones, still with reduced motion, off in lite', () => {
  const g = html.slice(html.indexOf('const grain = (() => {'), html.indexOf('function render() {'));
  assert.ok(g.length > 200, 'the grain pass exists');
  assert.match(g, /blendSrc: T\.DstColorFactor, blendDst: T\.SrcColorFactor/, 'it multiplies the picture, so blacks stay black');
  assert.match(g, /const fps = reduce \? 0 : coarse \? 3 : 24;/);
  assert.match(g, /if \(lite \|\| off\)/);
  assert.match(html, /grain\.draw\(t, d\);/, 'drawn after the scene');
  assert.match(html, /renderer\.compile\(scene, camera\); grain\.compile\(\);/, 'its shader is prepared with the rest');
  assert.match(html, /html\.gl-grain \.grain \{ display: none; \}/, 'the CSS grain bows out once the GPU grain runs');
});

test('normal maps generated from the painted textures: every device but lite gets relief, and the scans swap in without a new shader', () => {
  assert.match(html, /function normalFrom\(src, \{/, 'the generator exists');
  for (const m of ['wallMat', 'floorMat', 'woodMat', 'bookMat']) assert.match(html, new RegExp(m + '\\.normalMap = normalFrom\\('), m + ' gets a generated normal map');
  // the scanned wall and desk bring a roughness map: the painted ones have one too, so the swap keeps the same shader
  assert.match(html, /wallMat\.roughnessMap = roughFrom\(/);
  assert.match(html, /woodMat\.roughnessMap = roughFrom\(/);
  assert.match(html, /\[wallMat, floorMat, woodMat, bookMat\]\.forEach\(m => \{ m\.normalMap = null; \}\)/, 'lite drops them');
});

test('the TV lights the room with what is on screen', () => {
  const f = html.slice(html.indexOf('function sampleScreen()'), html.indexOf('function sampleScreen()') + 1200);
  assert.match(f, /drawImage\(introTex\.c, 0, 0, 8, 6\)/, 'the picture is averaged on a tiny canvas');
  assert.match(f, /catch \(e\) \{ tvAvg\.ok = false; \}/, 'an unreadable video keeps the old light');
  assert.match(html, /if \(pictured && t - tvAvg\.t > \.1\) \{ tvAvg\.t = t; sampleScreen\(\); \}/, '10 times a second, only while a picture shows');
  assert.match(html, /tvLit\.rgb\.lerp\(target, k\)/, 'eased, so cuts never strobe');
});

test('PBR, soft shadows and glass: richer on desktops, no extra shader per material', () => {
  assert.match(html, /const rich = !lite && !touchDev/);
  assert.match(html, /renderer\.shadowMap\.type = T\.PCFShadowMap;/, 'PCF, so each light’s radius is used');
  assert.match(html, /spot\.shadow\.radius = lite \? 1 : isPhone\(\) \? 2 : 3\.2;/);
  assert.match(html, /sun\.shadow\.radius = /);
  assert.match(html, /sheen: \.75, sheenRoughness: \.55/, 'upholstery sheen');
  assert.match(html, /rich \? \{ sheen: \.8, sheenRoughness: \.7/, 'linen sheen');
  // the glass copies the frame instead of three.js transmission (which needs a second shader for every material)
  assert.doesNotMatch(html, /transmission: 1/);
  assert.match(html, /renderer\.copyFramebufferToTexture\(new T\.Vector2\(0, 0\), sceneCopy\)/);
  assert.match(html, /if \(!fr\.intersectsSphere\(ball\)\) return;/, 'no copy while the tumbler is off screen');
  assert.match(html, /if \(tumbler\) tumbler\.draw\(camera/);
});

test('lens finish: depth of field with GPU autofocus and bloom, desktops only, without a second shader per material', () => {
  const p = html.slice(html.indexOf('const post = (() => {'), html.indexOf('function render() {'));
  assert.match(p, /if \(!rich \|\| \/\[\?&\]dof=0/, 'desktops only, and ?dof=0 turns it off');
  assert.match(p, /scene\.overrideMaterial = depthMat;/, 'one depth shader for the depth image');
  assert.match(p, /float w = clamp\(coc\(viewDist\(vUv \+ o\)\) - rr \+ 1\., 0\., 1\.\);/, 'sharp things never bleed into a soft background');
  assert.match(p, /fi = 1 - fi; run\(af, focusRT\[fi\]\);/, 'autofocus eased on the GPU');
  assert.match(html, /if \(post\) post\.draw\(t, d\);/);
});

test('particles: dust and steam run on the GPU, and the dust is lit only where light passes', () => {
  assert.doesNotMatch(html, /function driftDust/, 'no per-frame CPU loop over the motes');
  assert.match(html, /float lamp = smoothstep\(uSpotCos\.x, uSpotCos\.y/, 'inside the lamp cone');
  assert.match(html, /vec3 w = p - uSunDir \* \(\(p\.z - uWinZ\) \/ sz\);/, 'traced back to the window opening');
  assert.match(html, /const STEAM_N = lite \? 24 : 64/);
  assert.doesNotMatch(html, /const steam = \[\];/, 'the old steam sprites are gone');
});

test('roughness maps, ambient occlusion, subsurface scattering and AgX tone mapping', () => {
  assert.match(html, /ceramic\.roughnessMap = ceramic\.clearcoatRoughnessMap = roughPaint\(/, 'glaze roughness');
  assert.match(html, /ltAl\.roughnessMap = roughPaint\(/, 'brushed aluminium');
  assert.match(html, /wallMat\.roughnessMap = roughFrom\(plaster\.c, \{ size: 128, base: \.92, spread: \.35/, 'burnished plaster');
  // SSAO lives in the desktop lens pass and spares lamps and screens
  assert.match(html, /const aoPass = pass\(/);
  assert.match(html, /col \*= mix\(ao, 1\., smoothstep\(\.65, 1\., lum\)\);/);
  // SSS: declared once, since three.js unrolls the light loops into one block
  assert.match(html, /sss = vec3\(0\.\), L, lv; float ld, sa, sh;/);
  assert.match(html, /translucent\(sh, \.6, /, 'curtains');
  assert.match(html, /translucent\(sh, \.8, /, 'leaves');
  // AgX, with ACES one switch away
  assert.match(html, /renderer\.toneMapping = T\.CustomToneMapping;/);
  assert.match(html, /\[\?&\]tone=aces\\b/);
  assert.match(html, /T\.ShaderChunk\.tonemapping_pars_fragment\.replace\(\s*'vec3 CustomToneMapping\( vec3 color \) \{ return color; \}'/);
});

test('lighting stays stable: no hint pulse on the window, gated translucency, steady shafts and dust', () => {
  const room = fs.readFileSync(path.join(__dirname, '..', 'room.html'), 'utf8');
  // the intro's "click me" pulse skips the window and curtains (their groups sit at the room's origin: scaling moved them)
  assert.strictEqual((room.match(/hot\.filter\(g => !g\.userData\.hot\.still\)\.map\(g => g\.scale\)/g) || []).length, 2);
  assert.doesNotMatch(room, /G\.to\(hot\.map\(g => g\.scale\)/);
  // translucency only where each light's shadow lets it through
  assert.match(room, /directionalShadowMap\[ i \][\s\S]{0,200}vDirectionalShadowCoord\[ i \]/);
  assert.match(room, /spotShadowMap\[ i \][\s\S]{0,200}vSpotLightCoord\[ i \]/);
  // the sunbeam: one layer, faded near the camera
  assert.match(room, /beamMat\(0xffb070, T\.BackSide\)/);
  assert.match(room, /smoothstep\(\.3, 1\.1, vBeamZ\)/);
  // no sub-pixel motes, no screen-stuck sin() hash in the occlusion pass
  assert.match(room, /clamp\(raw, 1\.5, 4\.\)/);
  assert.doesNotMatch(room, /ang = fract\(sin\(/);
  // the lamp's shadow map is not redrawn with every palm refresh
  assert.match(room, /spot\.shadow\.autoUpdate = false/);
});

test('phones: sharp rendering, desk-first framing, no sideways hero row', () => {
  const room = fs.readFileSync(path.join(__dirname, '..', 'room.html'), 'utf8');
  assert.match(room, /antialias: !touchDev \|\| !lite/);                       // MSAA on phones too, except the lite scene
  assert.match(room, /let dpr = Math\.min\(maxDpr, lite \? 1 : 1\.75\)/);       // capable phones start sharp
  assert.match(room, /avg < 18 && touchDev && !lite && dpr < dprCeil/);         // and can climb back after a slow start
  assert.match(room, /settle = touchDev \? 1 : 0/);
  assert.match(room, /p: \{ pos: \[0, 1\.62, 1\.9\], look: \[0, \.72, -\.6\] \}/);
  assert.match(room, /viewport-fit=cover/);
  assert.match(room, /\.hero-cta \{ display: grid; grid-template-columns: 1fr 1fr;/);
  assert.match(room, /\.hero-cta \.js-linkedin, \.hero-cta \.js-github \{ display: none; \}/);
  assert.doesNotMatch(room, /\.hero-cta \{ flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -16px/);   // the portrait phone row (short desktop windows keep theirs)
  assert.match(room, /max-height: 62dvh/);
});

test('photoreal pass: worn satin desk, real mug and books, branched tree, contact light, scans on phones', () => {
  const room = fs.readFileSync(path.join(__dirname, '..', 'room.html'), 'utf8');
  assert.match(room, /const woodMat = new T\.MeshPhysicalMaterial\(\{[^}]*clearcoat: \.12,/);
  assert.match(room, /woodMat\.clearcoatRoughnessMap = canvasTex\(/);            // scratches, worn patches, cup rings
  assert.match(room, /new T\.LatheGeometry\(mugProfile, 44\)/);                   // a hollow mug
  assert.match(room, /function curtainFolds\(seed\)/);
  assert.match(room, /new T\.OctahedronGeometry\(1, 1\), needles, tufts\.length\)/); // needle tufts on real branches
  assert.doesNotMatch(room, /new T\.ConeGeometry\(r, h, 18, 3, true\)/);         // no stacked-cone tree
  assert.match(room, /const sunBounce = new T\.PointLight/);
  assert.match(room, /core\.scale\.set\(\.58, \.58, 1\)/);                       // contact shadows have a tight core
  assert.match(room, /float occS = 0\.;/);                                         // fine-scale occlusion
  assert.match(room, /const texTier = lite \|\| !hqParam \? 0 : !touchDev \? 'full' : Math\.min\(screen\.width, screen\.height\) >= 600 \? 1024 : 512;/);
  for (const id of ['painted_plaster_wall', 'walnut_veneer', 'wood_floor']) for (const f of ['diff', 'nor', 'rough'])
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'textures', id, '512', f + '.jpg')), `${id}/512/${f}.jpg`);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'textures', 'walnut_veneer', '1024', 'diff.jpg')));
});

test('the coastal room is the default, the classic one stays reachable, and test handles exist on localhost only', () => {
  const room = fs.readFileSync(path.join(__dirname, '..', 'room.html'), 'utf8');
  const pick = new Function('sceneQ', 'return ' + room.match(/let V2 = (.+?), v2 = null;/)[1]);
  const v2 = q => pick(new URLSearchParams(q));
  assert.deepEqual(['', 'scene=v2', 'scene=classic', 'v2failed=1', 'scene=v2&v2failed=1'].map(v2), [true, true, false, false, false]);
  for (const h of room.match(/^.*window\.__desk(Life|Window)? = .*$/gm)) assert.match(h, /^\s*if \(DEV\)/);
  for (const q of ['quality', 'mood', 'keepimages', 'perf']) assert.match(room, new RegExp(`DEV && (V2 && )?sceneQ\\.(get|has)\\('${q}'\\)`));
});
