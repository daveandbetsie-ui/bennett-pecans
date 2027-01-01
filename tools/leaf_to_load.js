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
const mk = (x, where) => ({ p: x.product, rate: x.rate, unit: x.sec === 'F' && !solid(x.product) ? 'L/ha' : 'kg/ha', cat: x.sec, where });
const rec = [...A.map(x => mk(x, kb.has(key(x)) ? 'both' : 'P1')), ...B.filter(x => !ka.has(key(x))).map(x => mk(x, 'P2'))];
const date = last.P1 || last.P2;
/* same grouping as the app's foliar split (3 sprays) */
const FGRP = p => { const n = String(p || ''); if (/\bCa\b|CaNO3|calcium|kalsium/i.test(n)) return 'C'; if (/\bMAP\b|MKP|phosph|fosfa/i.test(n)) return 'P'; if (/fulvi|humi/i.test(n)) return 'H';
  if (/MgSO4|magnes/i.test(n)) return 'Mg'; if (/K2SO4|KNO3|potass|kalium/i.test(n)) return 'K'; if (/AgriMicroFix|chelat|solu?bor|solibor|\b(Cu|Zn|Fe|Mn|Co|Mo|B)\b/i.test(n)) return 'M'; return 'O'; };
const F = rec.filter(x => x.cat !== 'G'), G = rec.filter(x => x.cat === 'G'), g = k => F.filter(x => FGRP(x.p) === k);
const passes = [G, [...g('M'), ...g('C'), ...g('H')], [...g('P'), ...g('O')], [...g('Mg'), ...g('K')]].filter(P => P.length);
const prod = x => ({ p: x.p, rate: x.rate, unit: x.unit, cat: x.cat, on: x.cat === 'G' ? 'ground' : 'tree', target: '', where: x.where });
const pid = crypto.randomUUID();
const plan = { id: pid, title: `Shortlands recommendation ${date}`, source: 'Shortlands (leaf sap)', plan_date: date, status: 'open', rec,
  note: 'Foliar split into 3 sprays so nothing that reacts is mixed: trace elements with fulvic; MAP with MosEnergy; potassium and magnesium sulphate. Confirm the split with Freddie before spraying. To combine sprays, edit the plan in the app.' };
const items = passes.map((P, i) => ({ id: crypto.randomUUID(), plan_id: pid, seq: i + 1, cat: P.every(x => x.cat === 'G') ? 'G' : 'F', products: P.map(prod), status: 'planned', ...(P.some(x => x.cat !== 'G') ? { water: 300 } : {}) }));
const vals = ORCH.flatMap(o => r[o] ? r[o].vals : []), recs = ORCH.flatMap(o => r[o] ? r[o].recs : []);
process.stdout.write(JSON.stringify({ vals, recs, plan, items, summary: { date, samples: ORCH.map(o => r[o] ? `${o}: latest sample ${r[o].dates.slice().sort().pop()}` : '').filter(Boolean), passes: items.map(i => i.products.map(x => `${x.p} ${x.rate} ${x.unit}${x.where !== 'both' ? ' (' + x.where + ' only)' : ''}`).join(' + ')) } }));
