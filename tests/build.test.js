// What gets published: only the final site, with a real title/description/share picture and the old site's addresses redirected.
// Run: node tests/build.test.js (builds into a temp folder, needs no server)
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'site-build-'));
const build = kind => { const out = path.join(T, kind); try { execFileSync('bash', [path.join(ROOT, 'tools/build-site.sh'), kind, out], { stdio: 'pipe' }); } catch (e) {} return out; };
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };
const has = (...p) => fs.existsSync(path.join(...p));
const pre = build('preview'), live = build('live');

ok(has(pre, 'a/index.html') && has(pre, 'ph') && read(path.join(pre, 'index.html')).includes('url=a/'), 'preview: site stays at /a/, front page forwards there');
ok(has(live, 'index.html') && has(live, 'data/home.json') && has(live, 'ph') && !has(live, 'a'), 'live: site is at the root of the domain');
for (const [n, o] of [['preview', pre], ['live', live]])
  ok(has(o, 'ph') && ['b', 'abc', 'epiloges', 'a-kinito', 'b-kinito', 'tests', 'tools', '.github', '.git', '.pages.yml'].every(d => !has(o, d)), n + ': no old drafts, tests or tools');

for (const [n, o] of [['preview', pre], ['live', live]]) ok(has(o, 'img/b3d4edf787024794af754c45ec0e82fa.jpg'), n + ': the picture used from img/ is included');

const P = read(path.join(pre, 'a/index.html')), L = read(path.join(live, 'index.html'));
ok(/noindex/.test(P), 'preview stays hidden from Google');
ok(!!L && !/noindex/.test(L), 'live can be listed by Google');
const title = (L.match(/<title>([^<]*)/) || [])[1] || '';
ok(/Εργαστήρι Τέχνης/.test(title) && /Αδαμοπούλου/.test(title) && !/· A/.test(title) && title.length <= 65, 'title: "' + title + '"');
const meta = k => (L.match(new RegExp('<meta (?:name|property)="' + k + '" content="([^"]*)"')) || [])[1] || '';
ok(meta('description').length >= 70 && meta('description').length <= 160, 'description, ' + meta('description').length + ' characters');
ok(meta('og:title') && meta('og:description') && meta('og:image') === 'https://adamopoulou-sxedio.gr/share.jpg', 'share title, text and picture');
ok(has(live, 'share.jpg') && fs.statSync(path.join(live, 'share.jpg')).size < 400000, 'share picture exists, under 400 KB');
ok(L.includes('<link rel="canonical" href="https://adamopoulou-sxedio.gr/">'), 'canonical address');
const R = read(path.join(live, '_redirects'));
ok(['index', 'contact', 'news', 'pg_view', 'view_cat', 'full_product'].every(n => new RegExp('^/' + n + '\\.php\\s+/\\S*\\s+301$', 'm').test(R)), 'old addresses redirect to the new site');
fs.rmSync(T, { recursive: true, force: true });
console.log('FAILS:', fails); process.exit(fails ? 1 : 0);
