// ONE-OFF acceptance test for the client's 2026 corrections PDF (exact wording). Not a publish gate: she may change texts later.
// One line per point of "διορθώσεις site Εργαστηρίου.pdf", in the PDF's order.
const { chromium } = require(process.env.PWCORE || 'playwright-core');
const URL = process.env.URL || ((process.env.BASE || 'http://127.0.0.1:8765') + '/a/');
let fails = 0; const ok = (n, c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + String(n).padStart(2) + ' ' + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(URL, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
  const pages = {};
  const textOf = () => p.evaluate(() => document.body.innerText);
  pages.home = await textOf();
  for (const d of ['ergastiri', 'sxedio', 'paidiko', 'enilikes', 'kalon', 'fakelos', 'nadia']) {
    await p.evaluate(d => document.querySelector('#' + d + ' .morebtn').click(), d); await p.waitForTimeout(400);
    pages[d] = await textOf(); pages[d + ':h1'] = await p.evaluate(() => document.querySelector('.dh1').textContent);
    pages[d + ':sub'] = await p.evaluate(() => { const t = document.querySelector('.dhero .tfacts'); return t ? t.textContent : ''; });
    await p.evaluate(() => document.querySelector('.back').click()); await p.waitForTimeout(300);
  }
  const all = Object.values(pages).join('\n');
  ok(1, (await p.title()).startsWith('Εργαστήρι Τέχνης') && URL.endsWith('/a/'), "Προτιμητέα η Α' εκδοχή → version A is the final site");
  // 3: no black anywhere (text, backgrounds, borders) on home + a dept page
  const blackScan = async () => p.evaluate(() => { const bad = new Set();
    const isBlack = c => { const m = c.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/); if (!m) return false; const [r, g, b2, a] = [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]]; return a > 0.05 && Math.max(r, g, b2) < 70 && Math.abs(r - b2) < 12 && Math.abs(r - g) < 12; };
    document.querySelectorAll('body *').forEach(el => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return;
      for (const k of ['color', 'backgroundColor']) if (isBlack(s[k])) bad.add(el.tagName.toLowerCase() + '.' + (el.className.baseVal != null ? el.className.baseVal : el.className) + ' ' + k + ' ' + s[k]);
      if (/rgba?\((\d+), (\d+), (\d+)/.test(s.backgroundImage) && (s.backgroundImage.match(/rgba?\([^)]*\)/g) || []).some(isBlack)) bad.add(el.className + ' gradient'); });
    return [...bad].slice(0, 8); });
  let bk = await blackScan();
  await p.evaluate(() => document.querySelector('#sxedio .morebtn').click()); await p.waitForTimeout(400); bk = bk.concat(await blackScan());
  await p.evaluate(() => document.querySelector('.thumb').click()); await p.waitForTimeout(300); bk = bk.concat(await blackScan());
  await p.evaluate(() => document.querySelector('.lbx').click()); await p.evaluate(() => document.querySelector('.back').click()); await p.waitForTimeout(300);
  ok(3, bk.length === 0, 'Οπουδήποτε μαύρο → μωβ ' + (bk.length ? JSON.stringify(bk) : '(no black text/background/shading found)'));
  const f = await p.evaluate(() => ({ h: [...document.querySelectorAll('h1,h2,.l1')].map(e => getComputedStyle(e).fontFamily).filter(x => !x.includes('GFS Didot')).length, loaded: document.fonts.check('30px "GFS Didot"'),
    follow: getComputedStyle([...document.querySelectorAll('span')].find(s => s.textContent === 'Ακολουθήστε το Εργαστήρι')).fontFamily }));
  ok(4, f.h === 0 && f.loaded && f.follow.includes('GFS Didot'), 'Επικεφαλίδες + σήμα σε GFS Didot (all headings, wordmark, "Ακολουθήστε")');
  const L = await p.evaluate(() => { const lg = document.querySelector('.hdr .logo'), svg = lg.querySelector('svg'), l1 = lg.querySelector('.l1'), l2 = lg.querySelector('.l2');
    const r = e => e.getBoundingClientRect(); return { svg: !!svg && svg.innerHTML.includes('E0662F'), l1: l1.textContent, l2: l2.textContent, left: r(svg).right <= r(l1).left, under: r(l2).top >= r(l1).bottom - 2, centre: Math.abs((r(l1).left + r(l1).right) / 2 - (r(l2).left + r(l2).right) / 2) };
  });
  ok(5, L.svg, 'Λογότυπο με παλέτα και πινέλα (orange tip present)');
  ok(6, L.l1 === 'Εργαστήρι Τέχνης' && (await p.evaluate(() => document.querySelector('.mword').innerText.replace(/\s+/g, ' ').trim())) === 'Εργαστήρι Τέχνης', 'Πρώτο γράμμα κεφαλαίο: "Εργαστήρι Τέχνης" (logo + big name)');
  ok(7, L.left && L.under && L.centre < 3 && L.l2 === 'Νάντια Αδαμοπούλου', 'Παλέτα αριστερά, δίπλα οι λέξεις, από κάτω συμμετρικά "Νάντια Αδαμοπούλου" (centre offset ' + L.centre.toFixed(1) + 'px)');
  const numsMine = await p.evaluate(() => [...document.querySelectorAll('.facts,.fact,.tline,.tfacts')].map(e => e.textContent).filter(t => /19\d\d|10\/10/.test(t)));
  ok(8, numsMine.length === 0 && !/\d+ φωτογραφ/.test(all), 'Διαγραφή χρονολογίου + έμφασης σε αριθμούς (no numbers strip, no 1993 in tiles/subtitles, no photo counts) ' + JSON.stringify(numsMine));
  const hero = await p.evaluate(() => [...document.querySelectorAll('.mmeta p')].map(x => x.innerText).join('\n'));
  ok(9, hero === 'Άγιος Στέφανος Αττικής – από το 1993\nΕλεύθερο και Γραμμικό σχέδιο για τις πανελλήνιες εξετάσεις,\nΠαιδικό και Εφηβικό Τμήμα, Τμήμα Ενηλίκων,\nπροετοιμασία για Σχολές Καλών Τεχνών,\nφάκελος για σχολές του εξωτερικού', 'Κείμενο πρώτης σελίδας: 5 lines exact');
  const prog = await p.evaluate(() => document.getElementById('programma').innerText.replace(/\s+/g, ' '));
  ok(10, prog.includes('ΤΕΤΑΡΤΗ 17.00–20.00 Ελεύθερο Σχέδιο, Τμήμα Ενηλίκων, Τμήμα Καλών Τεχνών'), 'Πρόγραμμα: Τετάρτη 17.00-20.00');
  ok(11, prog.includes('ΠΑΡΑΣΚΕΥΗ 16.00–17.30 Παιδικό – Εφηβικό · 1ο τμήμα 17.30–19.00 Παιδικό – Εφηβικό · 2ο τμήμα 19.00–20.30 Παιδικό – Εφηβικό · 3ο τμήμα'), 'Πρόγραμμα: Παρασκευή (όπως είναι)');
  ok(12, prog.includes('ΣΑΒΒΑΤΟ 9.00–12.00 Γραμμικό Σχέδιο – 1ο Τμήμα 9.30–12.30 Ελεύθερο Σχέδιο, Τμήμα Ενηλίκων, Τμήμα Καλών Τεχνών – 1ο Τμήμα 12.30–15.30 Ελεύθερο Σχέδιο, Γραμμικό Σχέδιο, Τμήμα Ενηλίκων, Τμήμα Καλών Τεχνών – 2ο Τμήμα'), 'Πρόγραμμα: Σάββατο 3 slots');
  ok(13, prog.includes('Φάκελος για σχολές εξωτερικού: κατόπιν συνεννόησης'), 'Φάκελος για σχολές εξωτερικού: κατόπιν συνεννόησης');
  const wt = await p.evaluate(() => [...document.querySelectorAll('p, .slot span, .links a, .tline, .lead, .dtext p')].filter(e => e.offsetParent && !e.closest('h1,h2')).map(e => +getComputedStyle(e).fontWeight).filter(w => w < 700).length);
  ok(14, wt === 0, 'Τα κείμενα όλα bold (texts below weight 700: ' + wt + ')');
  ok(15, !(await p.evaluate(() => document.querySelector('figcaption,.tcredit,.grid .cap,.hcap'))), 'Καμία λεζάντα σε καμία φωτογραφία (home + pages)');
  ok(16, !/λεπτομέρει/i.test(all) && all.includes('Διδασκαλία & φωτογραφίες'), '"λεπτομέρειες" → "διδασκαλία"');
  ok(17, !/Τμήμα/.test(pages['fakelos:h1']), 'Χωρίς "Τμήμα" στη σελίδα φακέλου: "' + pages['fakelos:h1'] + '"');
  ok(18, !/Ζωγράφος|ΑΣΚΤ/i.test(pages['nadia:sub']), 'Χωρίς "Ζωγράφος – πτυχίο ΑΣΚΤ με άριστα" κάτω από το Βιογραφικό');
  const subs = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.fband')].map(s => [s.id, (s.querySelector('.tfacts') || {}).textContent || ''])));
  ok(19, subs.sxedio === 'υποψήφιοι πανελληνίων – Τετάρτη απόγευμα & Σάββατο πρωί ή μεσημέρι' && subs.paidiko === 'από 4 ετών – Παρασκευή απόγευμα' && subs.enilikes === 'Τετάρτη απόγευμα & Σάββατο πρωί ή μεσημέρι' && subs.kalon === 'Τετάρτη απόγευμα & Σάββατο πρωί ή μεσημέρι' && subs.fakelos === 'κατόπιν συνεννόησης', 'Υπότιτλος κάθε τμήματος στην πρώτη σελίδα ' + JSON.stringify(subs));
  ok(20, all.includes('συναισθηματικό στοιχείο.') && !all.includes('συναισθηματικό στοιχεία'), '"στοιχεία" → "στοιχείο"');
  await p.evaluate(() => document.querySelector('#kalon .morebtn').click()); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('.back').click()); await p.waitForTimeout(700);
  const top = await p.evaluate(() => Math.round(document.getElementById('kalon').getBoundingClientRect().top));
  ok(21, top >= 0 && top < 200, '"Αρχική" → back to that department (Καλών Τεχνών top at ' + top + 'px)');
  console.log('(22, 24–29 photos: see check.js)  FAILS:', fails); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
