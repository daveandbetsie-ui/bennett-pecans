/* Turns a Shortlands leaf sap workbook into the body for the ingest_leaf loader:
   node tools/leaf_to_load.js "<file.xlsx>" > body.json   (needs no key; the key is added by the caller) */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
global.XLSX = require(path.join(__dirname, '../lib/xlsx.full.min.js')); global.window = global;
eval(fs.readFileSync(path.join(__dirname, '../leafimport.js'), 'utf8'));
const r = parseShortlands(fs.readFileSync(process.argv[2]));
const ORCH = ['P1', 'P2'], last = {};
ORCH.forEach(o => { if (r[o]) last[o] = r[o].recs.map(x => x.rec_date).sort().pop(); });
const pick = o => r[o] ? r[o].recs.filter(x => x.rec_date === last[o]) : [], A = pick('P1'), B = pick('P2');
const key = x => x.sec + '|' + x.product + '|' + x.rate, ka = new Set(A.map(key)), kb = new Set(B.map(key));
const solid = n => /SO4|MAP|MKP|KNO3|NO3|ureum|urea|kan\b|solu?bor|solibor|tegni|technical/i.test(n) && !/liquid|vloei/i.test(n);
const mk = (x, where) => ({ p: x.product, rate: x.rate, unit: x.sec === 'F' && !solid(x.product) ? 'L/ha' : 'kg/ha', cat: x.sec, where, grp: x.grp });
const rec = [...A.map(x => mk(x, kb.has(key(x)) ? 'both' : 'P1')), ...B.filter(x => !ka.has(key(x))).map(x => mk(x, 'P2'))];
const date = last.P1 || last.P2;
/* one granular application; foliar sprays grouped and ordered as Freddie lays them out (blank line between sprays) */
const F = rec.filter(x => x.cat !== 'G'), G = rec.filter(x => x.cat === 'G'), gs = [...new Set(F.map(x => x.grp ?? 0))].sort((a, b) => a - b);
const passes = [G, ...gs.map(g => F.filter(x => (x.grp ?? 0) === g))].filter(P => P.length);
const prod = x => ({ p: x.p, rate: x.rate, unit: x.unit, cat: x.cat, on: x.cat === 'G' ? 'ground' : 'tree', target: '', where: x.where });
const pid = crypto.randomUUID();
const plan = { id: pid, title: `Shortlands recommendation ${date}`, source: 'Shortlands (leaf sap)', plan_date: date, status: 'open', rec: rec.map(({ grp, ...x }) => x),
  note: `Pass 1: all the granular as one application (log what was put down each day on site). Then ${passes.length - (G.length ? 1 : 0)} foliar sprays in Freddie's order, grouped as on his sheet.` };
const items = passes.map((P, i) => ({ id: crypto.randomUUID(), plan_id: pid, seq: i + 1, cat: P.every(x => x.cat === 'G') ? 'G' : 'F', products: P.map(prod), status: 'planned', ...(P.some(x => x.cat !== 'G') ? { water: 300 } : {}) }));
const vals = ORCH.flatMap(o => r[o] ? r[o].vals : []), recs = ORCH.flatMap(o => r[o] ? r[o].recs : []);
process.stdout.write(JSON.stringify({ vals, recs, plan, items, summary: { date, samples: ORCH.map(o => r[o] ? `${o}: latest sample ${r[o].dates.slice().sort().pop()}` : '').filter(Boolean), passes: items.map(i => i.products.map(x => `${x.p} ${x.rate} ${x.unit}${x.where !== 'both' ? ' (' + x.where + ' only)' : ''}`).join(' + ')) } }));
