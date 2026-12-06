// Checks for the editable content (Pages CMS): announcement strip + photo lists.
// Run: python3 -m http.server 8765 --bind 127.0.0.1 (repo root) & node tests/editor.test.js
const pw = require(process.env.PWCORE || 'playwright-core');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const BASE = (process.env.BASE || 'http://127.0.0.1:8765') + '/a/';
const ROOT = path.resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return null; } };
const thumbOf = p => p.replace(/\/([^/]+)$/, '/t/$1');
const im = (args) => { try { return execFileSync('magick', ['identify', ...args], { encoding: 'utf8' }); } catch (e) { return execFileSync('identify', args, { encoding: 'utf8' }); } };

(async () => {
  const banner = read('a/data/banner.json'), home = read('a/data/home.json');
  const IDS = ['ergastiri', 'sxedio', 'paidiko', 'enilikes', 'kalon', 'fakelos', 'nadia'];
  const S = Object.fromEntries(IDS.map(id => [id, read('a/data/sections/' + id + '.json')]));
  // the same shape the page builds from the files
  const photos = home && IDS.every(id => S[id]) ? { hero: home.hero, tile: Object.fromEntries(IDS.filter(id => S[id].tile).map(id => [id, S[id].tile])),
    homeRotation: Object.fromEntries(IDS.filter(id => (S[id].slideshow || []).length).map(id => [id, S[id].slideshow])),
    pages: Object.fromEntries(IDS.map(id => [id, { works: S[id].works || [], class: S[id].class || [] }])) } : null;
  ok(!!banner && typeof banner.text === 'string' && typeof banner.show === 'boolean', 'a/data/banner.json exists {show, text, link}');
  ok(!!photos && Array.isArray(photos.hero), 'home.json + 7 section files hold all photo lists');
  ok(!fs.existsSync(path.join(ROOT, 'a/photos.js')), 'old a/photos.js is gone (one source of truth)');
  ok(fs.existsSync(path.join(ROOT, '.pages.yml')), '.pages.yml (editor config) exists');
  if (!banner || !photos) { console.log('FAILS:', fails); process.exit(1); }

  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined });
  // 1. strip shows the text from the file, on home and on a department page
  let p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(BASE + '?t=' + Date.now(), { waitUntil: 'networkidle' });
  const strip = async () => p.evaluate(() => { const s = document.querySelector('.promo'); return s ? { text: s.innerText.trim(), href: (s.querySelector('a') || {}).getAttribute ? s.querySelector('a').getAttribute('href') : null } : null; });
  let s = await strip();
  ok(banner.show ? (s && s.text.replace(/\s+/g, ' ').includes(banner.text)) : !s, 'home: strip follows banner.json (' + (banner.show ? 'on' : 'off') + ')');
  await p.evaluate(() => document.querySelector('#paidiko .morebtn').click()); await p.waitForTimeout(300);
  s = await strip(); ok(banner.show ? (s && s.text.replace(/\s+/g, ' ').includes(banner.text)) : !s, 'department page: same strip');
  // 2. switching it off hides it; links work
  const variant = async (v) => { const q = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await q.route('**/data/banner.json*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(Object.assign({}, banner, v)) }));
    await q.goto(BASE + '?t=' + Date.now(), { waitUntil: 'networkidle' }); return q; };
  let q = await variant({ show: false }); ok(!(await q.$('.promo')), 'show:false → no strip'); await q.close();
  q = await variant({ show: true, text: 'Εγγραφές 2027 ανοιχτές', link: 'tel' }); ok(await q.evaluate(() => { const a = document.querySelector('.promo a'); return !!a && a.getAttribute('href') === 'tel:+306947265957' && a.innerText.includes('Εγγραφές 2027 ανοιχτές'); }), 'link:tel → whole strip calls 694 726 5957'); await q.close();
  q = await variant({ show: true, text: 'Δοκιμή', link: 'programma' }); await q.evaluate(() => document.querySelector('.promo a').click()); await q.waitForTimeout(900);
  ok(await q.evaluate(() => Math.abs(document.getElementById('programma').getBoundingClientRect().top) < 120), 'link:programma → jumps to the timetable'); await q.close();
  q = await variant({ show: true, text: 'Δοκιμή', link: 'none' }); ok(await q.evaluate(() => !!document.querySelector('.promo') && !document.querySelector('.promo a')), 'link:none → plain text'); await q.close();
  q = await variant({ show: true, text: '<img src=x onerror=alert(1)>' }); ok(await q.evaluate(() => !document.querySelector('.promo img')), 'strip text is shown as text, never as code'); await q.close();
  // 3. the page uses photos.json (paths like /ph/pa/x.jpg)
  await p.goto(BASE + '?t=' + Date.now(), { waitUntil: 'networkidle' });
  const hs = await p.evaluate(() => [...document.querySelectorAll('.slide[data-g="hero"] img')].map(i => i.getAttribute('src') || i.dataset.src));
  ok(hs.length === photos.hero.length && hs.every((x, i) => x.endsWith(photos.hero[i].replace(/^\//, ''))), 'top slideshow = home.json hero, in order');
  await b.close();
  // 4. every referenced photo is web-ready: exists, has a small copy, ≤1600px, no hidden data (EXIF/GPS)
  const all = new Set([...photos.hero, ...Object.values(photos.tile), ...Object.values(photos.homeRotation).flat(), ...Object.values(photos.pages).flatMap(o => [...(o.works || []), ...(o.class || [])])]);
  let missing = [], big = [], meta = [], nothumb = [];
  const files = [...all].map(x => path.join(ROOT, x.replace(/^\//, '')));
  files.forEach(f => { if (!fs.existsSync(f)) missing.push(f); else if (!fs.existsSync(thumbOf(f))) nothumb.push(f); });
  const present = files.filter(f => fs.existsSync(f));
  for (let i = 0; i < present.length; i += 200) {
    const out = im(['-format', '%w %h %[EXIF:*]\n', ...present.slice(i, i + 200)]).trim().split('\n');
    out.forEach((l, j) => { const [w, h, ...rest] = l.split(' '); if (Math.max(+w, +h) > 1600) big.push(present[i + j]); if (rest.join(' ').trim()) meta.push(present[i + j]); });
  }
  ok(missing.length === 0, all.size + ' photos referenced, all exist ' + JSON.stringify(missing.slice(0, 3)));
  ok(nothumb.length === 0, 'every photo has a small copy in t/ ' + JSON.stringify(nothumb.slice(0, 3)));
  ok(big.length === 0, 'every photo ≤1600px ' + JSON.stringify(big.slice(0, 3)));
  ok(meta.length === 0, 'no photo carries hidden data (EXIF/GPS) ' + JSON.stringify(meta.slice(0, 3)));
  console.log('FAILS:', fails); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
