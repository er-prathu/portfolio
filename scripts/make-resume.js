'use strict';
/*
 * The web copy of the CV: same content as the one-page CV, without the phone number, and with the model behind the
 * confidential WebMD lead engine left unnamed. Run: node scripts/make-resume.js
 * Prints HTML to PDF with an installed Chrome or Edge (set CHROME to its path if it isn't found). No packages needed.
 */
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'resume', 'Prathamesh-Patil-Resume.pdf'));
const browser = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
if (!browser) throw new Error('No Chrome or Edge found. Set CHROME to the browser’s path.');

const role = (title, items) => `<h3>${title}</h3><ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Prathamesh Patil CV</title><style>
@page { size: A4; margin: 13mm 16mm; }
* { margin: 0; box-sizing: border-box; }
body { font: 10.3pt/1.32 Arial, "Liberation Sans", sans-serif; color: #111; }
header { text-align: center; }
h1 { font-size: 19pt; line-height: 1.2; }
.t { font-weight: bold; font-size: 11pt; margin: 2pt 0; }
.c { font-size: 9.2pt; }
a { color: inherit; text-decoration: none; }
h2 { font-size: 11.5pt; color: #1f3a5f; border-bottom: 1pt solid #1f3a5f; margin: 9pt 0 4pt; padding-bottom: 1pt; }
h3 { font-size: 10.3pt; margin: 5pt 0 1pt; break-after: avoid; }
ul { padding-left: 15pt; }
</style><header><h1>PRATHAMESH PATIL</h1>
<p class="t">Senior Software Engineer | 8+ Years | PHP/Laravel, Node.js, AI Integration</p>
<p class="c">Navi Mumbai | Open to relocate | Immediate joiner | <a href="mailto:prathpatil3@gmail.com">prathpatil3@gmail.com</a><br><a href="https://www.linkedin.com/in/prathu123">linkedin.com/in/prathu123</a> | <a href="https://github.com/er-prathu">github.com/er-prathu</a></p></header>
<h2>SUMMARY</h2>
<p>Senior Software Engineer with 8+ years designing, building and owning production web platforms end to end. Sole engineer on business-critical systems including the Nolo CMS at WebMD and enterprise CMS platforms for TajSATS, Fino Payments Bank and Paradeep Phosphates. Deep PHP/Laravel and Node.js back-end expertise, Elasticsearch search, payment integrations, and production LLM features. Has managed a development team and interviewed engineering candidates.</p>
<h2>SKILLS</h2>
<p><b>Back end:</b> PHP, Laravel, CodeIgniter, Node.js, REST API design, microservices, payment gateway integration</p>
<p><b>Data and AI:</b> MySQL, Elasticsearch, Redis, MongoDB | Claude API, LLM integration, MCP, Claude Code</p>
<p><b>Front end and tools:</b> JavaScript, TypeScript, jQuery, Vue.js, HTML5, CSS3 | Git, Docker, Linux</p>
<p><b>Leadership:</b> Team management, hiring interviews, stakeholder communication, requirement analysis</p>
<h2>EXPERIENCE</h2>
${role('Senior Software Engineer, WebMD (Nolo legal platform) | Aug 2024 – Dec 2026', [
  'Owned the Nolo CMS end to end as sole full-stack engineer (Laravel, MySQL, Elasticsearch, REST APIs)',
  'Architected a production LLM-powered lead qualification engine that scores leads in real time and routes them into the Nolo LMS',
  'Engineered a Figma-to-HTML skill on the Figma MCP server, adopted across the IB engineering organisation',
  'Interviewed engineering candidates for team hiring'])}
${role('Software Developer, MediSage | Oct 2023 – Aug 2024', [
  'Designed back-end services and REST APIs in Node.js, Laravel and MySQL for a healthcare e-learning platform',
  'Architected the payment microservice and Elasticsearch index mappings, pipelines and search queries'])}
${role('Software Engineer, The Information Company | Sep 2021 – Oct 2023', [
  'Owned delivery as sole developer of enterprise CMS platforms for TajSATS, Fino Payments Bank (payment APIs) and Paradeep Phosphates',
  'Drove projects from client requirements through role-based access design, testing, deployment and post-launch support',
  'Delivered the Tata Chemicals CMS, NIIT University WordPress site and Happinetz eCommerce website'])}
${role('Senior Software Engineer, Neolite Infotech India Pvt Ltd | Jan 2020 – Sep 2021', [
  'Managed the development team and directed delivery of client websites and REST APIs in PHP and Laravel'])}
${role('Earlier Experience | Aug 2017 – Aug 2019', [
  'Full Stack Developer, Centillion Solutions: built the UrbanGabru eCommerce platform with payment integrations',
  'Web Developer, Techfryday: developed client websites in PHP and MySQL'])}
<h2>EDUCATION</h2>
<p>B.E., Computer Science and Engineering, Pillai HOC College of Engineering and Technology (University of Mumbai), 2017</p></html>`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-'));
try {
  fs.writeFileSync(path.join(tmp, 'cv.html'), html);
  execFileSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${OUT}`, pathToFileURL(path.join(tmp, 'cv.html')).href], { stdio: 'ignore' });
  console.log(`${OUT}: ${fs.statSync(OUT).size} bytes`);
} finally { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {} }
