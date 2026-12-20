// ONE-OFF acceptance test for the client's email of 2026-12 (round 2). Not a publish gate: she may change texts later.
const fs = require('fs'), path = require('path');
const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'a/data', f), 'utf8'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const na = read('sections/nadia.json'), L = read('links.json').links, ct = read('contact.json');
const bio = [na.lead].concat(na.more || []).join(' ');
ok(!/εισήχθη το \d{4}/.test(bio) && !/[Αα]ποφοίτησε το \d{4}/.test(bio), 'βιογραφικό: χωρίς έτος εισαγωγής και αποφοίτησης');
ok(na.portrait === '/ph/na/IMG_8934.jpg' && !(na.works || []).includes(na.portrait), 'φωτογραφία ζωγράφου δίπλα στο βιογραφικό (όχι πια στη συλλογή)');
const side = u => (L.find(l => l.url.includes(u)) || {}).side || 'left';
ok(side('minedu') === 'left' && side('asfa.gr') === 'left' && side('vis.auth') === 'left' && side('uowm') === 'left' && side('arts.uoi') === 'left', 'αριστερά: Υπουργείο + Σχολές Καλών Τεχνών');
ok(['arch.ntua', 'architecture.web.auth', 'arch.upatras', 'arch.uth', 'architecture.uoi', 'arch.tuc', 'arch.duth'].every(u => side(u) === 'right'), 'δεξιά: Αρχιτεκτονικές Σχολές');
ok(ct.business === 'Κωνσταντία Αδαμοπούλου' && ct.afm === '046559925', 'επωνυμία + ΑΦΜ');
console.log('FAILS:', fails); process.exit(fails ? 1 : 0);
