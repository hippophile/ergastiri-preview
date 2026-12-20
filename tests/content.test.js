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
  const home = read('home.json'), schedule = read('schedule.json'), contact = read('contact.json'), links = read('links.json'), legal = read('legal.json');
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
  ok(L.length === links.links.length, 'Σύνδεσμοι = links.json (' + L.length + ')');
  // two columns: side "left" (or missing) → left column, "right" → right column, each in file order
  const cols = await p.evaluate(() => ['l', 'r'].map(k => [...document.querySelectorAll('.links.' + k + ' li a')].map(a => a.getAttribute('href'))));
  const want = ['left', 'right'].map(sd => links.links.filter(l => (l.side || 'left') === sd).map(l => l.url));
  ok(JSON.stringify(cols) === JSON.stringify(want), 'links split into left/right columns by "side" (' + cols[0].length + ' + ' + cols[1].length + ')');
  ok(await p.evaluate(() => { const l = document.querySelector('.links.l'), r = document.querySelector('.links.r'); return !!l && !!r && r.getBoundingClientRect().left > l.getBoundingClientRect().right; }), 'desktop: right column sits to the right of the left column');
  // map link → her Google business listing (mapQuery), not the bare address (which lands on the ΕΛΤΑ post office)
  const mapHref = await p.evaluate(() => (document.querySelector('a[href*="google.com/maps"]') || {}).href || '');
  ok(!!contact.mapQuery && decodeURIComponent(mapHref).includes('query=' + contact.mapQuery), 'Google Maps link uses contact.mapQuery (' + contact.mapQuery + ')');
  // business name + ΑΦΜ in the footer
  const foot = await p.evaluate(() => document.querySelector('footer').innerText);
  ok(!!contact.business && !!contact.afm && norm(foot).includes(norm(contact.business)) && foot.includes(contact.afm), 'footer shows business name + ΑΦΜ from contact.json');
  // portrait next to the biography (any section with a "portrait" field)
  for (const id of IDS.filter(id => S[id].portrait)) {
    await p.evaluate(id => document.querySelector('#' + id + ' .morebtn').click(), id); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const im = document.querySelector('.dbody .aside img.portrait'), tx = document.querySelector('.dbody .dtext');
      return im ? { src: im.getAttribute('src'), beside: im.getBoundingClientRect().left > tx.getBoundingClientRect().right - 1 } : null; });
    ok(!!r && r.src.endsWith(S[id].portrait.replace(/^\//, '')) && r.beside, id + ': portrait shown beside the text (' + JSON.stringify(r) + ')');
    await p.evaluate(() => document.querySelector('.back').click()); await p.waitForTimeout(300);
  }
  ok(IDS.some(id => S[id].portrait), 'a section has a portrait (nadia)');
  // legal pages: the 4 footer links open real pages from legal.json (no "#top" dead links)
  const LEG = ['oroi', 'aporrito', 'apopoiisi', 'cookies'];
  ok(!!legal && LEG.every(k => legal[k] && legal[k].title && (legal[k].body || []).length >= 3), 'legal.json has 4 pages with title + text');
  ok(await p.evaluate(() => [...document.querySelectorAll('footer .flegal a')].map(a => a.dataset.page).join()) === LEG.join(), 'footer links → the 4 legal pages, in order');
  for (const k of (legal ? LEG : [])) {
    await p.evaluate(k => document.querySelector('footer a[data-page="' + k + '"]').click(), k); await p.waitForTimeout(300);
    const r = await p.evaluate(() => ({ h1: (document.querySelector('.legal h1') || {}).innerText || '', text: (document.querySelector('.legal') || {}).innerText || '', top: Math.round(window.scrollY) }));
    ok(norm(r.h1) === norm(legal[k].title) && !r.text.includes('{{') && r.top === 0, k + ': page opens at the top, title = legal.json, placeholders filled');
    if (k === 'oroi' || k === 'aporrito') ok(r.text.includes(contact.business) && r.text.includes(contact.afm) && r.text.includes(contact.email), k + ': names business, ΑΦΜ, email from contact.json');
    await p.evaluate(() => document.querySelector('.legal .back').click()); await p.waitForTimeout(300);
  }
  // what the cookies page promises: no cookies, nothing stored, no other servers contacted
  const ctx = p.context();
  ok((await ctx.cookies()).length === 0 && await p.evaluate(() => localStorage.length + sessionStorage.length) === 0, 'no cookies, nothing stored in the browser');
  const q0 = await b.newPage({ viewport: { width: 1440, height: 900 } }); const foreign = new Set();
  q0.on('request', r => { const h = new URL(r.url()).host; if (!/^127\.0\.0\.1|^localhost|hippophile\.github\.io$/.test(h) && !r.url().startsWith('data:')) foreign.add(h); });
  await q0.goto(BASE + '?t=' + Date.now(), { waitUntil: 'networkidle' }); await q0.close();
  ok(foreign.size === 0, 'page contacts no other servers (fonts self-hosted) ' + JSON.stringify([...foreign]));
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
