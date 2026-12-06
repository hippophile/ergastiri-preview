// Photo checks (her PDF, points 22–29) — run against a local server: BASE=http://127.0.0.1:8765
// Spec checks from the client's PDF (+ agreed defaults). Prints PASS/FAIL per line.
const { chromium } = require(process.env.PWCORE || 'playwright-core');
const URL = (process.env.BASE || 'http://127.0.0.1:8765') + '/a/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const tail = s => (s || '').split('/ph/')[1] || s;
const key = p => p.replace(/^\/ph\//, '');  // '/ph/pa/x.jpg' → 'pa/x.jpg'
const base = p => p.split('/').pop();
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(URL, { waitUntil: 'networkidle' });
  const P = await p.evaluate(() => window.PHOTOS || null);
  ok(!!P, 'photos.js loaded (window.PHOTOS)');
  if (!P) { console.log('FAILS:', fails); await b.close(); process.exit(1); }
  // header logo: palette icon + name + Νάντια line
  ok(await p.evaluate(() => !!document.querySelector('.hdr .logo svg, .hdr .logo img.mark')), 'header logo has palette icon');
  // top hero = client's 10, in order
  const hero = await p.evaluate(() => [...document.querySelectorAll('.slide[data-g="hero"] img')].map(i => i.getAttribute('src') || i.dataset.src));
  ok(hero.length === 10 && hero.every((s, i) => tail(s) === key(P.hero[i])), 'hero = client 10 in order');
  // tiles = fixed photos
  for (const d of Object.keys(P.tile)) {
    const s = await p.evaluate(d => { const t = document.querySelector('.tile[data-sec="' + d + '"] img'); return t && t.getAttribute('src'); }, d);
    ok(tail(s) === key(P.tile[d]), 'tile ' + d + ' = fixed photo');
  }
  // homepage dept slideshow: first slide = fixed photo, and it is the one showing when you arrive
  for (const d of Object.keys(P.homeRotation)) {
    await p.evaluate(d => document.getElementById(d).scrollIntoView(), d); await p.waitForTimeout(400);
    const r = await p.evaluate(d => { const s = [...document.querySelectorAll('#' + d + ' .slide')]; const on = s.findIndex(x => x.classList.contains('on')); const im = s[0] && s[0].querySelector('img'); return { n: s.length, on, first: im && (im.getAttribute('src') || im.dataset.src) }; }, d);
    ok(r.n === P.homeRotation[d].length && tail(r.first) === key(P.homeRotation[d][0]) && r.on === 0, 'home ' + d + ': ' + r.n + ' slides, first = fixed photo, showing first on arrival');
  }
  // department pages
  const want = { sxedio: ['Φωτογραφίες Έργων', 'Φωτογραφίες Τμήματος'], paidiko: ['Φωτογραφίες Έργων', 'Φωτογραφίες Τμήματος'] };
  for (const d of Object.keys(P.pages)) {
    if (d === 'fakelos') continue;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.evaluate(d => { const b = document.querySelector('#' + d + ' .morebtn'); b && b.click(); }, d); await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ heads: [...document.querySelectorAll('.galh')].map(h => h.textContent.trim()), grids: [...document.querySelectorAll('.grid')].map(g => g.querySelectorAll('.thumb').length), caps: document.querySelectorAll('.grid .cap').length, slides: document.querySelectorAll('.dhero .slide').length, loaded: [...document.querySelectorAll('.dhero .slide img')].filter(i => i.getAttribute('src')).length }));
    const pg = P.pages[d], hasClass = (pg.class || []).length > 0, counts = [pg.works.length].concat(hasClass ? [pg.class.length] : []).filter((n, i) => n > 0 || i === 0);
    ok(JSON.stringify(r.grids) === JSON.stringify(counts), d + ': grids ' + JSON.stringify(r.grids) + ' = ' + JSON.stringify(counts) + ' (all photos)');
    if (want[d] && hasClass && pg.works.length) ok(JSON.stringify(r.heads) === JSON.stringify(want[d]), d + ': headings ' + JSON.stringify(r.heads));
    ok(r.caps === 0, d + ': no captions');
    if (d !== 'ergastiri') ok(r.slides === pg.works.length, d + ': page slideshow = all ' + pg.works.length + ' works (got ' + r.slides + ')');
    ok(r.loaded <= 3, d + ': slideshow loads only ≤3 images up front (got ' + r.loaded + ')');
    await p.evaluate(() => document.querySelector('.back').click()); await p.waitForTimeout(300);
  }
  // lightbox swipe (phone)
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await m.goto(URL, { waitUntil: 'networkidle' });
  const withPhotos = Object.keys(P.pages).find(d => (P.pages[d].works || []).length > 1) || 'sxedio';
  await m.evaluate(d => document.querySelector('#' + d + ' .morebtn').click(), withPhotos); await m.waitForTimeout(400);
  await m.evaluate(() => document.querySelector('.thumb').click()); await m.waitForTimeout(300);
  const before = await m.evaluate(() => document.querySelector('.lb .cap') && document.querySelector('.lb .cap').textContent);
  await m.evaluate(() => { const lb = document.querySelector('.lb'); const t = (type, x) => lb.dispatchEvent(new TouchEvent(type, { bubbles: true, changedTouches: [new Touch({ identifier: 1, target: lb, clientX: x, clientY: 400 })], touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: lb, clientX: x, clientY: 400 })] })); t('touchstart', 320); t('touchend', 80); });
  await m.waitForTimeout(300);
  const after = await m.evaluate(() => document.querySelector('.lb .cap') && document.querySelector('.lb .cap').textContent);
  ok(before && after && before.startsWith('1 /') && after.startsWith('2 /'), 'swipe left in full screen → next photo (' + before + ' → ' + after + ')');
  ok(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) === 0, 'phone: no sideways scroll');
  console.log('FAILS:', fails); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
