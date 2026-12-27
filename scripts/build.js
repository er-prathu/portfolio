'use strict';
/*
 * npm run build → public/ : only the files visitors need, ready to deploy to Cloudflare Pages (or any static host).
 * Server code, tests, .env and tooling are never copied, so they can't be published by accident.
 * home.html is the home page (public/index.html); the 3D desk is room.html, which Cloudflare serves at /room.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'public');

const copy = (from, to = from) => {
  const dest = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), dest);
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);

copy('home.html', 'index.html');
['home.css', 'home.js', 'portrait.webp'].forEach(f => copy(f));
copy('room.html');
copy('tv.config.js');
copy('weather.config.js');
copy('festival.config.js');
copy('festival.dates.js');
copy('site.config.js');
copy('lab.js');
copy('pano.js');
// icons, social preview and crawler files
['favicon.svg', 'apple-touch-icon.png', 'og-image.jpg', 'og-room.jpg', 'robots.txt', 'sitemap.xml'].forEach(f => copy(f));

// the résumé: only a real PDF that site.config.js points at (resume/…). A path to a missing file stops the build,
// so the site never ships a "Download résumé" button that 404s.
const siteCfg = fs.readFileSync(path.join(ROOT, 'site.config.js'), 'utf8');
const resumePdf = (siteCfg.match(/^\s*resumePdf:\s*'([^']*)'/m) || [])[1] || '';   // the setting itself, not the example in the comment
if (resumePdf) {
  if (!/^resume\/[^/]+\.pdf$/i.test(resumePdf)) throw new Error(`site.config.js resumePdf must look like 'resume/Your-Name.pdf' (got '${resumePdf}')`);
  if (!fs.existsSync(path.join(ROOT, resumePdf))) throw new Error(`site.config.js points at ${resumePdf}, but that file doesn't exist. Add the PDF or clear resumePdf.`);
  copy(resumePdf);
  console.log(`résumé: ${resumePdf}`);
} else console.log('résumé: none configured (the site offers it on request)');

// models: the glTF JSON (buffer embedded) and its textures; the .gltf/.bin originals aren't loaded by the page
for (const id of fs.readdirSync(path.join(ROOT, 'models'))) {
  const dir = path.join('models', id);
  if (!fs.statSync(path.join(ROOT, dir)).isDirectory()) continue;
  copy(path.join(dir, `${id}_1k.json`));
  const tex = path.join(dir, 'textures');
  if (fs.existsSync(path.join(ROOT, tex))) for (const f of fs.readdirSync(path.join(ROOT, tex))) copy(path.join(tex, f));
}

// the coastal room (room.html's default): its module, models, runtime sky and sea, and baked light
const v2Hash = require('crypto').createHash('sha256');
(function v2(dir) {
  if (!fs.existsSync(path.join(ROOT, dir))) return;
  for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    const p = path.join(dir, f);
    if (fs.statSync(path.join(ROOT, p)).isDirectory()) v2(p);
    else if (/\.(js|glb|glsl|json|jpg|png|bin)$/i.test(f)) { copy(p); v2Hash.update(p.split(path.sep).join('/')).update(fs.readFileSync(path.join(ROOT, p))); }
  }
})('scene-v2');
// its files are cached for a week, so each release asks for them under its own version
{
  const page = path.join(OUT, 'room.html'), html = fs.readFileSync(page, 'utf8'), src = "'scene-v2/scene-v2.js'; el.onload";
  if (!html.includes(src)) throw new Error('room.html: the scene-v2.js address to stamp was not found');
  fs.writeFileSync(page, html.replace(src, src.replace(".js'", `.js?v=${v2Hash.digest('hex').slice(0, 10)}'`)));
}

// scanned surface textures (Poly Haven, CC0) for the high-quality tier: textures/<asset>/{diff,nor,rough}.jpg
if (fs.existsSync(path.join(ROOT, 'textures'))) {
  for (const id of fs.readdirSync(path.join(ROOT, 'textures'))) {
    const dir = path.join('textures', id);
    if (!fs.statSync(path.join(ROOT, dir)).isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(ROOT, dir))) if (/\.jpg$/i.test(f)) copy(path.join(dir, f));
    for (const size of ['512', '1024']) {   // the smaller copies phones and tablets load: textures/<asset>/<size>/*.jpg
      const sub = path.join(dir, size);
      if (fs.existsSync(path.join(ROOT, sub))) for (const f of fs.readdirSync(path.join(ROOT, sub))) if (/\.jpg$/i.test(f)) copy(path.join(sub, f));
    }
  }
}

// Cloudflare Pages response headers
fs.writeFileSync(path.join(OUT, '_headers'), [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  X-Frame-Options: SAMEORIGIN',
  '  Strict-Transport-Security: max-age=31536000',
  '/models/*',
  '  Cache-Control: public, max-age=604800',
  '/textures/*',
  '  Cache-Control: public, max-age=604800',
  '/scene-v2/*',
  '  Cache-Control: public, max-age=604800',
  '',
].join('\n'));

let files = 0, bytes = 0;
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.statSync(p); if (s.isDirectory()) walk(p); else { files++; bytes += s.size; } } })(OUT);
console.log(`public/ ready: ${files} files, ${(bytes / 1048576).toFixed(1)} MB`);
