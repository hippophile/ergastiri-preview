// Every text on the site comes from the editor's files (a/data/*.json): sections, intro, timetable, contact, links.
// Run: python3 -m http.server 8765 --bind 127.0.0.1 (repo root) & node tests/content.test.js
const pw = require(process.env.PWCORE || 'playwright-core');
const fs = require('fs'), path = require('path');
const BASE = (process.env.BASE || 'http://127.0.0.1:8765') + '/a/';
const ROOT = path.resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'a/data', f), 'utf8')); } catch (e) { return null; } };
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
const IDS = ['ergastiri', 'sxedio', 'paidiko', 'enilikes', 'kalon', 'fakelos', 'nadia'];

(async () => {
  const home = read('home.json'), schedule = read('schedule.json'), contact = read('contact.json'), links = read('links.json');
  const S = Object.fromEntries(IDS.map(id => [id, read('sections/' + id + '.json')]));
  // the editor drops empty fields when it saves (e.g. no extra paragraphs, no social links) → treat missing as empty
  IDS.forEach(id => { const s = S[id]; if (s) { s.more = s.more || []; s.subtitle = s.subtitle || ''; s.tileLine = s.tileLine || ''; s.when = s.when || ''; } });
  if (contact) { contact.social = contact.social || {}; contact.landline = contact.landline || ''; contact.email = contact.email || ''; contact.freeLesson = contact.freeLesson || ''; contact.controller = contact.controller || ''; }
  if (schedule) { schedule.days = schedule.days || []; schedule.note = schedule.note || ''; schedule.days.forEach(d => { d.slots = d.slots || []; }); }
  if (home) home.introText = home.introText || '';
  if (links) links.links = links.links || [];
  ok(!!home && !!schedule && !!contact && !!links && IDS.every(id => S[id]), 'all editor files exist (home, 7 sections, schedule, contact, links)');
  ok(!fs.existsSync(path.join(ROOT, 'a/data/photos.json')), 'old photos.json is gone (photos live in home + section files)');
  if (fails) { console.log('FAILS:', fails); process.exit(1); }

  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(BASE + '?t=' + Date.now(), { waitUntil: 'networkidle' });
  // intro
  const intro = await p.evaluate(() => [...document.querySelectorAll('.mmeta p')].map(x => x.innerText));
  ok(norm(intro[0]) === norm(home.introTitle) && norm(intro[1]) === norm(home.introText), 'homepage intro = home.json');
  ok(norm(await p.evaluate(() => document.querySelector('.mmeta p:nth-child(2)').innerHTML)).split('<br>').length === home.introText.split('\n').length, 'intro keeps its line breaks');
  // sections on the homepage + menu + tiles
  for (const id of IDS) {
    const s = S[id];
    const r = await p.evaluate(id => { const sec = document.getElementById(id); const tile = document.querySelector('.tile[data-sec="' + id + '"]'); const dd = document.querySelector('.ddlink[data-sec="' + id + '"], .navlink[data-sec="' + id + '"]');
      return { h2: sec && sec.querySelector('.bh2').innerText, sub: sec && (sec.querySelector('.tfacts') || {}).innerText || '', lead: sec && sec.querySelector('.lead').innerText,
        tname: tile && tile.querySelector('.tname').innerText, tline: tile && tile.querySelector('.tline').innerText, menu: dd && dd.innerText }; }, id);
    ok(norm(r.h2) === norm(s.title) && norm(r.sub) === norm(s.subtitle) && norm(r.lead) === norm(s.lead), id + ': title, subtitle, first paragraph = file');
    ok(norm(r.tname) === norm(s.short) && norm(r.tline) === norm(s.tileLine), id + ': tile name + line = file');
    if (r.menu) ok(norm(r.menu) === norm(s.short), id + ': menu name = file');
    await p.evaluate(id => document.querySelector('#' + id + ' .morebtn').click(), id); await p.waitForTimeout(250);
    const d = await p.evaluate(() => ({ h1: document.querySelector('.dh1').innerText, paras: [...document.querySelectorAll('.dtext p')].map(x => x.innerText), when: (document.querySelector('.abox span:last-child') || {}).innerText || '' }));
    ok(norm(d.h1) === norm(s.title) && d.paras.length === 1 + s.more.length && d.paras.slice(1).every((t, i) => norm(t) === norm(s.more[i])) && norm(d.when) === norm(s.when), id + ': own page = title + ' + (1 + s.more.length) + ' paragraphs + timetable box');
    await p.evaluate(() => document.querySelector('.back').click()); await p.waitForTimeout(250);
  }
  // timetable
  const prog = await p.evaluate(() => ({ days: [...document.querySelectorAll('.daycol')].map(c => ({ day: c.querySelector('.dlbl').innerText, slots: [...c.querySelectorAll('.slot')].map(s => [s.querySelector('b').innerText, s.querySelector('span').innerText]) })), note: document.querySelector('.progx').innerText }));
  ok(JSON.stringify(prog.days.map(d => [d.day, d.slots.map(s => s.map(norm))])) === JSON.stringify(schedule.days.map(d => [d.day, d.slots.map(s => [norm(s.time), norm(s.classes)])])), 'timetable = schedule.json');
  ok(norm(prog.note) === norm(schedule.note), 'timetable note = schedule.json');
  // contact
  const tel = n => 'tel:+30' + n.replace(/\D/g, '');
  const c = await p.evaluate(() => ({ hrefs: [...document.querySelectorAll('#epikoinonia a')].map(a => a.getAttribute('href')), cta: document.querySelector('.deskcta').innerText, ctaHref: document.querySelector('.deskcta').getAttribute('href'), addr: document.querySelector('.cfree').nextElementSibling.innerText, free: document.querySelector('.cfree').innerText, ctrl: document.querySelector('.foot .ctrl').innerText }));
  ok((!contact.landline || c.hrefs.includes(tel(contact.landline))) && c.hrefs.includes(tel(contact.mobile)) && (!contact.email || c.hrefs.includes('mailto:' + contact.email)), 'contact phones + email = contact.json');
  ok(c.ctaHref === tel(contact.mobile) && norm(c.cta).includes(norm(contact.mobile)), 'top-right button calls the mobile from contact.json');
  ok(c.hrefs.some(h => h && h.startsWith('viber://chat?number=%2B30' + contact.mobile.replace(/\D/g, ''))) && c.hrefs.includes('https://wa.me/30' + contact.mobile.replace(/\D/g, '')), 'Viber + WhatsApp use the mobile');
  ok(norm(c.addr) === norm(contact.address) && norm(c.free) === norm(contact.freeLesson) && norm(c.ctrl).includes(norm(contact.controller)), 'address, free-lesson line, data controller = contact.json');
  const soc = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('a.soc')].map(a => [a.getAttribute('aria-label').toLowerCase(), a.getAttribute('href')])));
  ok(['instagram', 'facebook', 'tiktok', 'linkedin'].every(k => contact.social[k] ? soc[k] === contact.social[k] : soc[k] === '#top'), 'social icons use contact.json (empty → unchanged placeholder)');
  // links
  const L = await p.evaluate(() => [...document.querySelectorAll('.links li')].map(li => ({ name: li.querySelector('a').innerText, url: li.querySelector('a').getAttribute('href'), text: li.innerText })));
  ok(L.length === links.links.length && L.every((l, i) => norm(l.name) === norm(links.links[i].name) && l.url === links.links[i].url), 'Σύνδεσμοι = links.json (' + L.length + ')');
  // wiring proof: change a file → the page changes
  const q = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await q.route('**/data/sections/kalon.json*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(Object.assign({}, S.kalon, { title: 'ΔΟΚΙΜΗ τίτλος', short: 'ΔΟΚΙΜΗ' })) }));
  await q.route('**/data/schedule.json*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ days: [{ day: 'ΔΕΥΤΕΡΑ', slots: [{ time: '10.00–11.00', classes: 'Δοκιμή' }] }], note: 'Σημείωση: δοκιμή' }) }));
  await q.goto(BASE + '?t=' + Date.now(), { waitUntil: 'networkidle' });
  ok(await q.evaluate(() => document.querySelector('#kalon .bh2').innerText === 'ΔΟΚΙΜΗ τίτλος' && document.querySelector('.tile[data-sec="kalon"] .tname').innerText === 'ΔΟΚΙΜΗ'), 'changing a section file changes the page');
  ok(await q.evaluate(() => document.querySelectorAll('.daycol').length === 1 && document.querySelector('.dlbl').innerText === 'ΔΕΥΤΕΡΑ'), 'changing the timetable file changes the timetable');
  await b.close();
  console.log('FAILS:', fails); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
