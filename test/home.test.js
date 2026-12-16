'use strict';
/* The home page (home.html): tags, facts from the CV, no invented proof, and links that resolve. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const html = read('home.html'), js = read('home.js');
const body = html.slice(html.indexOf('<body>'));
const text = body.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);

test('search and sharing tags', () => {
  const title = html.match(/<title>([^<]*)</)[1], desc = html.match(/name="description" content="([^"]*)"/)[1];
  assert.ok(title.length <= 70 && /Senior Software Engineer/.test(title));
  assert.ok(desc.length >= 100 && desc.length <= 175, `description is ${desc.length} characters`);
  assert.match(html, /rel="canonical" href="https:\/\/portfolio\.prathpatil3\.workers\.dev\/"/);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@graph'].find(n => n['@type'] === 'Person').jobTitle, 'Senior Software Engineer');
  assert.equal((body.match(/<h1[ >]/g) || []).length, 1);
});

test('the six roles and dates', () => {
  const roles = [...html.matchAll(/<p class="when">([^<]+)<\/p><div><h3>([^<]+)<\/h3><p class="co">([^<]+)</g)].map(m => m.slice(1));
  assert.deepEqual(roles, [
    ['Aug 2024 – Dec 2026', 'Senior Software Engineer', 'WebMD, Nolo legal platform'],
    ['Oct 2023 – Aug 2024', 'Software Developer', 'MediSage'],
    ['Sep 2021 – Oct 2023', 'Software Engineer', 'The Information Company'],
    ['Jan 2020 – Sep 2021', 'Senior Software Engineer', 'Neolite Infotech'],
    ['Jun 2018 – Aug 2019', 'Full Stack Developer', 'Centillion Solutions'],
    ['Aug 2017 – May 2018', 'Web Developer', 'Techfryday'],
  ]);
});

test('the numbers match what the page lists', () => {
  const stat = label => +text.match(new RegExp('(\\d+)\\+? ' + label))[1];
  assert.equal(stat('Companies'), (html.match(/<p class="when">/g) || []).length);
  assert.equal(stat('Client platforms and sites'), (html.match(/<ul class="clients">([\s\S]*?)<\/ul>/)[1].match(/<li>/g) || []).length);
});

test('no invented proof, no phone number, and the confidential model is not named', () => {
  assert.ok(!/testimonial|happy clients|projects completed|\d\s?%/i.test(text));
  assert.ok(!/\+91|97695/.test(html));
  const ai = html.slice(html.indexOf('id="case-ai"'), html.indexOf('id="case-figma"'));
  assert.ok(!/Claude/.test(ai));
});

test('links, case studies and files resolve', () => {
  assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
  for (const m of body.matchAll(/<a[^>]*href="#([^"]*)"/g)) assert.ok(ids.includes(m[1]), '#' + m[1]);
  for (const m of body.matchAll(/data-case="([^"]+)"/g)) assert.match(html, new RegExp('<dialog class="case" id="' + m[1] + '"'));
  for (const m of body.matchAll(/href="#(i-[^"]+)"/g)) assert.ok(ids.includes(m[1]), m[1]);
  for (const f of ['home.css', 'home.js', 'portrait.webp', 'og-image.jpg', 'og-room.jpg']) assert.ok(html.includes(f) && fs.existsSync(path.join(ROOT, f)), f);
  const cv = read('site.config.js').match(/^\s*resumePdf:\s*'([^']*)'/m)[1];
  assert.ok(html.includes(`href="${cv}"`), 'the CV button uses the configured résumé');
});

test('the contact form sends the fields the endpoint expects', () => {
  for (const f of ['name', 'email', 'subject', 'message', 'website']) assert.match(html, new RegExp(`name="${f}"`));
  assert.match(js, /fetch\('\/api\/contact'/);
  assert.doesNotThrow(() => new Function(js));
});
