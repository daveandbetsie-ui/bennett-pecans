/* Draken Farming orchard app */
(() => {
const SUPA_URL = 'https://avjaktfhboedogehztux.supabase.co';
const SUPA_KEY = 'sb_publishable_r0WKwUth9gJdvJnj1wUO2w_f48DapyM';
const sb = supabase.createClient(SUPA_URL, SUPA_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const COV = { on: false, sides: {}, prev: null, dirty: false, id: null, job: null, t: null };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now() + Math.random().toString(16).slice(2));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };

const D = window.DATA, ORCH = ['P1', 'P2'], YR = { P1: 2015, P2: 2016 };
const CV = [{ n: 'Ukulinga', k: 'U', c: '#6cc24a' }, { n: 'Barton', k: 'B', c: '#f39c12' }, { n: 'Suttex', k: 'S', c: '#3b8bea' }, { n: 'Ukulinga (pollinator mark)', k: 'U', c: '#6cc24a' }];
const BC = ['', '#e5533d', '#7bc96f', '#4f7df0', '#f1c40f', '#c062d6', '#20c5c5'];
const BLK = { 1: [4.56, 93.8], 2: [4.32, 87.1], 3: [4.44, 88.8], 4: [4.67, 93.3], 5: [5.04, 101.0], 6: [5.07, 0] };
const T = D.trees.map((a, i) => { const o = ORCH[a[0]]; return { i: i + 1, o, r: a[1], t: a[2], cv: a[3], b: a[4], lat: a[5], lon: a[6], add: a[7] === 1, id: `${o}-R${pad(a[1])}-T${pad(a[2])}` }; });
T.forEach(t => t.code = `${t.id}-${CV[t.cv].k}${String(YR[t.o]).slice(2)}`);
const byId = new Map(T.map(t => [t.id, t]));
const COSL = Math.cos(-28.633 * Math.PI / 180);
const dist = (a, b, c, d) => Math.hypot((a - c) * 111320, (b - d) * 111320 * COSL);
function parseId(q) { q = String(q || '').trim().toUpperCase().replace(/\s+/g, ''); const m = q.match(/^P?([12])\D*R?(\d+)\D+T?(\d+)/); return m ? `P${m[1]}-R${pad(+m[2])}-T${pad(+m[3])}` : q; }

/* ---------- state ---------- */
let user = null, rows = { obs: [], apps: [], rain: [], notes: [], docs: [], plans: [], plan_items: [], cattle_treat: [] };
const TABLES = { obs: 'created_at', apps: 'app_date', rain: 'rain_date', notes: 'created_at', docs: 'created_at', plans: 'created_at', plan_items: 'created_at', cattle_treat: 'treat_date' };
const KEY = { obs: 'id', apps: 'id', rain: 'rain_date', notes: 'id', docs: 'id', plans: 'id', plan_items: 'id', cattle_treat: 'id' };
const FARM = { ok: store.get('farmsOk', false), cur: store.get('farm', 'draken'), list: store.get('farms', []), inv: [], out: [], mem: [], can: false, cre: [], unl: {} };
const DK_ONLY = ['map', 'leaf', 'soil', 'probes', 'blocks', 'clock', 'wages', 'vault'];
const ckey = t => (FARM.cur === 'draken' ? 'cache_' : 'cache_' + FARM.cur + '_') + t;
let outbox = store.get('outbox', []);
for (const k in TABLES) rows[k] = store.get(ckey(k), []);
// Wages tables are kept out of TABLES: they load on their own, for Dave and Betsie only.
for (const k of ['wage_workers', 'wage_days']) { KEY[k] = 'id'; rows[k] = store.get('cache_' + k, []); }

/* ---------- photo store (IndexedDB) ---------- */
const idb = (() => { let p; const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('bp', 1); r.onupgradeneeded = () => r.result.createObjectStore('blobs'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('blobs', mode); const r = fn(t.objectStore('blobs')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  return { put: (k, v) => tx('readwrite', s => s.put(v, k)), get: k => tx('readonly', s => s.get(k)), del: k => tx('readwrite', s => s.delete(k)) }; })();
const urlCache = new Map();
async function photoUrls(paths, bucket = 'photos') {
  const need = paths.filter(p => !urlCache.has(bucket + p));
  const local = need.filter(p => p.startsWith('local:'));
  for (const p of local) { try { const b = await idb.get(p); if (b) urlCache.set(bucket + p, URL.createObjectURL(b)); } catch (e) { } }
  const remote = need.filter(p => !p.startsWith('local:'));
  if (remote.length && navigator.onLine) { try { const { data } = await sb.storage.from(bucket).createSignedUrls(remote, 3600 * 6); (data || []).forEach(d => d.signedUrl && urlCache.set(bucket + d.path, d.signedUrl)); } catch (e) { } }
  return paths.map(p => urlCache.get(bucket + p) || '');
}

/* ---------- sync ---------- */
function setSync(t) { $('#sync').textContent = t; }
function syncLabel() { const n = outbox.length; setSync(!navigator.onLine ? (n ? `Offline · ${n} waiting` : 'Offline') : n ? `Sending ${n}…` : 'Up to date'); }
function saveLocal(table) { if (TABLES[table]) store.set(ckey(table), rows[table]); else store.set('cache_' + table, rows[table]); }
function applyLocal(table, op, row) {
  const k = KEY[table]; const L = rows[table]; const i = L.findIndex(r => r[k] === row[k]);
  if (op === 'delete') { if (i >= 0) L.splice(i, 1); }
  else if (i >= 0) L[i] = { ...L[i], ...row, _pending: true }; else L.unshift({ ...row, _pending: true });
  saveLocal(table); redraw(table);
}
async function queue(table, op, row, photoKeys = []) {
  if (FARM.ok && myRole(row.farm_id || FARM.cur) === 'viewer') { toast('View only: you can look around this farm, but not change anything.'); return; }
  if (FARM.ok && TABLES[table] && !row.farm_id) row = { ...row, farm_id: FARM.cur };
  outbox.push({ id: uuid(), table, op, row, photoKeys }); store.set('outbox', outbox);
  applyLocal(table, op, row); syncLabel(); flush();
}
let flushing = false;
async function flush() {
  if (flushing || !navigator.onLine || !user) return; flushing = true;
  try {
    while (outbox.length) {
      const it = outbox[0]; const row = { ...it.row };
      if (it.photoKeys && it.photoKeys.length) {
        const paths = [];
        for (const k of it.photoKeys) {
          if (!k.startsWith('local:')) { paths.push(k); continue; }
          const blob = await idb.get(k); if (!blob) continue;
          const path = `${row.farm_id && row.farm_id !== 'draken' ? row.farm_id + '/' : ''}${row.id || uuid()}/${k.slice(6)}.jpg`;
          const { error } = await sb.storage.from(it.bucket || 'photos').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
          if (error) throw error;
          paths.push(path); urlCache.set((it.bucket || 'photos') + path, urlCache.get((it.bucket || 'photos') + k) || ''); await idb.del(k);
        }
        if (it.table === 'docs') row.path = paths[0]; else row.photos = paths;
        it.photoKeys = paths; it.row = row; store.set('outbox', outbox);
      }
      const q = sb.from(it.table); const k = KEY[it.table];
      let res;
      if (it.op === 'insert') res = await q.upsert(row, { onConflict: row.farm_id && it.table === 'rain' ? 'farm_id,rain_date' : k });
      else if (it.op === 'update') { const { [k]: key, ...rest } = row; let u = q.update(rest).eq(k, key); if (row.farm_id) u = u.eq('farm_id', row.farm_id); res = await u; }
      else if (it.op === 'delete') { let d = q.delete().eq(k, row[k]); if (row.farm_id) d = d.eq('farm_id', row.farm_id); res = await d; }
      if (res.error) { if (/JWT|auth|401|does not exist|schema cache|PGRST20|42P01|42703/.test((res.error.code || '') + ' ' + res.error.message)) throw res.error; console.warn(res.error); }
      outbox.shift(); store.set('outbox', outbox);
      const L = rows[it.table]; const j = L.findIndex(r => r[k] === row[k]); if (j >= 0 && it.op !== 'delete') { L[j] = { ...L[j], ...row }; delete L[j]._pending; saveLocal(it.table); }
      syncLabel();
    }
  } catch (e) { console.warn('sync paused', e); setSync(`Waiting to send ${outbox.length}`); }
  flushing = false; syncLabel(); redrawAll();
}
let appsOk = false;
/* One-off: log the Shortlands programme up to Oct 2026 as done. Fixed ids, so two phones doing it at once can't double up. */
const hid = k => { let h = [0x811c9dc5, 0x1234567, 0x9e3779b9, 0x7f4a7c15]; for (let i = 0; i < k.length; i++) h = h.map((x, j) => Math.imul(x ^ k.charCodeAt(i), 16777619 + j * 2)); const x = h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join(''); return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-a${x.slice(17, 20)}-${x.slice(20, 32)}`; };
function seedHist() { if (FARM.cur !== 'draken' || !appsOk || store.get('histSeeded2', false)) return; const have = new Set(rows.apps.map(a => a.app_date + a.area + a.type));
  HIST.filter(h => h.app_date <= '2026-10-31' && !have.has(h.app_date + h.area + h.type)).forEach(h => queue('apps', 'insert', { id: hid('hist' + h.app_date + h.area + h.type), app_date: h.app_date, type: h.type, area: h.area, blocks: [], products: h.products.map(p => ({ p: p.p, rate: String(p.rate), unit: h.type === 'G' ? 'kg/ha' : 'kg or L/ha' })), applied_by: 'Shortlands programme', note: 'Done as recommended (historic)' }));
  store.set('histSeeded2', true); }
async function loadAll() {
  if (!navigator.onLine) { syncLabel(); return; }
  const fc = FARM.cur;
  for (const t in TABLES) {
    let qq = sb.from(t).select('*'); if (FARM.ok) qq = qq.eq('farm_id', fc);
    const { data, error } = await qq.order(TABLES[t], { ascending: false }).limit(5000);
    if (fc !== FARM.cur) return;
    if (!error && data) { const pend = rows[t].filter(r => r._pending); rows[t] = [...pend, ...data.filter(d => !pend.some(p => p[KEY[t]] === d[KEY[t]]))]; saveLocal(t); if (t === 'apps') appsOk = true; }
  }
  redrawAll(); syncLabel(); seedHist();
}
let chan = null;
function realtime() {
  if (chan) sb.removeChannel(chan);
  chan = sb.channel('all');
  for (const t in TABLES) chan.on('postgres_changes', { event: '*', schema: 'public', table: t }, p => {
    const k = KEY[t]; const L = rows[t]; const fr = (p.new && p.new.farm_id) || (p.old && p.old.farm_id); if (FARM.ok && fr && fr !== FARM.cur) return;
    if (p.eventType === 'DELETE') { const i = L.findIndex(r => r[k] === p.old[k]); if (i >= 0) L.splice(i, 1); }
    else { const i = L.findIndex(r => r[k] === p.new[k]); if (i >= 0) L[i] = p.new; else L.unshift(p.new); }
    saveLocal(t); redraw(t);
  });
  chan.subscribe();
}
addEventListener('online', () => { syncLabel(); flush(); loadAll(); });
addEventListener('offline', syncLabel);
setInterval(() => { if (outbox.length) flush(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && user) { loadAll(); flush(); if ($('#wages').classList.contains('on')) { loadWages(); loadClockWeek(); } if ($('#clock').classList.contains('on')) loadClock(); flushClock(); } });




/* ---------- Cattle: treatments, follow-ups, withdrawals, trends ---------- */
const CT = window.CATTLE, CF = $('#ctf'); let cPhotos = [];
const cCond = k => CT.conditions.find(c => c.k === k) || CT.conditions[CT.conditions.length - 1];
const cProd = k => CT.products.find(p => p.k === k) || CT.products[CT.products.length - 1];
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
function cDoseFor(p, kg) { if (!p.mlPerKg || !kg) return null; let ml = Math.round(kg * p.mlPerKg); if (p.max) ml = Math.min(ml, p.max); return ml; }
function cProdOpts(sel, pick) { const c = cCond(CF.cond.value); const first = c.prod.map(cProd), rest = CT.products.filter(p => !c.prod.includes(p.k));
  sel.innerHTML = (first.length ? `<optgroup label="Usual for ${esc(c.name)}">${first.map(p => `<option value="${p.k}">${esc(p.name)}</option>`).join('')}</optgroup>` : '') + `<optgroup label="Other">${rest.map(p => `<option value="${p.k}">${esc(p.name)}</option>`).join('')}</optgroup>`; if (pick) sel.value = pick; }
function cFill() { const c = cCond(CF.cond.value); $('#cguide').innerHTML = c.signs ? `<div class="prob"><b>Signs:</b> ${esc(c.signs)}<br><b>What to do:</b> ${esc(c.treat)}</div>` : ''; cProdOpts(CF.prod, c.prod[0] || 'other'); cProdFill(); }
function cProdFill() { const p = cProd(CF.prod.value), kg = +CF.weight.value, ml = cDoseFor(p, kg);
  CF.route.value = p.route || ''; CF.wd.value = p.wd == null ? '' : p.wd; if (ml) CF.dose.value = ml + ' ml';
  $('#cdose').innerHTML = `${esc(p.note || '')}${p.mlPerKg && !kg ? ' <b>Put in the weight to work out the dose.</b>' : ''}${ml && p.perSiteMax && ml > p.perSiteMax ? ` <b>Split ${ml} ml over ${Math.ceil(ml / p.perSiteMax)} spots.</b>` : ''}${p.wd == null && p.k !== 'other' ? ' Withdrawal: check the label.' : ''}`; }
function cInit() { if (!CF || CF.dataset.ok) return; CF.dataset.ok = 1;
  CF.owner.innerHTML = CT.owners.map(o => `<option>${esc(o)}</option>`).join('') + '<option value="__o">Other…</option>'; CF.owner.value = store.get('cowner', CT.owners[0]);
  $('#cqo').innerHTML = '<option value="">All</option>' + CT.owners.map(o => `<option>${esc(o)}</option>`).join('');
  CF.cond.innerHTML = CT.conditions.map(c => `<option value="${c.k}">${esc(c.name)}</option>`).join(''); CF.date.value = today(); CF.by.value = store.get('cby', '');
  CF.cond.onchange = cFill; CF.prod.onchange = cProdFill; CF.weight.oninput = cProdFill; cFill();
  CF.owner.onchange = () => { if (CF.owner.value === '__o') { const n = (prompt('Brand / owner name') || '').trim(); if (n) { const o = document.createElement('option'); o.textContent = n; CF.owner.insertBefore(o, CF.owner.lastChild); CF.owner.value = n; } else CF.owner.value = CT.owners[0]; } };
  const addPh = async files => { for (const fl of files) { const b = await shrink(fl); const k = 'local:' + uuid(); await idb.put(k, b); urlCache.set('photos' + k, URL.createObjectURL(b)); cPhotos.push(k); } $('#cphprev').innerHTML = cPhotos.map(k => `<img src="${urlCache.get('photos' + k)}" alt="Photo">`).join(''); };
  CF.ph.onchange = e => { addPh(e.target.files); e.target.value = ''; }; CF.phc.onchange = e => { addPh(e.target.files); e.target.value = ''; };
  $('#cwatch').innerHTML = CT.watch.map(w => `<li>${esc(w)}</li>`).join('');
  $('#cconds').innerHTML = CT.conditions.filter(c => c.signs).map(c => `<details class="prob"><summary><b>${esc(c.name)}</b></summary><div class="small"><b>Signs:</b> ${esc(c.signs)}</div><div class="small"><b>What to do:</b> ${esc(c.treat)}</div></details>`).join('');
  $('#cq').oninput = drawCattle; $('#cqo').onchange = drawCattle; }
CF.onsubmit = async e => { e.preventDefault(); const f = CF, c = cCond(f.cond.value), p = cProd(f.prod.value), wd = f.wd.value === '' ? null : +f.wd.value, plan = f.dataset.plan;
  const rec = { id: plan || uuid(), treat_date: f.date.value, owner: f.owner.value, tag: f.tag.value.trim().toUpperCase(), condition: c.name, signs: f.signs.value.trim() || null, temp: f.temp.value ? +f.temp.value : null, weight: f.weight.value ? +f.weight.value : null,
    product: p.k === 'other' ? (f.note.value.trim() || 'Other') : p.name, dose: f.dose.value.trim() || null, route: f.route.value.trim() || null, withdraw_days: wd, safe_date: wd != null ? addDays(f.date.value, wd) : null, note: f.note.value.trim() || null, by_name: f.by.value.trim() || null, photos: cPhotos.slice(), status: 'done' };
  store.set('cowner', f.owner.value); store.set('cby', f.by.value.trim());
  await queue('cattle_treat', plan ? 'update' : 'insert', rec, cPhotos.slice()); cPhotos = []; $('#cphprev').innerHTML = ''; delete f.dataset.plan;
  $('#cmsg').textContent = `Saved: ${rec.tag}, ${c.name}${rec.safe_date ? '. Not for slaughter or sale before ' + rec.safe_date : ''}.`;
  cAskFollow(rec, c); f.signs.value = ''; f.note.value = ''; f.temp.value = ''; f.tag.value = ''; f.weight.value = ''; f.date.value = today(); cProdFill(); };
function cAskFollow(rec, c) { const box = $('#cfu'); box.hidden = false; const fu = c.fu || 2;
  box.innerHTML = `<div class="prob" style="border-color:#1a73e8;background:light-dark(#eef5ff,#13233b);color:var(--ink)"><b>Is a follow-up treatment needed for ${esc(rec.tag)}?</b>
    <form class="f" id="cfuf"><div class="cols"><label>On<input type="date" name="d" value="${addDays(today(), fu)}"></label><label>Treatment<select name="p"></select></label></div>
    <label>Dose<input name="dose" value="${esc(rec.dose || '')}"></label>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn">Yes, plan it</button><button class="btn alt" type="button" id="cfuno">No follow-up</button></div></form></div>`;
  const sel = $('#cfuf').p; sel.innerHTML = CT.products.map(p => `<option value="${p.k}" ${p.name === rec.product ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  $('#cfuno').onclick = () => { box.hidden = true; box.innerHTML = ''; };
  $('#cfuf').onsubmit = e => { e.preventDefault(); const f = e.target, p = cProd(f.p.value);
    queue('cattle_treat', 'insert', { id: uuid(), treat_date: f.d.value, owner: rec.owner, tag: rec.tag, condition: rec.condition, weight: rec.weight, product: p.name, dose: f.dose.value.trim() || null, route: p.route || null, withdraw_days: p.wd, safe_date: p.wd != null ? addDays(f.d.value, p.wd) : null, status: 'planned', parent: rec.id, photos: [] });
    box.innerHTML = `<p class="small">Follow-up planned for ${esc(f.d.value)}. It will show under "Treatments due".</p>`; setTimeout(() => { box.hidden = true; }, 4000); }; }
function cDoPlanned(r) { show('cattle'); const f = CF; f.dataset.plan = r.id; f.date.value = today(); f.owner.value = r.owner || CT.owners[0]; f.tag.value = r.tag || ''; f.weight.value = r.weight || '';
  const c = CT.conditions.find(x => x.name === r.condition); f.cond.value = c ? c.k : 'other'; cFill(); const p = CT.products.find(x => x.name === r.product); if (p) { f.prod.value = p.k; cProdFill(); } if (r.dose) f.dose.value = r.dose;
  f.scrollIntoView({ behavior: 'smooth' }); $('#cmsg').textContent = 'Follow-up for ' + r.tag + ': check the details and tap Save treatment.'; }
function drawCattle() { if (!CF) return; cInit(); const L = rows.cattle_treat || [], td = today();
  const due = L.filter(r => r.status === 'planned').sort((a, b) => String(a.treat_date).localeCompare(String(b.treat_date)));
  $('#cdue').hidden = !due.length; $('#cdue').innerHTML = `<h3 style="margin-top:0">Treatments due (${due.length})</h3>` + due.map(r => `<div class="trow"><b>${esc(r.tag)}</b> · ${esc(r.owner || '')} · ${esc(r.condition || '')}<br><span class="${r.treat_date <= td ? '' : 'muted'}">${r.treat_date < td ? '⚠ overdue since ' : r.treat_date === td ? 'today: ' : ''}${esc(r.treat_date)}</span> · ${esc(r.product || '')} ${esc(r.dose || '')}<br><button class="btn sm" data-cdo="${r.id}">Do it now</button> <button class="btn alt sm" data-cskip="${r.id}">Cancel</button></div>`).join('');
  const done = L.filter(r => r.status !== 'planned'), wd = done.filter(r => r.safe_date && r.safe_date > td).sort((a, b) => String(b.safe_date).localeCompare(String(a.safe_date)));
  const wdA = new Map(); wd.forEach(r => { const k = (r.owner || '') + '|' + r.tag; if (!wdA.has(k) || wdA.get(k).safe_date < r.safe_date) wdA.set(k, r); });
  $('#cwd').hidden = !wdA.size; $('#cwd').innerHTML = `<h3 style="margin-top:0">⛔ Not for slaughter or sale yet (${wdA.size})</h3>` + [...wdA.values()].map(r => `<div class="small">${esc(r.tag)} · ${esc(r.owner || '')}: safe from <b>${esc(r.safe_date)}</b> (${esc(r.product || '')})</div>`).join('');
  const q = ($('#cq').value || '').trim().toUpperCase(), qo = $('#cqo').value;
  const shown = done.filter(r => (!q || String(r.tag || '').includes(q)) && (!qo || r.owner === qo)).sort((a, b) => String(b.treat_date).localeCompare(String(a.treat_date)) || String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, q ? 200 : 40);
  $('#clist').innerHTML = shown.length ? shown.map(r => `<div class="trow"><b>${esc(r.treat_date)}</b> · <a href="#" data-ctag="${esc(r.tag)}">${esc(r.tag)}</a> · ${esc(r.owner || '')} ${r._pending ? '<span class="pend">waiting to send</span>' : ''}<br>${esc(r.condition || '')}${r.temp ? ` · ${esc(r.temp)}°C` : ''}${r.signs ? ` · ${esc(r.signs)}` : ''}<br>${esc(r.product || '')} ${esc(r.dose || '')}${r.route ? ` (${esc(r.route)})` : ''}${r.safe_date ? ` · safe from ${esc(r.safe_date)}` : ''}${r.by_name ? `<br><span class="muted">By ${esc(r.by_name)}</span>` : ''}${r.note ? `<br>${esc(r.note)}` : ''}${(r.photos || []).length ? `<div class="phs" data-cph="${esc(r.id)}"></div>` : ''}</div>`).join('') : '<p class="small muted">No treatments recorded yet.</p>';
  $$('#clist [data-cph]').forEach(async b => { const r = L.find(x => x.id === b.dataset.cph); if (!r) return; const u = await photoUrls(r.photos); b.innerHTML = u.filter(Boolean).map(x => `<a href="${esc(x)}" target="_blank" rel="noopener"><img src="${esc(x)}" alt="Treatment photo"></a>`).join(''); });
  const yr = addDays(td, -365), Y = done.filter(r => r.treat_date >= yr);
  const cnt = (arr, f) => { const m = new Map(); arr.forEach(r => { const k = f(r); if (k) m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  const bars = (title, A) => { const mx = Math.max(1, ...A.map(x => x[1])); return A.length ? `<b class="small">${title}</b>` + A.slice(0, 10).map(([k, n]) => `<div class="bar"><span class="bl">${esc(k)}</span><span class="bb" style="width:${Math.round(n / mx * 45)}%"></span><span class="bn">${n}</span></div>`).join('') : ''; };
  const rep = cnt(Y, r => r.tag ? r.tag + ' · ' + (r.owner || '') : null).filter(x => x[1] >= 3);
  $('#ctrend').innerHTML = Y.length ? `<p class="small">${Y.length} treatments on ${new Set(Y.map(r => (r.owner || '') + r.tag)).size} animals in the last 12 months.</p>${bars('By problem', cnt(Y, r => r.condition))}${bars('By month', cnt(Y, r => String(r.treat_date).slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0])))}${bars('By brand', cnt(Y, r => r.owner))}${bars('Medicines used', cnt(Y, r => r.product))}${rep.length ? bars('Animals treated 3 or more times', rep) : ''}` : '<p class="small muted">Trends show once treatments are recorded.</p>'; }
$('#cattle').addEventListener('click', e => { const b = e.target.closest('[data-cdo],[data-cskip],[data-ctag]'); if (!b) return; e.preventDefault();
  if (b.dataset.cdo) { const r = rows.cattle_treat.find(x => x.id === b.dataset.cdo); if (r) cDoPlanned(r); }
  else if (b.dataset.cskip) { if (confirmOnce(b, 'Tap again to cancel it')) queue('cattle_treat', 'delete', { id: b.dataset.cskip }); }
  else if (b.dataset.ctag) { $('#cq').value = b.dataset.ctag; drawCattle(); } });

/* Cattle Doctor photo diagnosis (same Claude set-up as Tree Doctor) */
const KD = { blob: null, answer: null };
async function kPhoto(fl) { if (!fl) return; KD.blob = await shrink(fl); KD.answer = null; $('#kprev').innerHTML = `<img src="${URL.createObjectURL(KD.blob)}" alt="Photo of the animal">`; $('#kask').hidden = false; $('#kans').innerHTML = ''; $('#kuse').hidden = true; }
$('#kcam').onchange = e => { kPhoto(e.target.files[0]); e.target.value = ''; };
$('#kgal').onchange = e => { kPhoto(e.target.files[0]); e.target.value = ''; };
$('#khere').onclick = async () => { if (!KD.blob) return; const box = $('#kans'), btn = $('#khere');
  if (!navigator.onLine) { box.innerHTML = '<p class="small">No signal. Try again when you have signal.</p>'; return; }
  const stop = busyStart(box, btn);
  const note = $('#knote').value.trim();
  const sp = SPECIES[SP], cat = SP === 'cattle';
  const prompt = `Farm Doctor, livestock: ${sp[1].toLowerCase()} on a farm at Oliviershoek near Bergville, KwaZulu-Natal, South Africa (summer rainfall, ticks common; tick-borne diseases occur). It is ${MONTHS[new Date().getMonth()]}. The photo shows one of our ${sp[1].toLowerCase()}.${note ? ' What we noticed: ' + note + '.' : ''} Tell me whether anything is actually wrong; if the animal looks healthy, say so plainly. If something is wrong, give the most likely problem, how sure you are, what else it could be, how urgent it is, and what to do.` + (cat ? ` Our medicine kit: Maxitet LA and Maxitet 10% (oxytetracycline, 1 ml per 10 kg), Rednil (diminazene, 1 ml per 20 kg, max 57 ml), Duplocillin, steroid-free eye ointment or tetracycline eye powder, anti-inflammatory from the vet, vitamin B-complex, tick pour-on, wound spray. Say which of these fits and when to call the vet.` : ` Only suggest medicines registered in South Africa for ${sp[1].toLowerCase()}; many cattle products are not safe for other animals. Say when to call the vet.`) + ' If it could be a notifiable disease (such as foot-and-mouth, African swine fever, lumpy skin, anthrax or equine diseases like African horse sickness), say to call the state vet and not move animals.';
  try { const img = await b64blob(KD.blob); const { data: id, error } = await sb.rpc('doctor_ask', { p_farm: FARM.cur, p_img: img, p_part: 'cattle', p_prompt: prompt });
    if (error) throw new Error(error.message.replace(/^.*?:\s*/, ''));
    const t0 = Date.now(); let r; while (Date.now() - t0 < 150000) { await new Promise(z => setTimeout(z, 3000)); const q = await sb.rpc('doctor_result', { p_id: id }); r = q.data; if (r && r.status !== 'pending') break; }
    if (!r || r.status === 'pending') throw new Error('No answer yet. Try again in a minute.'); if (r.status === 'error') throw new Error(r.answer || 'Something went wrong.');
    stop(); KD.answer = r.answer; box.innerHTML = `<div class="prob" style="border-color:#00727a"><b>Farm Doctor says</b><div class="small" style="margin-top:4px">${mdLite(r.answer)}</div><div class="small muted" style="margin-top:6px">AI diagnosis from a photo: check with your vet before treating, especially if the animal is very sick.</div></div>`; $('#kuse').hidden = false;
  } catch (e) { stop(); box.innerHTML = `<p class="small" style="color:#b42318">${esc(e.message)}</p>`; } };
$('#kuse').onclick = async () => { cInit(); if (KD.blob) { const k = 'local:' + uuid(); await idb.put(k, KD.blob); urlCache.set('photos' + k, URL.createObjectURL(KD.blob)); cPhotos.push(k); $('#cphprev').innerHTML = cPhotos.map(x => `<img src="${urlCache.get('photos' + x)}" alt="Photo">`).join(''); }
  CF.signs.value = $('#knote').value.trim(); if (KD.answer) CF.note.value = 'Farm Doctor: ' + KD.answer.replace(/\s+/g, ' ').slice(0, 300);
  KD.blob = null; $('#kprev').innerHTML = ''; $('#kask').hidden = true; $('#knote').value = ''; CF.tag.focus(); CF.scrollIntoView({ behavior: 'smooth' }); };
/* field log trends */
function drawOTrend() { const el = $('#otrend'); if (!el) return; const L = rows.obs || []; if (!L.length) { el.innerHTML = '<p class="small muted">Trends show once problems are logged.</p>'; return; }
  const cnt = (arr, f) => { const m = new Map(); arr.forEach(r => [].concat(f(r) || []).forEach(k => m.set(k, (m.get(k) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]); };
  const bars = (title, A) => { const mx = Math.max(1, ...A.map(x => x[1])); return A.length ? `<b class="small">${title}</b>` + A.slice(0, 12).map(([k, n]) => `<div class="bar"><span class="bl">${esc(k)}</span><span class="bb" style="width:${Math.round(n / mx * 45)}%"></span><span class="bn">${n}</span></div>`).join('') : ''; };
  const blk = o => { const t = o.tree ? byId.get(o.tree) : T.find(x => x.o + '-R' + pad(x.r) === o.row_id); return t ? `${t.o} block ${t.b}` : null; };
  const open = L.filter(o => o.status !== 'done').length, rep = cnt(L.filter(o => o.tree), o => o.tree).filter(x => x[1] >= 2);
  el.innerHTML = `<p class="small">${L.length} problems logged: ${open} open, ${L.length - open} resolved.</p>${bars('By type', cnt(L, o => (o.cats || []).length ? o.cats : ['Other']))}${FARM.cur === 'draken' ? bars('By block', cnt(L, blk)) : ''}${bars('By month', cnt(L, o => String(o.obs_date).slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0])))}${rep.length ? bars('Trees with repeat problems', rep) : ''}`; }

/* ---------- Tree Doctor: this month's jobs, photo diagnosis via Claude, common problems ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DR = { m: new Date().getMonth() + 1, blob: null, key: null, part: 'all' };
function drawDoctor() { const D2 = window.DOCTOR; if (!D2) return; const m = D2.months[DR.m], now = new Date().getMonth() + 1;
  $('#dmonth').innerHTML = `<div style="display:flex;align-items:center;gap:8px;justify-content:space-between"><button class="btn alt sm" data-dm="-1" aria-label="Previous month">‹</button><div style="text-align:center"><b>${MONTHS[DR.m - 1]}${DR.m === now ? ' (this month)' : ''}</b><div class="small">${esc(m.stage)}</div></div><button class="btn alt sm" data-dm="1" aria-label="Next month">›</button></div>
    <p class="small muted" style="margin:6px 0">${esc(m.see)}</p><b>Do now</b><ul class="dm-list small">${m.doNow.map(x => `<li>${esc(x)}</li>`).join('')}</ul><b>Watch for</b><ul class="dm-list small">${m.watch.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <a class="small" href="#" data-dgo="feed">Open Sprays &amp; fert. →</a>`;
  const parts = [['all', 'All'], ['leaf', 'Leaves'], ['nut', 'Nuts'], ['shoot', 'Shoots'], ['trunk', 'Trunk'], ['bug', 'Bugs']];
  $('#dparts').innerHTML = parts.map(([k, v]) => `<button data-dp="${k}" aria-pressed="${DR.part === k}">${v}</button>`).join('');
  $('#dlist').innerHTML = probCards(D2.problems.filter(p => DR.part === 'all' || p.part.includes(DR.part))); }
const probCards = L => L.map(p => `<div class="prob"><h4>${esc(p.name)}</h4><div class="small"><b>Looks like:</b> ${esc(p.look)}</div><div class="small"><b>Why:</b> ${esc(p.why)}</div><div class="small"><b>What to do:</b> ${esc(p.fix)}</div><a class="small" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(p.q)}" target="_blank" rel="noopener">Show example pictures of this problem (opens Google Images) →</a></div>`).join('');
$('#doctor').addEventListener('click', e => { const b = e.target.closest('[data-dm],[data-dp],[data-dgo]'); if (!b) return; e.preventDefault();
  if (b.dataset.dm) { DR.m = ((DR.m - 1 + +b.dataset.dm + 12) % 12) + 1; drawDoctor(); }
  else if (b.dataset.dp) { DR.part = b.dataset.dp; drawDoctor(); } else show(b.dataset.dgo); });
async function drPhoto(fl) { if (!fl) return; const b = await shrink(fl); DR.blob = b; DR.key = null; DR.answer = null; $('#dans').innerHTML = ''; $('#dprev').innerHTML = `<img src="${URL.createObjectURL(b)}" alt="Photo to diagnose">`; $('#dask').hidden = false; $('#dmsg').textContent = ''; drMatch(); }
$('#dcam').onchange = e => { drPhoto(e.target.files[0]); e.target.value = ''; };
$('#dgal').onchange = e => { drPhoto(e.target.files[0]); e.target.value = ''; };
function drMatch() { const part = $('#dpart').value, L = window.DOCTOR.problems.filter(p => p.part.includes(part === 'tree' ? 'leaf' : part));
  $('#dmatch').innerHTML = L.length ? `<details style="margin-top:10px"><summary class="small"><b>Compare it yourself with ${L.length} common problems for ${esc($('#dpart').selectedOptions[0].textContent.toLowerCase())}</b> (tap to open)</summary><p class="small">Not every spot or mark is a problem. If none of these fit and the tree is growing well, it's most likely healthy.</p>${probCards(L)}</details>` : ''; }
$('#dpart').onchange = drMatch;
function drPrompt() { const m = window.DOCTOR.months[new Date().getMonth() + 1]; const part = $('#dpart').selectedOptions[0].textContent.toLowerCase(), note = $('#dnote').value.trim();
  if (SEC === 'planting') { const cr = CROPS[CROP][1].toLowerCase(); return `Farm Doctor, crops: ${cr} on a farm at Oliviershoek near Bergville, KwaZulu-Natal, South Africa (summer rainfall, about 1,200 m altitude). It is ${MONTHS[new Date().getMonth()]}. The photo shows ${part} of our ${cr}.${note ? ' What I noticed: ' + note + '.' : ''} Please tell me whether anything is actually wrong. It may well be healthy or normal for its growth stage; if so, say so plainly and don't invent a problem. If something is wrong, say what it most likely is (pest, disease, nutrient shortage, weed, herbicide damage or something else), how sure you are and what else it could be, how serious it is, and exactly what I should do. If a spray is needed, name products registered for ${cr} in South Africa and say to check the label and my agronomist.`; }
  return `Tree Doctor (Draken Farming pecan orchard, Oliviershoek near Bergville, KwaZulu-Natal, South Africa; summer rainfall, about 1,200 m altitude). It is ${MONTHS[new Date().getMonth()]}, ${m.stage.toLowerCase()}. The photo shows ${part} of a pecan tree.${note ? ' What I noticed: ' + note + '.' : ''} Please tell me whether anything is actually wrong. It may well be healthy or normal for this stage; if so, say so plainly and don't invent a problem. If something is wrong, say what it most likely is (pest, disease, nutrient problem or something else), how sure you are and what else it could be, how serious it is, and exactly what I should do about it. If a spray is needed, name products registered for pecans in South Africa and the rate, and say what to check with my agronomist.`; }

function busyStart(box, btn) { const t0 = Date.now(), old = btn.innerHTML; const msgs = ['Looking at the photo…', 'Checking for pests and diseases…', 'Comparing with this time of year…', 'Writing the advice…'];
  const tick = () => { const s2 = Math.floor((Date.now() - t0) / 1000); btn.innerHTML = `<span class="spin"></span> Diagnosing… ${s2} s`;
    box.innerHTML = `<div class="busy"><span class="spin big"></span><div><b>${msgs[Math.min(msgs.length - 1, Math.floor(s2 / 8))]}</b><div class="small muted">${s2} seconds so far · usually 10–30 seconds. You can leave this page open.</div></div></div>`; };
  tick(); const id = setInterval(tick, 1000); btn.disabled = true; return () => { clearInterval(id); btn.innerHTML = old; btn.disabled = false; }; }
const b64blob = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b); });
const mdLite = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#+\s*(.+)$/gm, '<b>$1</b>').replace(/^\s*[-*]\s+/gm, '• ').replace(/\n/g, '<br>');
$('#dhere').onclick = async () => { if (!DR.blob) return; const box = $('#dans'), btn = $('#dhere');
  if (!navigator.onLine) { box.innerHTML = '<p class="small">No signal. Log it in the field log now and diagnose it later, or try again when you have signal.</p>'; return; }
  const stop = busyStart(box, btn);
  try { const img = await b64blob(DR.blob); const { data: id, error } = await sb.rpc('doctor_ask', { p_farm: FARM.cur, p_img: img, p_part: $('#dpart').value, p_prompt: drPrompt() });
    if (error) throw new Error(/does not exist|schema cache|PGRST20/.test(error.message + (error.code || '')) ? 'The Tree Doctor isn\'t switched on yet: the database step (doctor.sql) still has to be run.' : error.message.replace(/^.*?:\s*/, ''));
    const t0 = Date.now(); let r;
    while (Date.now() - t0 < 150000) { await new Promise(z => setTimeout(z, 3000)); const q = await sb.rpc('doctor_result', { p_id: id }); r = q.data; if (r && r.status !== 'pending') break; }
    if (!r || r.status === 'pending') throw new Error('No answer yet. Try again in a minute.');
    if (r.status === 'error') throw new Error(r.answer || 'Something went wrong.');
    stop(); DR.answer = r.answer; box.innerHTML = `<div class="prob" style="border-color:#00727a"><b>Farm Doctor says</b><div class="small" style="margin-top:4px">${mdLite(r.answer)}</div><div class="small muted" style="margin-top:6px">AI diagnosis from the photo: check with Shortlands or your vet before spraying or treating.</div></div>`;
  } catch (e) { stop(); box.innerHTML = `<p class="small" style="color:#b42318">${esc(e.message)}</p>`; } };
$('#dclaude').onclick = async () => { if (!DR.blob) return; const text = drPrompt(), file = new File([DR.blob], 'tree-doctor.jpg', { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text, title: 'Tree Doctor' }); $('#dmsg').textContent = 'In the share list, pick the Claude app. The question goes with the photo. If it doesn\'t appear in the message box, paste it (it\'s also copied).'; try { await navigator.clipboard.writeText(text); } catch (_) {} return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); } catch (_) {} const a = document.createElement('a'); a.href = URL.createObjectURL(DR.blob); a.download = 'tree-doctor.jpg'; a.click();
  $('#dmsg').innerHTML = 'The photo has been saved and the question copied. <a href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude</a>, add the photo, paste the question and send.'; };
$('#dlog').onclick = async () => { if (!DR.blob) return; const k = 'local:' + uuid(); await idb.put(k, DR.blob); urlCache.set('photos' + k, URL.createObjectURL(DR.blob)); pendingPhotos.push(k); drawPrev();
  const f = $('#of'); const part = $('#dpart').selectedOptions[0].textContent.toLowerCase(); f.note.value = `Tree Doctor: ${part}${$('#dnote').value.trim() ? ' – ' + $('#dnote').value.trim() : ''}${DR.answer ? '\n\nDiagnosis: ' + DR.answer.slice(0, 1500) : ''}`; DR.answer = null; $('#dans').innerHTML = '';
  DR.blob = null; $('#dprev').innerHTML = ''; $('#dask').hidden = true; $('#dnote').value = ''; show('obs'); toast('Photo added. Pick the tree or row, then Save.'); };
drawDoctor();



/* ---------- Farm Doctor: pecan trees or livestock (cattle, horses, sheep, goats, pigs) ---------- */
const SPECIES = { cattle: ['🐄', 'Cattle', 'cattle'], horses: ['🐴', 'Horses', 'horse'], sheep: ['🐑', 'Sheep', 'sheep'], goats: ['🐐', 'Goats', 'goat'], pigs: ['🐖', 'Pigs', 'pig'] };
let SP = store.get('species', 'cattle'); if (!SPECIES[SP]) SP = 'cattle';
function setSpecies(k) { SP = SPECIES[k] ? k : 'cattle'; store.set('species', SP); const [ic, nm] = SPECIES[SP];
  document.body.classList.toggle('notcattle', SP !== 'cattle'); $('#lvsub').textContent = `${ic} Livestock · ${nm}`;
  $('#kph').textContent = `Something wrong with ${SP === 'cattle' ? 'an animal' : 'a ' + SPECIES[SP][2]}? Take a photo`;
  $('#lvnote').textContent = SP === 'cattle' ? '' : `Treatment records and the medicine guide are set up for cattle so far. For ${nm.toLowerCase()} you can already get a photo diagnosis; post ideas below for what the ${nm.toLowerCase()} page should keep track of.`; }
const goPanel = id => setTimeout(() => { const el = $(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 150);
function openTreeDoc() { show('doctor'); goPanel('#dpanel'); }
function openLiveDoc(k) { setSpecies(k); show('cattle'); goPanel('#kpanel'); }
function speciesChooser() { sheet('Which animals?', Object.entries(SPECIES).map(([k, v]) => [v[0], v[1], () => openLiveDoc(k)]), true); }
function doctorChooser() { sheet('Farm Doctor', [['🌳', 'Pecan nut trees', openTreeDoc], ['🐄', 'Livestock (cattle, horses, sheep, goats, pigs)', speciesChooser]], true); }
document.addEventListener('click', e => { if (e.target.closest('[data-fdchange]')) doctorChooser(); });
setSpecies(SP);


/* ---------- sections: the app opens on "What would you like to look at?" ---------- */
const CROPS = { maize: ['🌽', 'Maize'], sugarbeans: ['🫘', 'Sugar beans'], soya: ['🌱', 'Soya beans'], wheat: ['🌾', 'Wheat'] };
let SEC = store.get('sec', 'pecans'), CROP = store.get('crop', 'maize'); if (!CROPS[CROP]) CROP = 'maize';
function applySec() { const b = document.body; b.classList.toggle('sec-pecans', SEC === 'pecans'); b.classList.toggle('sec-live', SEC === 'livestock'); b.classList.toggle('sec-plant', SEC === 'planting');
  const sb2 = $('#secbar'), sp = SPECIES[SP], cr = CROPS[CROP];
  sb2.innerHTML = (SEC === 'livestock' ? ic(SP, 'sbi') + `Livestock · ${sp[1]}` : SEC === 'planting' ? ic(CROP, 'sbi') + `Planting · ${cr[1]}` : ic('pecan', 'sbi') + 'Pecan nuts') + '<span class="sbc">Change</span>';
  drawNav();
  $('#dsub').textContent = SEC === 'planting' ? `${cr[0]} Planting · ${cr[1]}` : '🌳 Pecan nut trees'; $('#plsub').textContent = `${cr[0]} ${cr[1]}`;
  const dp = $('#dpart'); dp.innerHTML = SEC === 'planting' ? '<option value="leaf">Leaves</option><option value="stem">The stem or stalk</option><option value="head">Cob, pod or ear</option><option value="root">Roots</option><option value="plant">The whole plant or land</option><option value="bug">A bug or insect</option>'
    : '<option value="leaf">A leaf or leaves</option><option value="nut">A nut / shuck</option><option value="shoot">A shoot or branch tip</option><option value="trunk">The trunk or a branch</option><option value="bug">A bug or insect</option><option value="tree">The whole tree</option>';
  navMark(($('.view.on') || {}).id || 'home'); }
let NAVMODE = 'home';
function setSec(k) { SEC = k; NAVMODE = 'sec'; store.set('sec', k); applySec(); }
function goPecans() { setSec('pecans'); show(FARM.cur === 'draken' ? 'map' : 'obs'); }
function goLive(k) { setSpecies(k); setSec('livestock'); show('cattle'); goPanel('#kpanel'); }
function goPlant(k) { CROP = CROPS[k] ? k : 'maize'; store.set('crop', CROP); setSec('planting'); show('plant'); drawIdeas($('#pidea'), 'planting'); }
function cropChooser() { sheet('Which crop?', Object.entries(CROPS).map(([k, v]) => [v[0], v[1], () => goPlant(k)]), true); }
function homeChooser() { show('home'); drawHome(''); }
speciesChooser = function () { sheet('Which animals?', Object.entries(SPECIES).map(([k, v]) => [v[0], v[1], () => goLive(k)]), true); };
doctorChooser = function () { sheet('Farm Doctor: what do you want to diagnose?', [['🌳', 'Pecan nut trees', () => { setSec('pecans'); openTreeDoc(); }], ['🐄', 'Livestock (cattle, horses, sheep, goats, pigs)', speciesChooser], ['🌽', 'Crops (maize, sugar beans, soya, wheat)', () => sheet('Which crop?', Object.entries(CROPS).map(([k, v]) => [v[0], v[1], () => { CROP = k; store.set('crop', k); setSec('planting'); show('doctor'); goPanel('#dpanel'); }]), true)]], true); };
/* home: step 1 = what are you working on; step 2 = which animals / which crop */
let HSTEP = '';
function drawHome(step) { HSTEP = step || ''; const el = $('#homep'); if (!el) return;
  const fname = FARM.ok && FARM.list ? ((FARM.list.find(f => f.id === FARM.cur) || {}).name || '') : '';
  const tile = (k, pic, t, sub, cls) => `<button class="htile ${cls || ''}" data-h="${k}"><span class="hpic">${ic(pic, 'pic')}</span><span class="htx"><b>${t}</b>${sub ? `<span>${sub}</span>` : ''}</span>${ic('i_next', 'chev')}</button>`;
  const sm = (k, pic, t) => `<button class="hsq" data-h="${k}"><span class="hpic">${ic(pic, 'pic')}</span><b>${t}</b></button>`;
  let h;
  if (HSTEP === 'live') h = `<button class="hback" data-h="back">${ic('i_back', 'ico')}Back</button><h2>Which animals?</h2><div class="hsqs">${Object.entries(SPECIES).map(([k, v]) => sm('sp:' + k, k, v[1])).join('')}</div>`;
  else if (HSTEP === 'plant') h = `<button class="hback" data-h="back">${ic('i_back', 'ico')}Back</button><h2>Which crop?</h2><div class="hsqs">${Object.entries(CROPS).map(([k, v]) => sm('cr:' + k, k, v[1])).join('')}</div>`;
  else h = `<p class="hfarm">${['Good morning', 'Good afternoon', 'Good evening'][new Date().getHours() < 12 ? 0 : new Date().getHours() < 17 ? 1 : 2]}</p><h2>What are you working on?</h2><div class="htiles">
    ${tile('pecans', 'pecan', 'Pecan nuts', 'Orchard map, Farm Doctor, sprays, probes and irrigation')}
    ${tile('live', 'livestock', 'Livestock', 'Cattle, horses, sheep, goats and pigs')}
    ${tile('plant', 'planting', 'Planting', 'Maize, sugar beans, soya beans and wheat')}</div>
    <p class="small muted" style="margin-top:28px;font-size:11px">Pictures: game-icons.net (CC BY 3.0), Material Design Icons, Phosphor Icons.</p>`;
  el.innerHTML = h; }
$('#home').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (!b) return; const k = b.dataset.h;
  if (k === 'back') drawHome(''); else if (k === 'pecans') goPecans(); else if (k === 'live' || k === 'plant') { drawHome(k); scrollTo(0, 0); }
  else if (k.startsWith('sp:')) goLive(k.slice(3)); else if (k.startsWith('cr:')) goPlant(k.slice(3)); else if (k.startsWith('go:')) show(k.slice(3)); });
speciesChooser = function () { show('home'); drawHome('live'); };
cropChooser = function () { show('home'); drawHome('plant'); };
$('#homeb').onclick = homeChooser; $('#secbar').onclick = homeChooser;
document.addEventListener('click', e => { const b = e.target.closest('[data-secchange]'); if (b) cropChooser(); });

/* ---------- bottom navigation (owners see everything; foremen see the day-to-day pages) ---------- */
const isOwner = () => FARM.ok ? myRole(FARM.cur) === 'owner' : !!V.member;
const NAVMAP = { map: 'map', doctor: 'doctor', cattle: 'doctor', feed: 'feed' };
function navMark(v) { const bs = [...$$('#bnr [data-nav]')]; bs.forEach(b => b.removeAttribute('aria-current')); const b = bs.find(x => (x.dataset.views || '').split(' ').includes(v)); if (b) { b.setAttribute('aria-current', 'page'); const r = $('#bnr'); if (r && (b.offsetLeft < r.scrollLeft || b.offsetLeft + b.offsetWidth > r.scrollLeft + r.clientWidth)) r.scrollTo({ left: b.offsetLeft - 60, behavior: 'smooth' }); } navFade();
  $$('.dsw [data-v2]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v2 === v)); }
function navUI() { try { applySec(); } catch (_) {}
  hdrFix(); }
function hdrFix() { const h = $('header'), sb3 = $('#secbar'); if (h && h.offsetHeight) document.documentElement.style.setProperty('--hdr', (h.offsetHeight + (sb3 ? sb3.offsetHeight : 0)) + 'px'); }
function sheet(title, items, list) { $('#bsh').textContent = title; const g = $('#bsg'); g.classList.toggle('list', !!list);
  g.innerHTML = items.map((it, i) => `<button data-bi="${i}"><span class="ni">${it[0]}</span><span>${esc(it[1])}</span></button>`).join(''); g._items = items; $('#bsheet').hidden = false; }
const sheetClose = () => { $('#bsheet').hidden = true; };
$('#bsx').onclick = sheetClose; $('#bsheet').addEventListener('click', e => { if (e.target.id === 'bsheet') sheetClose(); const b = e.target.closest('[data-bi]'); if (b) { const it = $('#bsg')._items[+b.dataset.bi]; sheetClose(); it[2](); } });
function moreItems() { const dk = FARM.cur === 'draken', own = isOwner(), L = [];
  if (SEC === 'pecans') { L.push(['📝', 'Field log', () => show('obs')]); if (dk) L.push(['🗺️', 'Map', () => show('map')]);
    L.push(['🩺', 'Farm Doctor', openTreeDoc], ['💧', 'Sprays & fert.', () => show('feed')]);
    if (dk) L.push(['📡', 'Probes', () => show('probes')], ['🚿', 'Irrigation', () => show('blocks')]);
    if (dk && own) L.push(['🍃', 'Leaf sap', () => show('leaf')], ['🟫', 'Soil', () => show('soil')]); }
  else if (SEC === 'livestock') { L.push(['🩺', 'Farm Doctor', () => { show('cattle'); goPanel('#kpanel'); }]); if (SP === 'cattle') L.push(['💉', 'Treat an animal', () => { show('cattle'); goPanel('#ctf'); }], ['📋', 'Records', () => { show('cattle'); goPanel('#clist'); }], ['📈', 'Trends', () => { show('cattle'); goPanel('#ctrend'); }]);
    L.push(['🔁', 'Other animals', speciesChooser]); }
  else { L.push(['🌽', 'Planting', () => show('plant')], ['🩺', 'Farm Doctor', () => { show('doctor'); goPanel('#dpanel'); }], ['🔁', 'Other crop', cropChooser]); }
  L.push(['🏠', 'Home: pecans, livestock or planting', homeChooser], ['🌧️', 'Rainfall', () => show('rain')], ['📄', 'Documents', () => show('files')]);
  if (dk && CK.can) L.push(['⏱️', 'Clock in', () => show('clock')]);
  if (dk && V.member) L.push(['💰', 'Wages', () => show('wages')], ['🔒', 'Private', () => show('vault')]);
  L.push(['🏡', 'Farms & sharing', () => show('farms')], ['👤', 'Account / sign out', () => { $('#acct').hidden = false; scrollTo(0, 0); }]);
  return L; }
function addItems() { const dk = FARM.cur === 'draken', L = [];
  if (SEC === 'pecans') {
    L.push(['🩺', 'Photo of a tree problem: diagnose it', openTreeDoc]);
    L.push(['📝', 'Log a tree problem', () => { show('obs'); setTimeout(() => $('#of').scrollIntoView({ behavior: 'smooth' }), 100); }]);
    if (dk) L.push(['🚜', 'Spray tank done', () => { show('feed'); setTimeout(() => ($('#plans') || $('#af')).scrollIntoView({ behavior: 'smooth' }), 150); }]);
    L.push(['💧', 'Log a spray or fertiliser', () => { show('feed'); setTimeout(() => $('#af').scrollIntoView({ behavior: 'smooth' }), 150); }]); }
  else if (SEC === 'livestock') {
    L.push(['🩺', `Photo of a sick ${SPECIES[SP][2]}: diagnose it`, () => { show('cattle'); goPanel('#kpanel'); }]);
    if (SP === 'cattle') L.push(['💉', 'Treat an animal (treatment record)', () => { show('cattle'); goPanel('#ctf'); }]); }
  else L.push(['🩺', `Photo of a ${CROPS[CROP][1].toLowerCase()} problem: diagnose it`, () => { show('doctor'); goPanel('#dpanel'); }], ['💡', 'An idea for the planting pages', () => { show('plant'); drawIdeas($('#pidea'), 'planting'); }]);
  L.push(['🌧️', 'Record rain', () => show('rain')]);
  if (dk && CK.can) L.push(['⏱️', 'Clock workers in or out', () => show('clock')]);
  return L; }
/* bottom bar: every option for the chosen section, scroll sideways for more */
function navItems() { const dk = FARM.cur === 'draken', own = isOwner(), L = [['home', 'i_home', 'Home', 'home', homeChooser]];
  if (NAVMODE === 'home') { L.push(['rain', 'i_rain', 'Rainfall', 'rain', () => show('rain')], ['files', 'i_docs', 'Documents', 'files', () => show('files')], ['farms', 'i_farm', 'Farms', 'farms', () => show('farms')], ['acct', 'i_user', 'Account', '', () => { $('#acct').hidden = false; scrollTo(0, 0); }]); return L; }
  if (SEC === 'pecans') {
    if (dk) L.push(['map', 'i_map', 'Map', 'map', () => show('map')]);
    if (dk && CK.can) L.push(['clock', 'i_clock', 'Clock in', 'clock', () => show('clock')]);
    if (dk && V.member) L.push(['wages', 'i_wages', 'Wages', 'wages', () => show('wages')]);
    L.push(['pdoc', 'i_doctor', 'Farm Doctor', 'doctor', openTreeDoc], ['obs', 'i_log', 'Field log', 'obs', () => show('obs')], ['feed', 'i_spray', 'Sprays', 'feed', () => show('feed')]);
    if (dk) L.push(['probes', 'i_probe', 'Probes', 'probes', () => show('probes')], ['blocks', 'i_irr', 'Irrigation', 'blocks', () => show('blocks')]);
    if (dk && own) L.push(['leaf', 'i_leaf', 'Leaf sap', 'leaf', () => show('leaf')], ['soil', 'i_soil', 'Soil', 'soil', () => show('soil')]); }
  const cw = () => { if (dk && CK.can) L.push(['clock', 'i_clock', 'Clock in', 'clock', () => show('clock')]); if (dk && V.member) L.push(['wages', 'i_wages', 'Wages', 'wages', () => show('wages')]); };
  if (SEC === 'livestock') { if (dk && CK.can) L.push(['clock', 'i_clock', 'Clock in', 'clock', () => show('clock')]); if (dk && V.member) L.push(['wages', 'i_wages', 'Wages', 'wages', () => show('wages')]); }
  if (SEC === 'pecans') { /* done above */ } else if (SEC === 'livestock') {
    L.push(['ldoc', 'i_doctor', 'Farm Doctor', 'cattle', () => { show('cattle'); goPanel('#kpanel'); }]);
    if (SP === 'cattle') L.push(['ltreat', 'i_treat', 'Treat', '', () => { show('cattle'); goPanel('#ctf'); }], ['lrec', 'i_records', 'Records', '', () => { show('cattle'); goPanel('#clist'); }], ['ltrend', 'i_trends', 'Trends', '', () => { show('cattle'); goPanel('#ctrend'); }]);
    L.push(['lswap', 'i_swap', 'Other animals', '', speciesChooser]); }
  else { L.push(['plant', 'i_plant', SPECIES && CROPS[CROP] ? CROPS[CROP][1] : 'Planting', 'plant', () => { show('plant'); drawIdeas($('#pidea'), 'planting'); }]); cw(); L.push(['cdoc', 'i_doctor', 'Farm Doctor', 'doctor', () => { show('doctor'); goPanel('#dpanel'); }], ['cswap', 'i_swap', 'Other crop', '', cropChooser]); }
  L.push(['rain', 'i_rain', 'Rainfall', 'rain', () => show('rain')], ['files', 'i_docs', 'Documents', 'files', () => show('files')]);
  if (dk && V.member) L.push(['vault', 'i_lock', 'Private', 'vault', () => show('vault')]);
  L.push(['farms', 'i_farm', 'Farms', 'farms', () => show('farms')], ['acct', 'i_user', 'Account', '', () => { $('#acct').hidden = false; scrollTo(0, 0); }]);
  return L; }
function drawNav() { const r = $('#bnr'); if (!r) return; document.body.classList.toggle('nav-home', NAVMODE === 'home'); const L = navItems(); r._items = L;
  r.innerHTML = L.map(([k, i, lb, vs], n) => `<button data-nav="${k}" data-n="${n}" data-views="${vs}">${ic(i, 'ni')}<span>${lb}</span></button>`).join('');
  navFade(); }
function navFade() { const r = $('#bnr'), n = $('#bnav'); if (!r || !n) return; n.classList.toggle('more-r', r.scrollLeft + r.clientWidth < r.scrollWidth - 4); n.classList.toggle('more-l', r.scrollLeft > 4); }
$('#bnr').addEventListener('scroll', navFade, { passive: true });
$('#bnr').addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (!b) return; const it = $('#bnr')._items[+b.dataset.n]; it[4]();
  if (!it[3]) { $$('#bnr [data-nav]').forEach(x => x.removeAttribute('aria-current')); b.setAttribute('aria-current', 'page'); } });
document.addEventListener('click', e => { const b = e.target.closest('.dsw [data-v2]'); if (b) show(b.dataset.v2); });
addEventListener('resize', navUI);
/* If the phone closed the app in the background, come back to the same page (the browser keeps this session). If you closed the app yourself, the session is gone and it opens on the home screen. */
const ss = { get: k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch (_) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };
const saveSpot = () => { const on = $('.view.on'); if (on && $('#app') && !$('#app').hidden) ss.set('spot', { v: on.id, y: scrollY, at: Date.now() }); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveSpot(); });
addEventListener('pagehide', saveSpot); setInterval(saveSpot, 15000);
setTimeout(() => { if (/^#t-/.test(location.hash)) { navUI(); return; } const sp2 = ss.get('spot');
  if (sp2 && sp2.v && Date.now() - sp2.at < 2 * 3600e3 && document.getElementById(sp2.v)) { show(sp2.v); navUI(); [400, 1200, 2500].forEach(t => setTimeout(() => { if (Math.abs(scrollY - (sp2.y || 0)) > 40 && $('.view.on') && $('.view.on').id === sp2.v) scrollTo(0, sp2.y || 0); }, t)); }
  else { show('home'); navUI(); } }, 60);

/* ---------- farms: one app, each farm private; owners share by invitation, only after the other person accepts ---------- */
const farmName = id => (FARM.list.find(f => f.id === id) || {}).name || (id === 'draken' ? 'Draken Farming' : id);
const myRole = id => (FARM.list.find(f => f.id === id) || {}).role;
function farmUI() { const sel = $('#farmsel'), nm = farmName(FARM.cur);
  $('#farmname').textContent = nm; document.title = nm + ' App';
  if (FARM.ok && FARM.list.length) { sel.innerHTML = FARM.list.map(f => `<option value="${esc(f.id)}" ${f.id === FARM.cur ? 'selected' : ''}>${esc(f.name)}${f.role === 'guest' ? ' (shared with you)' : f.role === 'viewer' ? ' (view only)' : ''}</option>`).join('') + '<option value="__farms">⚙ Farms &amp; sharing…</option>'; sel.hidden = false; $('#farmname').hidden = true; }
  else { sel.hidden = true; $('#farmname').hidden = false; }
  document.body.classList.toggle('nodk', FARM.cur !== 'draken'); try { navUI(); } catch (_) {}
  const on = $('.view.on'); if (FARM.cur !== 'draken' && on && DK_ONLY.includes(on.id)) show('obs'); }
async function loadFarms() { if (!user || !navigator.onLine) { farmUI(); checkLock(); return; } const me = user.email.toLowerCase();
  const m = await sb.from('farm_members').select('farm_id,email,role');
  if (m.error) { if (/42P01|PGRST205|does not exist|schema cache/.test((m.error.code || '') + ' ' + m.error.message)) { FARM.ok = false; FARM.list = []; FARM.cur = 'draken'; store.set('farmsOk', false); store.set('farm', 'draken'); } farmUI(); return; }
  const [f, iv, cc] = await Promise.all([sb.from('farms').select('id,name'), sb.from('farm_invites').select('*').eq('status', 'pending').order('created_at', { ascending: false }), sb.rpc('can_create_farm')]);
  const names = new Map((f.data || []).map(x => [x.id, x.name]));
  FARM.ok = true; FARM.mem = m.data || []; FARM.list = FARM.mem.filter(x => x.email === me).map(x => ({ id: x.farm_id, name: names.get(x.farm_id) || x.farm_id, role: x.role })).sort((a, b) => (a.id === 'draken' ? -1 : b.id === 'draken' ? 1 : a.name.localeCompare(b.name)));
  FARM.names = names; FARM.inv = (iv.data || []).filter(x => x.email === me); FARM.out = (iv.data || []).filter(x => x.email !== me); FARM.can = !!cc.data;
  FARM.cre = myRole('draken') === 'owner' ? ((await sb.from('farm_creators').select('*').order('added_at')).data || []) : [];
  store.set('farmsOk', true); store.set('farms', FARM.list);
  const want = FARM.list.find(x => x.id === FARM.cur) ? FARM.cur : ((FARM.list.find(x => x.id === 'draken') || FARM.list[0] || {}).id || 'draken');
  if (want !== FARM.cur) switchFarm(want, true); else { farmUI(); checkLock(); }
  if (!FARM.list.length) show('farms'); if ($('#farms').classList.contains('on')) drawFarms(); }
function switchFarm(id, quiet) { if (id === FARM.cur && !quiet) return; for (const t in TABLES) saveLocal(t); FARM.cur = id; store.set('farm', id);
  for (const t in TABLES) rows[t] = store.get(ckey(t), []); farmUI(); redrawAll(); checkLock(); if (!quiet) loadAll(); else loadAll(); }
$('#farmsel').onchange = e => { const v = e.target.value; if (v === '__farms') { e.target.value = FARM.cur; show('farms'); return; } switchFarm(v); };
$('#farmsbtn').onclick = () => { $('#acct').hidden = true; show('farms'); };
function drawFarms() { const el = $('#farmsp'); if (!el) return; const me = user ? user.email.toLowerCase() : '';
  if (!FARM.ok) { el.innerHTML = `<h2>Farms &amp; sharing</h2><p>More than one farm isn't switched on yet. The database step still has to be run in Supabase. Until then everything here is Draken Farming.</p>
    <ol class="small"><li><button class="btn" id="fsqlcopy">Copy the setup text</button></li><li><a class="btn alt" href="https://supabase.com/dashboard/project/avjaktfhboedogehztux/sql/new" target="_blank" rel="noopener">Open the Supabase SQL editor</a></li><li>Press and hold in the empty box, tap <b>Paste</b>, then tap <b>Run</b> (confirm the warning if one pops up).</li><li>Come back here and pull down to refresh.</li></ol><p class="small" id="fmsg" role="status"></p>`;
    $('#fsqlcopy').onclick = async () => { try { const t = await (await fetch('supabase/farms.sql?v=' + Date.now(), { cache: 'no-store' })).text(); await navigator.clipboard.writeText(t); $('#fmsg').textContent = 'Copied. Now open the SQL editor and paste.'; } catch (e) { $('#fmsg').textContent = 'Could not copy on this phone: ' + e.message; } }; return; }
  const roleTxt = r => r === 'owner' ? 'owner' : r === 'member' ? 'works on this farm' : r === 'viewer' ? 'view only (demo)' : 'shared with you';
  const inv = FARM.inv.length ? `<div class="fcard" style="border-color:#1a73e8"><h3>Invitations for you</h3>${FARM.inv.map(i => `<div style="margin:6px 0"><b>${esc((FARM.names && FARM.names.get(i.farm_id)) || i.farm_id)}</b> · from ${esc(i.invited_by)} · ${i.role === 'member' ? 'to work on the farm' : 'to see the farm'}<br><button class="btn sm" data-fans="${i.id}" data-ok="1">Accept</button> <button class="btn alt sm" data-fans="${i.id}" data-ok="0">Decline</button></div>`).join('')}</div>` : '';
  const farms = FARM.list.map(f => { const own = f.role === 'owner', ppl = FARM.mem.filter(x => x.farm_id === f.id), pend = FARM.out.filter(x => x.farm_id === f.id), lk = !!store.get('flock_' + f.id, '');
    return `<div class="fcard"><h3>${esc(f.name)} ${f.id === FARM.cur ? '<span class="pend">open now</span>' : `<button class="btn sm" data-fopen="${esc(f.id)}">Open</button>`}</h3><div class="small muted">You: ${roleTxt(f.role)}</div>
      ${own ? `<div class="small" style="margin-top:6px"><b>People who can open it</b>${ppl.map(x => `<div>${esc(x.email)} · ${roleTxt(x.role).replace('shared with you', 'family (shared)')}${x.email !== me && x.role !== 'owner' ? ` <button class="btn alt sm" data-frole="${esc(f.id)}" data-em="${esc(x.email)}" data-to="${x.role === 'viewer' ? 'guest' : 'viewer'}">${x.role === 'viewer' ? 'Let them add' : 'Make view only'}</button>` : ''}${x.email !== me ? ` <button class="btn alt sm" data-frm="${esc(f.id)}" data-em="${esc(x.email)}">Remove</button>` : ''}</div>`).join('')}
        ${pend.length ? `<b>Waiting for them to accept</b>${pend.map(x => `<div>${esc(x.email)} · ${x.role === 'member' ? 'works on this farm' : x.role === 'viewer' ? 'view only (demo)' : 'family, can add'} <button class="btn alt sm" data-fcx="${x.id}">Cancel</button></div>`).join('')}` : ''}</div>
        <form class="f" data-fshare="${esc(f.id)}" style="margin-top:6px"><label>Share this farm with (email)<input type="email" name="em" required></label>
          <label>As<select name="role"><option value="viewer">Family, view only (demo): can look, can't change anything</option><option value="guest">Family: can see and add to this farm</option><option value="member">Works on this farm (staff)</option></select></label><button class="btn alt">Send invitation</button>
          <div class="small muted">Nothing opens for them until they accept it in their app.</div></form>
        <details class="small"><summary>Rename this farm</summary><form class="f" data-fren="${esc(f.id)}"><input name="nm" value="${esc(f.name)}" required><button class="btn alt sm">Save name</button></form></details>`
      : `<button class="btn alt sm" data-frm="${esc(f.id)}" data-em="${esc(me)}" style="margin-top:6px">Leave this farm</button>`}
      <div class="small" style="margin-top:6px">${window.PublicKeyCredential ? (lk ? `🔒 Locked with fingerprint on this phone <button class="btn alt sm" data-flk="${esc(f.id)}" data-on="0">Remove lock</button>` : `<button class="btn alt sm" data-flk="${esc(f.id)}" data-on="1">Lock this farm with fingerprint on this phone</button>`) : ''}</div></div>`; }).join('');
  const create = FARM.can ? `<div class="fcard"><h3>Start a new farm</h3><form class="f" id="fnew"><label>Farm name<input name="nm" required maxlength="60" placeholder="e.g. Du Toit Boerdery"></label><button class="btn">Create farm</button></form><div class="small muted">You become its owner. Nobody else can see it until you share it.</div></div>`
    : (FARM.list.length ? '' : `<div class="fcard"><p>You're signed in, but not on any farm yet. Ask the farm owner to share their farm with <b>${esc(me)}</b>, then accept the invitation here.</p></div>`);
  const cre = myRole('draken') === 'owner' ? `<div class="fcard"><h3>Family who may start their own farm</h3>${FARM.cre.map(c => `<div class="small">${esc(c.email)} <button class="btn alt sm" data-fcre="${esc(c.email)}" data-on="0">Remove</button></div>`).join('') || '<div class="small muted">Nobody yet.</div>'}
    <form class="f" id="fcre" style="margin-top:6px"><label>Email<input type="email" name="em" required></label><button class="btn alt">Allow</button></form></div>` : '';
  el.innerHTML = `<h2>Farms &amp; sharing</h2><p class="small">Each farm is private. A farm owner can share it with someone, and it only opens for them once they accept. Updates to the app reach every farm.</p><p id="fmsg" class="small" role="status"></p>${inv}${farms}${create}${cre}
    ${myRole('draken') === 'owner' ? `<div class="fcard"><h3>🩺 Doctor key (for photo diagnosis)</h3><div class="small" id="dkst">Checking…</div>
      <form class="f" id="dkf" style="margin-top:6px"><label>Paste your Claude key here<input type="password" name="k" autocomplete="off" placeholder="sk-ant-…" required></label><button class="btn">Save key</button></form>
      <div class="small muted">Make the key at platform.claude.com → API keys → Create key → Somewhere else. It is stored safely in the database, never on the phone.</div></div>` : ''}
    <div class="fcard"><h3>Ideas for the app</h3><p class="small muted">Shared by all farms: ideas only, never a farm's own records.</p><div id="fidea"></div></div>`;
  drawIdeas($('#fidea'), null);
  if ($('#dkst')) { sb.rpc('doctor_key_ok').then(({ data, error }) => { $('#dkst').innerHTML = error ? 'The doctor setup (doctor.sql) still needs to be loaded in Supabase.' : data ? '✓ A key is saved. Paste a new one below only if you want to replace it.' : 'No key saved yet.'; }); }
  const dkf = $('#dkf'); if (dkf) dkf.onsubmit = async e => { e.preventDefault(); const { error } = await sb.rpc('doctor_set_key', { p_key: dkf.k.value }); dkf.k.value = '';
    $('#dkst').innerHTML = error ? `<span style="color:#b42318">${esc(error.message.replace(/^.*?:\s*/, ''))}</span>` : '✓ Key saved. Try Diagnose this photo now.'; }; }
async function fcall(fn, args, ok) { const msg = $('#fmsg'); if (msg) msg.textContent = 'Working…'; const { error } = await sb.rpc(fn, args); if (error) { if (msg) msg.textContent = error.message.replace(/^.*?:\s*/, ''); return false; } if (msg) msg.textContent = ok || 'Done.'; await loadFarms(); drawFarms(); return true; }
$('#farmsp').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fopen) { switchFarm(b.dataset.fopen); show('obs'); return; }
  if (b.dataset.fans) { const ok = b.dataset.ok === '1'; if (await fcall('farm_answer', { p_invite: b.dataset.fans, p_accept: ok }, ok ? 'Accepted. Pick the farm at the top.' : 'Declined.')) farmUI(); return; }
  if (b.dataset.frole) { await fcall('farm_set_role', { p_farm: b.dataset.frole, p_email: b.dataset.em, p_role: b.dataset.to }, b.dataset.to === 'viewer' ? 'Done. They can now only look.' : 'Done. They can now add things.'); return; }
  if (b.dataset.frm && confirmOnce(b, 'Tap again to confirm')) { await fcall('farm_remove', { p_farm: b.dataset.frm, p_email: b.dataset.em }, 'Removed.'); return; }
  if (b.dataset.fcx) { await fcall('farm_cancel_invite', { p_invite: b.dataset.fcx }, 'Invitation cancelled.'); return; }
  if (b.dataset.fcre) { await fcall('farm_allow_creator', { p_email: b.dataset.fcre, p_allow: false }, 'Removed.'); return; }
  if (b.dataset.flk) { const id = b.dataset.flk; if (b.dataset.on === '0') { store.set('flock_' + id, ''); drawFarms(); return; }
    try { const cr = await navigator.credentials.create({ publicKey: { challenge: rnd(32), rp: { name: 'Draken Farming App' }, user: { id: rnd(16), name: user.email, displayName: user.email }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
      store.set('flock_' + id, b64(cr.rawId)); FARM.unl[id] = true; drawFarms(); } catch (_) { $('#fmsg').textContent = 'This phone did not allow fingerprint / face unlock.'; } } });
$('#farmsp').addEventListener('submit', async e => { e.preventDefault(); const f = e.target;
  if (f.dataset.fshare) { if (await fcall('farm_invite', { p_farm: f.dataset.fshare, p_email: f.em.value.trim(), p_role: f.role.value }, `Invitation sent. ${f.em.value.trim()} must sign in and accept it.`)) f.reset(); return; }
  if (f.dataset.fren) { await fcall('farm_rename', { p_farm: f.dataset.fren, p_name: f.nm.value }, 'Name saved.'); farmUI(); return; }
  if (f.id === 'fnew') { const { data, error } = await sb.rpc('farm_create', { p_name: f.nm.value }); if (error) { $('#fmsg').textContent = error.message.replace(/^.*?:\s*/, ''); return; } await loadFarms(); switchFarm(data); show('obs'); return; }
  if (f.id === 'fcre') { if (await fcall('farm_allow_creator', { p_email: f.em.value.trim(), p_allow: true }, 'Allowed. They can now start their own farm after signing in.')) f.reset(); return; } });
/* fingerprint lock per farm, on this phone */
function checkLock() { const c = store.get('flock_' + FARM.cur, ''); const need = !!c && !FARM.unl[FARM.cur]; $('#flock').hidden = !need; if (need) { $('#flockh').textContent = farmName(FARM.cur) + ' is locked'; $('#flockmsg').textContent = ''; } }
$('#flockbio').onclick = async () => { const c = store.get('flock_' + FARM.cur, ''); try { await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: unb64(c) }], userVerification: 'required', timeout: 60000 } }); FARM.unl[FARM.cur] = true; checkLock(); } catch (_) { $('#flockmsg').textContent = 'Not unlocked. Try again or use your password.'; } };
$('#flockpw').onsubmit = async e => { e.preventDefault(); const pw = e.target.pw.value; if (!pw) return; $('#flockmsg').textContent = 'Checking…'; const { error } = await sb.auth.signInWithPassword({ email: user.email, password: pw }); if (error) { $('#flockmsg').textContent = 'Password not recognised.'; return; } e.target.reset(); FARM.unl[FARM.cur] = true; checkLock(); };
$('#flockback').onclick = () => { const o = FARM.list.find(f => f.id !== FARM.cur && (!store.get('flock_' + f.id, '') || FARM.unl[f.id])); if (o) switchFarm(o.id); else $('#flockmsg').textContent = 'No other farm to open.'; };
/* shared ideas board (all farms) */
const MODS = [['cattle', 'Cattle'], ['sprays', 'Sprays & fertiliser'], ['map', 'Map & trees'], ['wages', 'Wages & clock-in'], ['rain', 'Rain & irrigation'], ['other', 'Something else']];
async function drawIdeas(box, mod) { if (!box) return; if (!FARM.ok) { box.innerHTML = '<p class="small muted">Ideas sharing starts once farms.sql has been run in Supabase.</p>'; return; }
  const me = user ? user.email.toLowerCase() : ''; let q = sb.from('module_ideas').select('*').order('created_at', { ascending: false }).limit(200); if (mod) q = q.eq('module', mod);
  box.innerHTML = '<p class="small muted">Loading ideas…</p>'; const { data, error } = await q; if (error) { box.innerHTML = '<p class="small muted">Ideas can\'t load right now.</p>'; return; }
  const name = (FARM.list.find(f => f.role === 'owner') || {}).name || '';
  box.innerHTML = `<form class="f" data-idea="${mod || ''}">${mod ? '' : `<label>Part of the app<select name="mod">${MODS.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>`}
      <label>Your idea<textarea name="txt" rows="3" required maxlength="1500" placeholder="${mod === 'cattle' ? 'e.g. Weigh calves monthly and show growth per animal' : 'What would make the app more useful?'}"></textarea></label>
      <label>Your name<input name="who" value="${esc(store.get('ideaName', name))}" maxlength="60"></label><button class="btn alt">Post idea</button></form>
    ${(data || []).map(d => `<div class="idea"><div class="small muted">${esc(d.by_name || d.by_email)} · ${esc(String(d.created_at).slice(0, 10))}${mod ? '' : ' · ' + esc((MODS.find(m => m[0] === d.module) || [0, d.module])[1])}${d.by_email === me ? ` <button class="btn alt sm" data-idel="${d.id}">Delete</button>` : ''}</div><div>${esc(d.idea)}</div></div>`).join('') || '<p class="small muted">No ideas yet. Be the first.</p>'}`;
  box.onsubmit = async e => { e.preventDefault(); const f = e.target; const m = mod || f.mod.value; store.set('ideaName', f.who.value.trim());
    const { error } = await sb.from('module_ideas').insert({ module: m, idea: f.txt.value.trim(), by_name: f.who.value.trim() || null, by_email: me }); if (error) { alert('Not posted: ' + error.message); return; } drawIdeas(box, mod); };
  box.onclick = async e => { const b = e.target.closest('[data-idel]'); if (!b || !confirmOnce(b, 'Tap again to delete')) return; await sb.from('module_ideas').delete().eq('id', b.dataset.idel); drawIdeas(box, mod); }; }
/* sign-up */
$('#sf').onsubmit = async e => { e.preventDefault(); const f = e.target; $('#smsg').textContent = 'Creating account…';
  const { data, error } = await sb.auth.signUp({ email: f.email.value.trim(), password: f.pw.value, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) { $('#smsg').textContent = /not allowed|disabled/i.test(error.message) ? 'New accounts are switched off at the moment. Ask Dave to switch sign-ups on.' : error.message; return; }
  $('#smsg').textContent = data.session ? 'Account created. You are signed in.' : 'Account created. Check your email for the confirmation link, then sign in here.'; };

/* ---------- auth ---------- */
async function startAuth() {
  const { data } = await sb.auth.getSession();
  onSession(data.session);
  sb.auth.onAuthStateChange((ev, s) => { if (ev === 'PASSWORD_RECOVERY' || /type=recovery/.test(location.hash + location.search)) { window.__recover = 1; $('#app').hidden = true; $('#login').hidden = false; $('#lf').hidden = true; $('#npf').hidden = false; $('#lforgot').parentElement.hidden = true; return; } if (window.__recover) return; onSession(s); });
}
let started = false;
function onSession(s) {
  user = s ? s.user : null;
  $('#login').hidden = !!user || (!navigator.onLine && store.get('wasIn', false));
  $('#app').hidden = !user && !(!navigator.onLine && store.get('wasIn', false));
  if (user) { store.set('wasIn', true); $('#who').textContent = user.email; checkVault().then(() => { if (V.member && location.hash === '#wages' && !$('#wages').classList.contains('on')) show('wages'); }); checkClock(); if (!started) { started = true; initMap(); farmUI(); loadFarms().then(() => { loadAll(); realtime(); }); loadPhones(); flush(); route(); loadLeafImports(); loadSapa(); } }
  else if (!$('#app').hidden && !started) { started = true; initMap(); redrawAll(); route(); }
}
$('#lf').onsubmit = async e => { e.preventDefault(); const f = e.target; $('#lmsg').textContent = 'Signing in…';
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.pw.value });
  $('#lmsg').textContent = error ? (error.message.includes('Invalid') ? 'Email or password not recognised.' : error.message) : ''; };
$('#lforgot').onclick = async () => { const em = $('#lf').email.value.trim(); if (!em) { $('#lmsg').textContent = 'Type your email address above first, then tap "Forgot your password?" again.'; $('#lf').email.focus(); return; }
  $('#lmsg').textContent = 'Sending…'; const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
  $('#lmsg').textContent = error ? ('Could not send: ' + error.message) : 'Done. Check your email (and spam folder) for "Reset your password", tap the link in it, then choose a new password.'; };
$('#npf').onsubmit = async e => { e.preventDefault(); $('#npmsg').textContent = 'Saving…'; const { error } = await sb.auth.updateUser({ password: e.target.pw.value });
  if (error) { $('#npmsg').textContent = 'Could not save: ' + error.message; return; } $('#npmsg').textContent = 'Saved. Opening the app…'; window.__recover = 0; history.replaceState(null, '', location.pathname); setTimeout(() => location.reload(), 900); };
$('#menu').onclick = () => $('#acct').hidden = !$('#acct').hidden;
$('#out').onclick = async () => { if ((outbox.length || CK.q.length || CS.q.length) && !confirmOnce($('#out'), 'Unsent entries will be lost. Tap again')) return; await sb.auth.signOut(); store.set('wasIn', false); location.reload(); };
function confirmOnce(b, txt) { if (b.dataset.c === '1') return true; b.dataset.c = '1'; const o = b.textContent; b.textContent = txt; setTimeout(() => { b.dataset.c = ''; b.textContent = o; }, 4000); return false; }

/* ---------- tabs ---------- */
function show(v) { if (FARM.cur !== 'draken' && DK_ONLY.includes(v)) v = 'obs'; setTimeout(() => { try { navMark(v); hdrFix(); if (v === 'map' && map) map.invalidateSize(); } catch (_) {} }, 0); scrollTo(0, 0); if (v === 'farms') setTimeout(drawFarms, 0); if (v === 'doctor') setTimeout(drawDoctor, 0); document.body.classList.toggle('onhome', v === 'home'); if (v === 'home' && NAVMODE !== 'home') { NAVMODE = 'home'; setTimeout(drawNav, 0); } else if (!['home', 'rain', 'files', 'farms'].includes(v) && NAVMODE === 'home') { NAVMODE = 'sec'; setTimeout(drawNav, 0); } if (v === 'home') setTimeout(() => { drawHome(HSTEP); history.replaceState(null, '', '#home'); }, 0); if (v === 'plant') setTimeout(() => drawIdeas($('#pidea'), 'planting'), 0); if (v === 'cattle') setTimeout(() => { drawCattle(); drawIdeas($('#cidea'), 'cattle'); }, 0); if (v === 'obs') setTimeout(drawOTrend, 0); if (v === 'clock' && !CK.can) v = 'map'; if (v === 'clock') { drawClock(); loadClock(); } if ((v === 'vault' || v === 'wages') && !V.member) v = 'map'; if (v === 'wages') wagesShow(); $$('.view').forEach(s => s.classList.toggle('on', s.id === v)); if (v === 'vault') vaultShow(); else if (V.until) vLock(); $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v)); if (v === 'leaf') { setHdr(); drawLeaf(); } if (v === 'probes') loadProbes(); if (v === 'rain') loadWeather(); if (v === 'map' && map) setTimeout(() => { map.invalidateSize(); if (!window.__fitDone && map.getSize().y > 50) { window.__fitDone = 1; fitAll(); } }, 80); }
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { show(b.dataset.v); history.replaceState(null, '', '#' + b.dataset.v); } });

/* ---------- map ---------- */
let quiet = false, lastPick = 0, map, treeLayer, issueLayer, meMarker, meCircle, mode = 'cv', sel = null, sat, follow = false, watchId = null, selRing;
const markers = new Map();
function initMap() {
  const rend = L.canvas({ padding: 0.3, tolerance: 6 });
  map = L.map('lmap', { zoomControl: false, preferCanvas: true, renderer: rend, maxZoom: 21 });
  sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Imagery © Esri' }).addTo(map);
  const irr = L.layerGroup().addTo(map);
  D.main.forEach(m => L.polyline([[m[0], m[1]], [m[2], m[3]]], { color: '#8a5a2b', weight: 4, opacity: .9, interactive: false, renderer: rend }).addTo(irr));
  D.man.forEach(m => L.polyline([[m[1], m[2]], [m[3], m[4]]], { color: BC[m[0]], weight: 3, interactive: false, renderer: rend }).addTo(irr));
  for (const [k, p] of Object.entries(D.pts)) { const nm = k.startsWith('valve') ? 'Block ' + k.slice(5) + ' valve' : k; L.marker(p, { icon: L.divIcon({ className: '', html: `<span class="vlabel">${esc(nm)}</span>`, iconSize: null }), interactive: false }).addTo(irr); }
  treeLayer = L.layerGroup().addTo(map);
  T.forEach(t => { const m = L.circleMarker([t.lat, t.lon], { radius: 5, renderer: rend, weight: t.add ? 2 : 1, color: t.add ? '#000' : '#0006', fillOpacity: .95 }); m.on('click', () => pick(t, false)); m.addTo(treeLayer); markers.set(t.id, m); });
  (D.probes || []).forEach(p => { const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="probe">◆<span>B${p.block}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 800 }); m.on('click', () => probePanel(p)); m.addTo(map); });
  issueLayer = L.layerGroup().addTo(map); map.on('zoomend', issZoom);
  map.on('click', () => { if (Date.now() - lastPick < 400) return; quiet = true; follow = false; $('#gps').classList.remove('on'); sel = null; if (map.hasLayer(selRing)) map.removeLayer(selRing); delete $('#tp').dataset.probe; $('#tp').innerHTML = '<p class="muted small" style="margin:0">Map only. Tap a tree to see it, or tap <b>◎</b> to pick up the tree nearest you again.</p>'; $('#sheet').classList.add('min'); });
  selRing = L.circleMarker([0, 0], { radius: 11, color: '#ffd400', weight: 3, fill: false, interactive: false });
  map.fitBounds(L.latLngBounds(T.map(t => [t.lat, t.lon])), { padding: [20, 20] });
  map.on('zoomend', styleTrees); map.on('dragstart', () => { if (follow) { follow = false; $('#gps').classList.remove('on'); } });
  styleTrees(); drawIssues();
}
function styleTrees() { if (!map) return; const z = map.getZoom(); const r = z >= 19 ? 7 : z >= 18 ? 5 : z >= 17 ? 3.5 : 2.2;
  T.forEach(t => { const c = mode === 'blk' ? BC[t.b] : CV[t.cv].c; markers.get(t.id).setStyle({ radius: r, fillColor: c, fillOpacity: t.add ? .45 : .95 }); });
  $('#leg').innerHTML = (mode === 'blk' ? [1, 2, 3, 4, 5, 6].map(b => `<span><i style="background:${BC[b]}"></i>Block ${b}</span>`) : CV.slice(0, 3).map(c => `<span><i style="background:${c.c}"></i>${c.n}</span>`)).join('') + '<span><i style="background:none;border:2px solid #000"></i>Not in 2021 sheet</span>'; }
$('#lyr').onclick = () => { mode = mode === 'cv' ? 'blk' : 'cv'; styleTrees(); };
$('#sat').onclick = () => { if (map.hasLayer(sat)) map.removeLayer(sat); else sat.addTo(map); };
const SEVC = { high: '#ff1744', med: '#ff00d4', low: '#00e5ff' }, SEVN = { high: 'Urgent', med: 'Needs attention', low: 'Minor' }, SEVR = { high: 3, med: 2, low: 1 };
function drawIssues() { if (!issueLayer) return; issueLayer.clearLayers(); const G = new Map();
  rows.obs.filter(o => o.status !== 'done').forEach(o => { let L2 = o.tree ? [byId.get(o.tree)].filter(Boolean) : T.filter(t => t.o + '-R' + pad(t.r) === o.row_id);
    const lbl = o.tree ? null : L2[Math.floor(L2.length / 2)];
    L2.forEach(t => { const g = G.get(t.id) || { t, L: [], lab: false }; g.L.push(o); if (o.tree || t === lbl) g.lab = true; G.set(t.id, g); }); });
  G.forEach(g => { const top = g.L.reduce((a, o) => (SEVR[o.sev] || 2) > (SEVR[a.sev] || 2) ? o : a, g.L[0]), c = SEVC[top.sev] || SEVC.med;
    L.circleMarker([g.t.lat, g.t.lon], { radius: 13, color: '#ffffff', weight: 3, fill: false, interactive: false }).addTo(issueLayer);
    const m = L.circleMarker([g.t.lat, g.t.lon], { radius: 10, color: c, weight: 4, fillColor: c, fillOpacity: 0.45 }).addTo(issueLayer);
    m.on('click', () => pick(g.t, false));
    if (g.lab) { const txt = [...new Set(g.L.flatMap(o => (o.cats || []).length ? o.cats : ['Problem']))].join(', '); const nt = (g.L.find(o => o.note) || {}).note || '';
      m.bindTooltip(`<b>${esc(txt)}</b>${g.L.length > 1 ? ` (${g.L.length})` : ''}<br>${esc(SEVN[top.sev] || '')}${nt ? ' · ' + esc(nt.length > 40 ? nt.slice(0, 40) + '…' : nt) : ''}`, { permanent: true, direction: 'top', offset: [0, -12], className: 'isslbl' }); } });
  issZoom(); }
function issZoom() { if (map) map.getContainer().classList.toggle('isszoom', map.getZoom() >= 19); }
function fitAll() { if (map && T.length) map.fitBounds(L.latLngBounds(T.map(t => [t.lat, t.lon])), { padding: [20, 20] }); }
function centerOn(ll, z) { map.setView(ll, z ?? map.getZoom(), { animate: false }); const h = Math.max($('#sheet').offsetHeight, $('#map').offsetHeight * 0.5); map.panBy([0, h / 2], { animate: false }); }
function pick(t, center) { lastPick = Date.now(); quiet = false; $('#sheet').classList.remove('min'); sel = t; selRing.setLatLng([t.lat, t.lon]).addTo(map); if (center) centerOn([t.lat, t.lon], Math.max(map.getZoom(), 19)); panel(); }

/* GPS */
let lastFix = null;
$('#gps').onclick = () => { quiet = false; $('#sheet').classList.remove('min');
  if (!('geolocation' in navigator)) { $('#here').hidden = false; $('#here').textContent = 'This phone does not share its location with the browser.'; return; }
  follow = true; $('#gps').classList.add('on');
  if (lastFix) centerOn([lastFix.lat, lastFix.lon], Math.max(map.getZoom(), 19));
  if (watchId !== null) return;
  $('#here').hidden = false; $('#here').textContent = 'Finding your position…';
  watchId = navigator.geolocation.watchPosition(onFix, err => { $('#here').hidden = false; $('#here').textContent = err.code === 1 ? 'Location is blocked. Allow location for this app in your phone settings, then tap ◎ again.' : 'Can\'t get a GPS fix yet. Make sure location is on.'; watchId !== null && navigator.geolocation.clearWatch(watchId); watchId = null; follow = false; $('#gps').classList.remove('on'); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
};
function onFix(p) {
  const lat = p.coords.latitude, lon = p.coords.longitude, acc = p.coords.accuracy; lastFix = { lat, lon, acc }; sendHere(lastFix);
  if (!meMarker) { meCircle = L.circle([lat, lon], { radius: acc, color: '#1a73e8', weight: 1, fillOpacity: .12, interactive: false }).addTo(map); meMarker = L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 }).addTo(map); centerOn([lat, lon], 19); }
  meMarker.setLatLng([lat, lon]); meCircle.setLatLng([lat, lon]).setRadius(acc);
  if (follow) centerOn([lat, lon]);
  let best = null, bd = 1e9; for (const t of T) { const d = dist(lat, lon, t.lat, t.lon); if (d < bd) { bd = d; best = t; } }
  const h = $('#here'); h.hidden = false;
  if (bd > 60) { h.innerHTML = `You're about ${Math.round(bd)} m from the nearest tree (GPS ±${Math.round(acc)} m).`; return; }
  h.innerHTML = `Nearest tree <b>${best.id}</b>, ${Math.round(bd)} m away · ${CV[best.cv].n} · GPS ±${Math.round(acc)} m`;
  if (quiet) return;
  if (!sel || sel._auto || follow) { best._auto = true; if (sel !== best) pick(best, false); }
}

/* ---------- phones on the farm (each person switches on their own; only Dave and Betsie see everyone) ---------- */
const PH = { list: [], mine: null, ok: true, layer: null, last: 0, busy: false };
const myEmail = () => (user?.email || '').toLowerCase();
const ago = at => { const m = Math.max(0, Math.round((Date.now() - new Date(at)) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const isOld = p => Date.now() - new Date(p.at) > 20 * 60e3;
async function loadPhones() {
  if (!user || !navigator.onLine || PH.busy) return; PH.busy = true;
  try {
    const [s, p] = await Promise.all([sb.from('phone_share').select('*'), sb.from('phone_pos').select('*')]);
    PH.ok = !s.error && !p.error; if (PH.ok) { PH.mine = s.data[0] || null; PH.list = p.data; }
  } catch (e) { } PH.busy = false; drawPhones(); }
function drawPhones() {
  if (map) { if (!PH.layer) PH.layer = L.layerGroup().addTo(map); PH.layer.clearLayers();
    PH.list.filter(p => p.on_farm && p.lat != null && !(p.email === myEmail() && meMarker)).forEach(p => {
      L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="pp${isOld(p) ? ' old' : ''}">${esc(p.name)} · ${ago(p.at)}</div>`, iconSize: [0, 0] }), zIndexOffset: 900 }).on('click', () => { lastPick = Date.now(); phonesPanel(); }).addTo(PH.layer); }); }
  const l = $('#pplList'); if (l) l.innerHTML = phoneRows(); }
function phoneRows() {
  if (!V.member) return '';
  const L2 = [...PH.list].sort((a, b) => (b.on_farm - a.on_farm) || String(b.at).localeCompare(String(a.at)));
  return '<h3 style="margin-top:0">Phones on the farm</h3>' + (L2.map(p => { const bt = p.batt != null ? ` · battery ${Math.round(p.batt)}%` : '';
    return `<button class="prow${isOld(p) || !p.on_farm ? ' old' : ''}" data-pp="${esc(p.email)}"${p.on_farm ? '' : ' disabled'}><b>${esc(p.name)}</b><span class="small">${p.on_farm ? `on the farm · seen ${ago(p.at)}${bt}` : `🚗 Off the farm (more than 5 km away) · ${ago(p.at)}`}</span></button>`; }).join('') || '<p class="small muted">Nobody is sharing yet. Each person opens the app on their own phone, taps 👥 and switches it on.</p>'); }
const trackLink = tok => { const q = 'url=' + encodeURIComponent(`${SUPA_URL}/rest/v1/rpc/phone_ping?apikey=${SUPA_KEY}`) + `&id=${tok}&accuracy=high&interval=60&distance=25&heartbeat=600&buffer=true&stop_detection=true`;
  return /android/i.test(navigator.userAgent) ? `intent://config?${q}#Intent;scheme=org.traccar.client;package=org.traccar.client;end` : `org.traccar.client://config?${q}`; };
function phonesPanel() {
  quiet = true; follow = false; $('#gps').classList.remove('on'); sel = null; if (map.hasLayer(selRing)) map.removeLayer(selRing); delete $('#tp').dataset.probe; $('#sheet').classList.remove('min');
  const and = /android/i.test(navigator.userAgent), store1 = and ? 'https://play.google.com/store/apps/details?id=org.traccar.client' : 'https://www.traccar.org/client/';
  const mine = !PH.ok ? '<p class="small">Not switched on yet. The database step (phones.sql) still has to be run in Supabase.</p>'
    : !PH.mine ? `<form id="shf" class="f"><p class="small" style="margin:0">Dave and Betsie will be able to see where this phone is while it is on the farm, also when this app is closed. Away from the farm your position is not kept. Only your latest position is kept, not where you have been. You can stop at any time here.</p>
      <label>Your name<input name="nm" maxlength="40" required autocomplete="given-name"></label><button class="btn go">I agree, share this phone</button><p class="small" id="shm" role="status"></p></form>`
    : `<p class="small" style="margin-top:0"><b>${esc(PH.mine.name)}, you are sharing this phone's position</b> with Dave and Betsie while you're on the farm.</p>
      <p class="small">To keep it working when this app is closed, do this once:</p>
      <ol class="small"><li>Install the free <b>Traccar Client</b> app.<br><a class="btn alt" href="${store1}" target="_blank" rel="noopener">Get Traccar Client</a></li>
      <li>Connect it to the farm app, and accept the change it asks about.<br><a class="btn" href="${esc(trackLink(PH.mine.token))}">Connect this phone</a></li>
      <li>In Traccar Client, switch on <b>Continuous tracking</b>. When the phone asks about location, choose <b>${and ? 'Allow all the time' : 'Always'}</b>.</li></ol>
      <button class="btn alt" id="shstop">Stop sharing</button>`;
  $('#tp').innerHTML = `<div id="pplBox"><div id="pplList">${phoneRows()}</div><h3>This phone</h3>${mine}</div>`;
  $('#pplList').onclick = e => { const b = e.target.closest('[data-pp]'); const p = b && PH.list.find(x => x.email === b.dataset.pp); if (p && p.on_farm) centerOn([p.lat, p.lon], 18); };
  if ($('#shf')) $('#shf').onsubmit = async e => { e.preventDefault(); const nm = e.target.nm.value.trim(); $('#shm').textContent = 'Switching on…';
    const { error } = await sb.rpc('phone_share_start', { p_name: nm }).then(r => r, x => ({ error: x })); if (error) { $('#shm').textContent = 'That did not work. Check your signal and try again.'; return; }
    PH.last = 0; await loadPhones(); if (lastFix) sendHere(lastFix); phonesPanel(); };
  if ($('#shstop')) $('#shstop').onclick = async e => { if (!confirmOnce(e.target, 'Tap again to stop')) return; const { error } = await sb.rpc('phone_share_stop').then(r => r, x => ({ error: x }));
    if (error) { e.target.textContent = 'No signal. Try again'; return; } await loadPhones(); phonesPanel(); };
}
function sendHere(f) { if (!PH.mine || !navigator.onLine || Date.now() - PH.last < 60e3) return; PH.last = Date.now(); sb.rpc('phone_here', { p_lat: f.lat, p_lon: f.lon, p_acc: f.acc }).then(() => { }, () => { }); }
$('#ppl').onclick = async () => { await loadPhones(); phonesPanel(); };
setInterval(() => { if (!document.hidden && $('#map').classList.contains('on')) loadPhones(); }, 30000);

/* tree panel */
function panel() {
  const t = sel; if (!t) return; delete $('#tp').dataset.probe;
  const nb = T.filter(x => x.o === t.o && x.r === t.r).length;
  const my = rows.notes.filter(n => n.tree === t.id);
  const ob = rows.obs.filter(o => o.tree === t.id || o.row_id === t.o + '-R' + pad(t.r));
  const ap = allApps().filter(a => appliesTo(a, t)).slice(0, 3);
  $('#tp').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div><div class="tid">${t.id}</div><div class="muted small">${t.code} · no. ${String(t.i).padStart(4, '0')}</div></div><button class="btn go" id="logHere">Log a problem</button></div>
  ${(() => { const op = ob.filter(o => o.status !== 'done'); return op.length ? `<div class="openiss"><h3 style="margin-top:0">Open problems (${op.length})</h3>` + op.map(o => `<div class="oi" style="border-left:5px solid ${SEVC[o.sev] || SEVC.med}"><div><b>${esc((o.cats || []).join(', ') || 'Problem')}</b> · ${esc(SEVN[o.sev] || '')}${o.row_id && !o.tree ? ' · whole row' : ''}</div><div class="small muted">${esc(o.obs_date)}</div>${o.note ? `<div class="small">${esc(o.note)}</div>` : ''}${(o.photos || []).length ? `<div class="phs" data-pph="${esc(o.id)}"></div>` : ''}<div class="cols" style="margin-top:6px"><input class="pfx" data-pfx="${esc(o.id)}" placeholder="What was done (optional)"><button class="btn alt" data-pres="${esc(o.id)}">Mark resolved</button></div></div>`).join('') + '</div>' : ''; })()}
  <dl class="kv"><dt>Cultivar</dt><dd>${CV[t.cv].n}${t.add ? ' (assumed; not in 2021 sheet)' : ''}</dd><dt>Orchard</dt><dd>${t.o}, planted Aug ${YR[t.o]}</dd><dt>Row / tree</dt><dd>Row ${t.r} (${nb} trees), tree ${t.t} from the west</dd><dt>Irrigation</dt><dd>Block ${t.b}</dd></dl>
  ${ob.filter(o => o.status === 'done').length ? '<h3>Resolved problems</h3>' + ob.filter(o => o.status === 'done').slice(0, 3).map(o => `<div class="small" style="margin:4px 0"><b>${esc(o.obs_date)}</b> ${esc((o.cats || []).join(', '))}${o.row_id && !o.tree ? ' (whole row)' : ''}: ${esc(o.note || '')}${o.fix ? ' · fixed: ' + esc(o.fix) : ''}</div>`).join('') : ''}
  ${ap.length ? '<h3>Recent feeding</h3>' + ap.map(a => `<div class="small" style="margin:4px 0"><b>${esc(a.app_date)}</b> ${esc(catName(a.type).toLowerCase())}: ${(a.products || []).map(p => esc(p.p)).join(', ')}</div>`).join('') : ''}
  <h3>Notes</h3>${my.map(n => `<div class="small" style="margin:4px 0"><b>${esc(n.note_date)}</b> ${esc(n.body)}</div>`).join('') || '<div class="small muted">None yet.</div>'}
  <form id="nf" class="f" style="margin-top:8px"><textarea name="body" rows="2" placeholder="Quick note on this tree" aria-label="Note"></textarea><button class="btn alt">Add note</button></form>
  <div class="find"><input id="q" placeholder="Find another tree, e.g. P1-R07-T12" aria-label="Find a tree by ID" autocapitalize="characters"><button class="btn alt" id="go">Find</button></div>`;
  $('#logHere').onclick = () => openLog(t);
  $$('#tp [data-pres]').forEach(b => b.onclick = e => { if (!confirmOnce(e.target, 'Tap again to confirm')) return; const id = b.dataset.pres; const fx = ($(`#tp [data-pfx="${CSS.escape(id)}"]`)?.value || '').trim(); queue('obs', 'update', { id, status: 'done', fix: fx, done_at: new Date().toISOString() }); });
  $$('#tp [data-pph]').forEach(async box => { const o = rows.obs.find(x => x.id === box.dataset.pph); if (!o) return; const urls = await photoUrls(o.photos); box.innerHTML = urls.filter(Boolean).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Photo of the problem" loading="lazy"></a>`).join(''); });
  $('#nf').onsubmit = e => { e.preventDefault(); const body = e.target.body.value.trim(); if (!body) return; queue('notes', 'insert', { id: uuid(), tree: t.id, note_date: today(), body }); };
  bindFind();
}
function bindFind() { const go = () => { const id = parseId($('#q').value); const t = byId.get(id); if (t) { follow = false; $('#gps').classList.remove('on'); pick(t, true); } else { $('#q').value = ''; $('#q').placeholder = 'Not found, e.g. P2-R12-T30'; } };
  $('#go').onclick = go; $('#q').onkeydown = e => { if (e.key === 'Enter') go(); }; }
bindFind();
function openLog(t) { show('obs'); const f = $('#of'); f.tree.value = t.id; f.row.value = '';
  $('#otree').hidden = false; $('#otree').innerHTML = `<div class="tid" style="font-size:24px">${t.id}</div><div class="muted small">${CV[t.cv].n} · ${t.o} · row ${t.r}, tree ${t.t} · block ${t.b}</div>`; window.scrollTo(0, 0); }

/* ---------- probes (live from IrriCheck via Supabase) ---------- */
const PR = { snap: null, at: null, busy: false };
// same bands as Pulse: blue at or above full, green while above the refill point, red once the refill point is reached
const pState = (def, ref) => { if (def == null || !ref) return ['', '–']; if (def <= 0) return ['full', def < 0 ? 'Wetter than full' : 'Full']; const f = def / ref; return f >= 1 ? ['need', 'Refill point reached'] : f >= .75 ? ['dry', 'Drying, irrigation coming up'] : ['ok', 'OK']; };
function pBlock(b) { const d = PR.snap; return d && d.recommendation ? d.recommendation['Block ' + b] : null; }
function pDays() { const d = PR.snap, r = d && d.recommendation ? Object.values(d.recommendation).find(x => x.forecast) : null; return r ? Object.keys(r.forecast) : []; }
function pRate(b) { const f = BLK[b] && BLK[b][1], a = BLK[b] && BLK[b][0]; if (f && a) return [f / (a * 10), false]; const o = [1, 2, 3, 4, 5].map(x => BLK[x][1] / (BLK[x][0] * 10)); return [o.reduce((p, q) => p + q, 0) / o.length, true]; }
function pHours(r, b) { if (!r || !(r.deficit_top > 0)) return null; const [rate, est] = pRate(b); return { h: r.deficit_top / rate, rate, est }; }
function pNext(r, b) { if (!r) return '–'; const days = pDays(); for (let i = 1; i <= 7; i++) { const v = r['recom_day_' + i]; if (v && v !== '0') { const hh = pHours(r, b);
  return `${esc(days[i - 1] || 'Day ' + i)}, start ${esc(String(v))}${hh ? `<br><span style="font-size:13px;font-weight:600">about ${hh.h < 1 ? Math.round(hh.h * 60) + ' min' : hh.h.toFixed(1) + ' h'}</span>` : ''}`; } } return 'None in the next 7 days'; }
function pLayer(r, k, lbl) { if (!r) return `<div><span>${lbl}</span><b>–</b></div>`; const [c, t] = pState(r['deficit_' + k], r['refill_' + k]);
  return `<div class="pv ${c}"><span>${lbl}</span><b>${r['deficit_' + k]} mm</b><em>${t}</em><span>refill at ${r['refill_' + k]} mm</span></div>`; }
function pTemps(b) { const t = PR.snap && PR.snap.temperature ? PR.snap.temperature['Block ' + b] : null; return t ? Object.entries(t).map(([k, v]) => `${esc(k)} ${v}°`).join(' · ') : ''; }
function pCard(p, withBtn) { const r = pBlock(p.block), t = PR.snap && PR.snap.temperature ? PR.snap.temperature['Block ' + p.block] : null;
  return `<div class="pgrid">${pLayer(r, 'top', 'Topsoil 0–400 mm deficit')}${pLayer(r, 'bottom', 'Bottomsoil 400–800 mm deficit')}<div><span>Next irrigation</span><b style="font-size:15px">${pNext(r, p.block)}</b></div><div><span>Soil temp, top sensor</span><b>${t && t.T1 != null ? t.T1 + ' °C' : '–'}</b></div></div>
  ${t ? `<div class="tline">Soil temps by sensor (T1 top): ${pTemps(p.block)}</div>` : ''}${(() => { const hh = pHours(r, p.block); return hh ? `<div class="tline">To bring the topsoil back to full: about ${hh.h.toFixed(1)} h at ${hh.rate.toFixed(2)} mm/h${hh.est ? ' (flow not on the drawing; average of the other blocks used)' : ` (design flow ${BLK[p.block][1]} m³/h over ${BLK[p.block][0]} ha)`}.</div>` : ''; })()}${r ? `<div class="tline">Probe reading ${esc(r.last_reading_ts || '')}</div>` : ''}`; }
function drawProbes() {
  $('#pl').innerHTML = (D.probes || []).map(p => `<div class="ev"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><div><span class="d">Block ${p.block}</span> <span class="tag">${p.block <= 3 ? 'P1' : 'P2'}</span><div class="small muted">Probe ${esc(p.serial)} · nearest tree ${esc(p.near)}</div></div><button class="btn alt" data-pb="${p.block}">Show on map</button></div>${pCard(p)}</div>`).join('');
  const days = pDays(), r1 = PR.snap && PR.snap.recommendation ? Object.values(PR.snap.recommendation).find(x => x.forecast) : null;
  $('#pfc').hidden = !r1; if (r1) $('#pfcl').innerHTML = days.map(k => { const f = r1.forecast[k]; return `<div><b>${esc(k)}</b>${esc(f.minTemp)}–${esc(f.maxTemp)}°<br>${esc(((String(f.rain).match(/([\d.]+)\s*mm/) || [])[1] || '0') + ' mm')}<br><span class="muted">${esc(f.wind)}</span></div>`; }).join('');
  const when = d => new Date(d).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), ageH = PR.at ? (Date.now() - new Date(PR.at)) / 36e5 : null;
  const reads = PR.snap && PR.snap.recommendation ? Object.values(PR.snap.recommendation).map(r => Date.parse(String(r.last_reading_ts || '').replace(' ', 'T'))).filter(isFinite) : [], newest = reads.length ? Math.max(...reads) : null, rAge = newest ? (Date.now() - newest) / 36e5 : null;
  $('#pstat').innerHTML = PR.at ? `Fetched from IrriCheck ${esc(when(PR.at))}${newest ? `, latest probe reading ${esc(when(newest))}` : ''}.`
    + (ageH > 1 ? ` <span class="warn">⚠ The automatic update hasn't run for ${Math.round(ageH)} hours, so these figures are old. Tap Refresh now.</span>` : '')
    + (ageH <= 1 && rAge > 6 ? ` <span class="warn">⚠ IrriCheck itself hasn't had a new probe reading for ${Math.round(rAge)} hours, so this may not match Pulse.</span>` : '')
    + ` <button class="btn alt sm" id="prefresh" type="button">Refresh now</button>` : (navigator.onLine ? 'No readings yet. The IrriCheck link may not be set up in Supabase (run probes.sql).' : 'Offline: showing the last readings this phone saw.');
  const rb = $('#prefresh'); if (rb) rb.onclick = () => { rb.textContent = 'Checking…'; rb.disabled = true; loadProbes(true); };
  if (sel === null && $('#tp').dataset.probe) { const p = D.probes.find(x => x.block === +$('#tp').dataset.probe); if (p) probePanel(p); } }
async function loadProbes(force) { if (PR.busy) return; const c = store.get('probes', null); if (c && !PR.snap) { PR.snap = c.data; PR.at = c.at; drawProbes(); }
  if (!navigator.onLine || !user) { drawProbes(); return; } PR.busy = true;
  try { const get = async () => { const { data } = await sb.from('probe_snap').select('data,fetched_at').eq('id', 1).maybeSingle(); if (data && data.data) { PR.snap = data.data; PR.at = data.fetched_at; store.set('probes', { data: PR.snap, at: PR.at }); } };
    await get(); const old = !PR.at || Date.now() - new Date(PR.at) > 10 * 60e3;
    if (old || force) { await sb.rpc('probe_tick'); await new Promise(r => setTimeout(r, 6000)); await sb.rpc('probe_tick'); await get(); }
  } catch (e) { } PR.busy = false; drawProbes(); }
function probePanel(p) { lastPick = Date.now(); quiet = false; $('#sheet').classList.remove('min'); sel = null; selRing.setLatLng([p.lat, p.lon]).addTo(map); $('#tp').dataset.probe = p.block;
  $('#tp').innerHTML = `<div class="tid">Probe · Block ${p.block}</div><div class="muted small">Pulse / IrriCheck probe ${esc(p.serial)} · ${p.block <= 3 ? 'P1' : 'P2'} · nearest tree ${esc(p.near)}</div>
  ${pCard(p)}
  <div class="find"><input id="q" placeholder="Find a tree, e.g. P1-R07-T12" aria-label="Find a tree by ID" autocapitalize="characters"><button class="btn alt" id="go">Find</button></div>`; bindFind(); if (!PR.snap) loadProbes(); }
$('#pl').addEventListener('click', e => { const b = e.target.closest('[data-pb]'); if (!b) return; const p = D.probes.find(x => x.block === +b.dataset.pb); show('map'); centerOn([p.lat, p.lon], 18); probePanel(p); });

/* ---------- field log ---------- */
const CATS = ['Disease / fungus', 'Scab', 'Root problem', 'Weeds', 'Irrigation leak or blockage', 'Ants', 'Rats / rodents', 'Insects', 'Nut damage', 'Broken branch', 'Other'];
const SEV = { low: ['Minor', '#8a7a6c'], med: ['Needs attention', '#d9822b'], high: ['Urgent', '#c8412b'] };
$('#ocats').innerHTML = CATS.map(c => `<label><input type="checkbox" name="cat" value="${esc(c)}">${esc(c)}</label>`).join('');
$('#obc').insertAdjacentHTML('beforeend', CATS.map(c => `<option>${esc(c)}</option>`).join(''));
const rowIds = [...new Set(T.map(t => t.o + '-R' + pad(t.r)))];
$('#of').row.insertAdjacentHTML('beforeend', rowIds.map(r => `<option>${r}</option>`).join(''));
let obf_ = 'open', pendingPhotos = [];
function shrink(file) { return new Promise(res => { const img = new Image(); const u = URL.createObjectURL(file); img.onload = () => { const m = 1600, k = Math.min(1, m / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => res(b || file), 'image/jpeg', 0.8); }; img.onerror = () => { URL.revokeObjectURL(u); res(file); }; img.src = u; }); }
$('#of').phc.onchange = e => $('#of').ph.onchange(e);
$('#of').ph.onchange = async e => { for (const fl of e.target.files) { const b = await shrink(fl); const k = 'local:' + uuid(); await idb.put(k, b); urlCache.set('photos' + k, URL.createObjectURL(b)); pendingPhotos.push(k); } e.target.value = ''; drawPrev(); };
function drawPrev() { $('#phprev').innerHTML = pendingPhotos.map(k => `<img src="${urlCache.get('photos' + k)}" alt="Photo to add">`).join(''); }
$('#of').onsubmit = async e => { e.preventDefault(); const f = e.target; let tree = f.tree.value.trim() ? parseId(f.tree.value) : ''; const row = f.row.value;
  if (tree && !byId.has(tree)) { $('#om').textContent = 'No tree ' + tree + '. Check the ID, or pick a row instead.'; return; }
  if (!tree && !row) { $('#om').textContent = 'Give a tree ID or pick a row.'; return; }
  const t = tree ? byId.get(tree) : null;
  const rec = { id: uuid(), tree: tree || null, row_id: t ? t.o + '-R' + pad(t.r) : row, cats: [...f.querySelectorAll('[name=cat]:checked')].map(x => x.value), sev: f.sev.value, note: f.note.value.trim(), photos: pendingPhotos.slice(), status: 'open', obs_date: today(), lat: lastFix ? lastFix.lat : null, lon: lastFix ? lastFix.lon : null };
  await queue('obs', 'insert', rec, pendingPhotos.slice());
  pendingPhotos = []; drawPrev(); f.reset(); f.sev.value = 'med'; $('#otree').hidden = true;
  const msg = navigator.onLine ? 'Saved. Everyone will see it.' : 'Saved on this phone. It will send when you have signal.'; $('#om').textContent = msg;
  show('map'); toast('✓ Problem logged. ' + msg); try { if (t) pick(t, false); } catch (_) {} };
function toast(m) { let d = $('#toast'); if (!d) { d = document.createElement('div'); d.id = 'toast'; d.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);background:#1f3d2b;color:#fff;padding:10px 16px;border-radius:10px;font-weight:600;z-index:9999;max-width:90vw;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.3)'; document.body.append(d); } d.textContent = m; d.hidden = false; clearTimeout(d._t); d._t = setTimeout(() => d.hidden = true, 3500); }
async function drawObs() {
  const L2 = rows.obs.filter(o => (obf_ === 'all' || (obf_ === 'done') === (o.status === 'done')) && (!$('#obc').value || (o.cats || []).includes($('#obc').value)))
    .sort((a, b) => String(b.created_at || b.obs_date).localeCompare(String(a.created_at || a.obs_date)));
  $('#obl').innerHTML = L2.length ? L2.map(o => { const s = SEV[o.sev] || SEV.med; return `<div class="ob ${o.status === 'done' ? 'done' : ''}"><div class="top"><div><b>${esc(o.obs_date)}</b> · ${o.tree ? `<button class="tlink" data-t="${esc(o.tree)}">${esc(o.tree)}</button>` : `<button class="tlink" data-r="${esc(o.row_id)}">Row ${esc(o.row_id)}</button>`} ${o._pending ? '<span class="pend">waiting to send</span>' : ''}</div><span class="sev" style="background:${o.status === 'done' ? 'var(--ok)' : s[1]}">${o.status === 'done' ? 'Resolved' : s[0]}</span></div>
  <div style="font-weight:600;margin-top:4px">${esc((o.cats || []).join(', ') || 'Problem')}</div><div>${esc(o.note || '')}</div>${o.by_email ? `<div class="small muted">Logged by ${esc(o.by_email)}</div>` : ''}
  ${(o.photos || []).length ? `<div class="phs" data-ph="${esc(o.id)}"></div>` : ''}
  ${o.status === 'done' && o.fix ? `<div class="small" style="margin-top:6px"><b>Fix:</b> ${esc(o.fix)}</div>` : ''}
  <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${o.status === 'done' ? `<button class="btn alt" data-re="${esc(o.id)}">Reopen</button>` : `<input placeholder="What was done (optional)" data-fx="${esc(o.id)}" style="flex:1;min-width:150px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg)"><button class="btn" data-ok="${esc(o.id)}">Mark resolved</button>`}</div></div>`; }).join('') : '<p class="muted">Nothing here yet.</p>';
  for (const o of L2) { if (!(o.photos || []).length) continue; const box = $(`[data-ph="${CSS.escape(o.id)}"]`); if (!box) continue; const urls = await photoUrls(o.photos); box.innerHTML = urls.filter(Boolean).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Photo of the problem" loading="lazy"></a>`).join(''); }
}
$('#obl').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.t) { const t = byId.get(b.dataset.t); if (t) { show('map'); pick(t, true); } return; }
  if (b.dataset.r) { const t = T.find(x => x.o + '-R' + pad(x.r) === b.dataset.r); if (t) { show('map'); pick(t, true); } return; }
  if (b.dataset.ok) { const fx = ($(`[data-fx="${CSS.escape(b.dataset.ok)}"]`)?.value || '').trim(); queue('obs', 'update', { id: b.dataset.ok, status: 'done', fix: fx, done_at: new Date().toISOString() }); }
  if (b.dataset.re) queue('obs', 'update', { id: b.dataset.re, status: 'open' }); });
$('#obf').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; obf_ = b.dataset.f; $$('#obf button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawObs(); });
$('#obc').onchange = drawObs;

/* ---------- leaf ---------- */
let lo_ = 'P1', lp_ = 'B';
const num = v => typeof v === 'number' ? v : (typeof v === 'string' && v.trim().startsWith('<') ? 0 : null);
const stdN = s => typeof s === 'number' ? s : (typeof s === 'string' ? parseFloat(s.replace(/[^\d.]/g, '')) : NaN);
function status(p, v) { const s = stdN(p.std); if (typeof v !== 'number' || !isFinite(s) || !s) return null;
  if (p.s === 'Na' || String(p.std).includes('≤')) return v <= s ? ['Within limit', 'var(--ok)'] : ['Above limit', 'var(--low)'];
  if (p.s === 'Growth') return v * 100 >= s ? ['On target', 'var(--ok)'] : ['Below target', 'var(--low)'];
  if (p.s === 'Brix') return v >= 12 ? (v <= 16 ? ['On target', 'var(--ok)'] : ['High', 'var(--hi)']) : ['Below 12', 'var(--low)'];
  const r = v / s; return r < .5 ? ['Critical low', 'var(--low)'] : r < .9 ? ['Low', '#d9822b'] : r <= 1.1 ? ['On standard', 'var(--ok)'] : ['High', 'var(--hi)']; }
let lr_ = 'all', lsel_ = null;
function drawLeaf() { const Lf = D.leaf[lo_]; const P = Lf.params.filter(p => p.s !== 'NH4' && p.v.some(v => num(v) !== null));
  $('#lp').innerHTML = P.map(p => `<button data-s="${esc(p.s)}" aria-pressed="${p.s === lp_}">${esc(p.s)}</button>`).join('');
  const last = Lf.dates.length - 1; $('#ld').textContent = `${Lf.dates[last]} (${lo_})`;
  $('#lt2 tbody').innerHTML = Lf.params.map(p => { const v = p.v[last]; const st = typeof v === 'number' ? status(p, v) : (typeof v === 'string' && v.trim().startsWith('<') ? ['Below detection', '#8a7a6c'] : null); return `<tr><td>${esc(p.n)} (${esc(p.s)})</td><td>${esc(typeof v === 'number' ? +v.toFixed(3) : v)}</td><td>${esc(p.std)}</td><td>${st ? `<span class="pill" style="background:${st[1]}">${st[0]}</span>` : ''}</td></tr>`; }).join('');
  const p = Lf.params.find(x => x.s === lp_) || P[0]; lp_ = p.s;
  const tt = d => new Date(d + 'T12:00:00').getTime();
  let pts = Lf.dates.map((d, i) => ({ d, t: tt(d), v: num(p.v[i]) })).filter(q => q.v !== null).sort((a, b) => a.t - b.t);
  const tEnd = pts.length ? pts[pts.length - 1].t : Date.now();
  if (lr_ === 'last') pts = pts.slice(-1); else if (lr_ !== 'all') { const from = new Date(tEnd); from.setMonth(from.getMonth() - +lr_); pts = pts.filter(q => q.t >= from.getTime()); }
  $('#ls').textContent = `${pts.length} sample${pts.length === 1 ? '' : 's'}${pts.length ? `, ${pts[0].d}${pts.length > 1 ? ' to ' + pts[pts.length - 1].d : ''}` : ''}`;
  const svg = $('#lc'), w = svg.clientWidth || 360, h = svg.clientHeight || 200, m = { l: 46, r: 14, t: 14, b: 24 };
  const s = stdN(p.std), sv = p.s === 'Growth' ? s / 100 : s;
  const mx = Math.max(...pts.map(q => q.v), isFinite(sv) ? sv : 0, 0) * 1.15 || 1;
  let t0 = pts.length ? pts[0].t : tEnd - 864e5, t1 = pts.length ? pts[pts.length - 1].t : tEnd; if (t1 - t0 < 30 * 864e5) { t0 -= 15 * 864e5; t1 += 15 * 864e5; }
  const X = t => m.l + (t - t0) / (t1 - t0) * (w - m.l - m.r), Y = v => h - m.b - (v / mx) * (h - m.t - m.b);
  let g = ''; for (let k = 0; k <= 4; k++) { const v = mx * k / 4; g += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${+v.toPrecision(3)}</text>`; }
  const span = (t1 - t0) / 864e5, ticks = []; const c = new Date(t0); c.setDate(1); c.setHours(12);
  const step = span > 900 ? 12 : span > 400 ? 6 : span > 120 ? 2 : 1; if (step === 12) c.setMonth(0); while (c.getTime() <= t1) { if (c.getTime() >= t0) ticks.push(new Date(c)); c.setMonth(c.getMonth() + step); }
  let lx = -99; ticks.forEach(d => { const x = X(d.getTime()); if (x - lx < 34) return; lx = x; const lab = step === 12 ? d.getFullYear() : d.toLocaleDateString('en-ZA', { month: 'short' }) + (d.getMonth() === 0 || step >= 6 ? " '" + String(d.getFullYear()).slice(2) : ''); g += `<line x1="${x}" x2="${x}" y1="${m.t}" y2="${h - m.b}" stroke="var(--line)" opacity=".5"/><text x="${x}" y="${h - 6}" font-size="11" text-anchor="middle" fill="var(--mute)">${lab}</text>`; });
  if (isFinite(sv)) g += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(sv)}" y2="${Y(sv)}" stroke="var(--amber)" stroke-width="2" stroke-dasharray="6 5"/><text x="${w - m.r}" y="${Y(sv) - 5}" text-anchor="end" font-size="11" fill="var(--mute)">standard ${esc(p.std)}</text>`;
  if (pts.length > 1) g += `<polyline fill="none" stroke="var(--leaf)" stroke-width="2.5" points="${pts.map(q => X(q.t) + ',' + Y(q.v)).join(' ')}"/>`;
  const lab = pts.length <= 8; pts.forEach((q, i) => { const on = lsel_ === q.d; g += `<circle class="lpt" data-ld="${q.d}" cx="${X(q.t)}" cy="${Y(q.v)}" r="${on ? 6 : 4}" fill="var(--leaf)" stroke="var(--bg)" stroke-width="1.5"/><circle class="lpt" data-ld="${q.d}" cx="${X(q.t)}" cy="${Y(q.v)}" r="14" fill="transparent"/>`;
    if (lab || on) { const tx = Math.min(Math.max(X(q.t), m.l + 30), w - m.r - 30); g += `<text x="${tx}" y="${Y(q.v) - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">${+q.v.toPrecision(4)}${on || pts.length === 1 ? ' · ' + q.d : ''}</text>`; } });
  if (!pts.length) g += `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" fill="var(--mute)">No results in this period</text>`;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = g; $('#lt').textContent = `${p.n}, ${lo_}`; }
$('#lc').addEventListener('click', e => { const c = e.target.closest('[data-ld]'); lsel_ = c ? (lsel_ === c.dataset.ld ? null : c.dataset.ld) : null; drawLeaf(); });
$('#lr').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; lr_ = b.dataset.r; lsel_ = null; $$('#lr button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawLeaf(); });
function setHdr() { const hd = document.querySelector('header'); if (hd) document.documentElement.style.setProperty('--hdr', hd.offsetHeight + 'px'); }
addEventListener('resize', setHdr); setTimeout(setHdr, 300);
$('#lp').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { lp_ = b.dataset.s; drawLeaf(); } });
$('#lo').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; lo_ = b.dataset.o; $$('#lo button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawLeaf(); });

/* ---------- soil ---------- */
{ const S = D.soil.samples; $('#st').innerHTML = `<thead><tr><th>Measure</th>${S.map(x => `<th>${esc(x.ref)}<br><span class="muted small">${esc(x.date)}</span></th>`).join('')}</tr></thead><tbody>` + D.soil.params.map((p, i) => `<tr><td>${esc(p)} <span class="muted small">${esc(D.soil.units[i])}</span></td>${S.map(x => `<td>${x.v[i] == null ? '–' : esc(x.v[i])}</td>`).join('')}</tr>`).join('') + '</tbody>';
  $('#srec').textContent = 'Recommended with the Jul 2022 results: ' + S.filter(x => x.rec).map(x => x.ref + ': ' + x.rec).join('; ') + '.';
  const Ti = D.soil.tissue; $('#tt').innerHTML = `<thead><tr><th>Sample</th>${Ti.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>` + Ti.rows.map(r => `<tr><td>${esc(r[0])}</td>${r[2].map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') + '</tbody>'; }

/* ---------- feeding ---------- */
const buildHist = () => { const m = new Map(); ORCH.forEach(o => D.leaf[o].recs.forEach(r => r.a.forEach(([d, rate]) => { const k = d + o + r.sec; if (!m.has(k)) m.set(k, { app_date: d, area: o, type: r.sec, products: [], src: 'sheet' }); m.get(k).products.push({ p: r.p, rate, unit: 'kg or L/ha' }); })));
  const out = [], k2 = new Map(); [...m.values()].forEach(a => { const sig = a.app_date + a.type + JSON.stringify(a.products); if (k2.has(sig)) k2.get(sig).area = 'both'; else { k2.set(sig, a); out.push(a); } }); return out; };
let HIST = buildHist();
const allApps = () => { const have = new Set(rows.apps.map(a => a.app_date + a.area + a.type)); return [...rows.apps.filter(a => !(a.rig && (a.rig.finished || a.rig.cov))), ...HIST.filter(h => h.app_date <= '2026-10-31' && !have.has(h.app_date + h.area + h.type))].sort((a, b) => String(b.app_date).localeCompare(String(a.app_date))); };
const appliesTo = (a, t) => a.rig && a.rig.from && a.rig.to ? (() => { const x = RIDX(t.o + '-R' + pad(t.r)); return x >= RIDX(a.rig.from) && x <= RIDX(a.rig.to); })() : a.area === 'both' || a.area === t.o || (a.area === 'blocks' && (a.blocks || []).includes(t.b));
let fo_ = 'all';
const ACAT = { M: 'Combined', G: 'Granular', F: 'Foliar nutrition', L: 'Fertigation', D: 'Disease', I: 'Insects / pests', W: 'Weeds & grass' };
const catName = c => ACAT[c] || 'Granular';
const PEST = c => c === 'D' || c === 'I' || c === 'W';
/* tanks or loads of one job on one day read as one line in the history */
const groupApps = L => { const m = new Map(); L.forEach((a, i) => { const k = a.rig && a.rig.job ? a.rig.job + a.app_date + (a.rig.gran ? 'g' : 't') : 'x' + i; if (!m.has(k)) m.set(k, []); m.get(k).push(a); }); return [...m.values()]; };
/* which folded lines are open, kept while the page redraws */
const OPEN = {}; const dk = (k, def) => `data-k="${esc(k)}"${(OPEN[k] ?? def) ? ' open' : ''}`;
$('#feed').addEventListener('click', e => { const sm = e.target.closest('summary'), d = sm && sm.parentElement; if (d && d.dataset.k) OPEN[d.dataset.k] = !d.open; });
/* never redraw a box while someone is typing in it */
/* after a typed box: wait a moment, so a tap on a button straight after typing still lands on that button */
const drawSoon = t => t.matches('select,[type=checkbox]') ? drawJobs() : setTimeout(drawJobs, 250);
let FPEND = false; const typing = () => { const a = document.activeElement; return !!(a && a.matches && a.matches('#planl input:not([type=checkbox]),#jobl input:not([type=checkbox]),#donel input:not([type=checkbox])')); };
$('#feed').addEventListener('focusout', () => setTimeout(() => { if (FPEND && !typing()) drawJobs(); }, 250));
function drawFeed() { const L2 = allApps().filter(a => fo_ === 'all' || a.area === 'both' || a.area === fo_ || (a.area === 'blocks' && (a.blocks || []).some(b => (fo_ === 'P1') === (b <= 3))));
  const G = groupApps(L2), areaL = a => a.area === 'both' ? 'P1 + P2' : a.area === 'blocks' ? 'Blocks ' + esc((a.blocks || []).join(', ')) : esc(a.area);
  $('#fl').innerHTML = G.map(L => { const a = L[0], tk = L.filter(x => x.rig && x.rig.job && !x.rig.gran), names = [...new Set(L.flatMap(x => (x.products || []).map(p => String(p.p).trim())))], ar = [...new Set(L.map(areaL))];
    return `<details class="ev hev" ${dk('h:' + (a.id || a.app_date + a.area + a.type))}><summary><span class="d">${esc(a.app_date)}</span> <span class="tag">${ar.length > 1 ? 'P1 + P2' : ar[0]}</span> <span class="tag">${esc(catName(a.type))}</span>${tk.length > 1 ? ` <b>${tk.length} tanks</b>` : ''}${L.some(x => x._pending) ? ' <span class="pend">waiting to send</span>' : ''}<div class="small muted hnm">${esc(names.join(', '))}</div></summary>${L.map(a => `<div class="hone">${a.plan_item ? '<span class="tag">from plan</span>' : ''}${a.src === 'sheet' ? '<span class="tag">programme sheet</span>' : ''}
  ${rigLine(a)}${a.rig && a.rig.rows_n ? `<div class="small">${rF1(a.rig.rows_n)} rows in ${esc(a.area)}</div>` : ''}${a.rig && a.rig.from && a.rig.to ? `<div class="small">${esc(rowLab(a.rig.from))} to ${esc(rowLab(a.rig.to))}</div>` : ''}${prodLines(a.products, a.type, false, a.rig && a.rig.job ? null : a.rig)}${a.water || a.applied_by || a.note ? `<div class="small muted" style="margin-top:4px">${a.water ? esc(a.water) + ' L water/ha. ' : ''}${a.applied_by ? 'By ' + esc(a.applied_by) + '. ' : ''}${esc(a.note || '')}</div>` : ''}${a.id ? `<button class="btn alt" data-del="${esc(a.id)}" style="margin-top:6px;min-height:36px;padding:4px 10px">Delete</button>` : ''}</div>`).join('')}</details>`; }).join('');
  const lp = new Map(); groupApps(allApps()).map(L => ({ app_date: L[0].app_date, products: [...new Map(L.flatMap(a => a.products || []).map(p => [String(p.p).trim(), p])).values()] })).forEach(a => (a.products || []).forEach(p => { const k = String(p.p).trim(); const v = lp.get(k) || { last: a.app_date, n: 0 }; v.n++; if (a.app_date > v.last) v.last = a.app_date; lp.set(k, v); }));
  $('#lastp tbody').innerHTML = [...lp].sort((a, b) => b[1].last.localeCompare(a[1].last)).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v.last)}</td><td>${v.n}</td></tr>`).join('');
  $('#plist')?.remove(); document.body.insertAdjacentHTML('beforeend', `<datalist id="plist">${[...new Set([...lp.keys(), ...SAPA.map(x => x.product)])].sort().map(o => `<option value="${esc(o)}">`).join('')}</datalist>`); }
$('#fl').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; if (!confirmOnce(b, 'Tap again to delete')) return; queue('apps', 'delete', { id: b.dataset.del }); });
$('#fo').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fo_ = b.dataset.o; $$('#fo button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawFeed(); });

/* ---------- ready-made spray jobs with a tank counter ---------- */
const JOBS = [{ id: 'dra006-2026-12', name: 'Weed & grass under the trees (DRA006, Dec 2026)', cat: 'W', target: 'Weeds and grass under the trees', where: 'both',
  ha: 11.2, flow: 7.35, width: 2, speeds: [5.5, 6, 6.5, 7, 7.5], speed: 7.5, equip: 'kubota', note: 'Kubota boom, 5 red 110-04 tips (7.35 L/min measured), 2 m strip each side of the row (56 km of driving), full pump pressure 2.8 bar. Strim cut to 1.75 L/ha: only 20 L on hand (19.6 L for 11.2 ha).',
  rates: [{ p: 'Symphony 500WP', r: 0.4, u: 'kg' }, { p: 'Gallant Super', r: 1.5, u: 'L' }, { p: 'Strim 960', r: 1.75, u: 'L' }, { p: 'Summit Super', r: 0.5, u: 'L' }] }];
const findJob = id => JOBS.find(j => j.id === id) || passJob(id);
const jobTanks = j => jobApps(j).filter(a => !a.rig.finished && !a.rig.gran).sort((a, b) => tkey(a).localeCompare(tkey(b)));
const jobApps = j => rows.apps.filter(a => a.rig && a.rig.job === j.id && !a.rig.cov);
const covApps = j => rows.apps.filter(a => a.rig && a.rig.job === j.id && a.rig.cov);
const fmtQ = (v, u) => u === 'kg' && v < 1 ? Math.round(v * 1000) + ' g' : (Math.round(v * 100) / 100) + ' ' + u;
const JOBSET = {}; // tank size and speed chosen on this phone, this session (tank size always starts at 500 L)
const jobSet = j => JOBSET[j.id] || (JOBSET[j.id] = j.pass ? passSet(j) : { tl: 500, sp: j.speed });
const lhaAt = (j, sp) => j.pass ? +jobSet(j).lha || 300 : Math.round(j.flow * 600 / (sp * j.width));
const tkey = a => String((a.rig && a.rig.at) || a.created_at || a.app_date || '');
const ROWS = (() => { const m = new Map(); for (const t of T) { const k = t.o + '-R' + pad(t.r); if (!m.has(k)) m.set(k, []); m.get(k).push(t); }
  return [...m.values()].map(L => { L.sort((a, b) => a.t - b.t); let len = 0; for (let i = 1; i < L.length; i++) len += dist(L[i - 1].lat, L[i - 1].lon, L[i].lat, L[i].lon); return { k: L[0].o + '-R' + pad(L[0].r), o: L[0].o, r: L[0].r, len }; }).sort((a, b) => a.o.localeCompare(b.o) || a.r - b.r); })();
const RIDX = k => ROWS.findIndex(x => x.k === k), rowLab = k => { const x = ROWS[RIDX(k)]; return x ? `${x.o} row ${x.r}` : k; };
function rowSpan(f, fh, to, th) { const i = RIDX(f), k = RIDX(to); if (i < 0 || k < 0 || k < i) return null; let m = 0; for (let x = i; x <= k; x++) m += ROWS[x].len; if (fh) m -= ROWS[i].len / 2; if (th) m -= ROWS[k].len / 2; return Math.max(m, 0); }
function nearRow() { if (!lastFix) return null; let best = null, bd = 1e9; for (const t of T) { const d = dist(lastFix.lat, lastFix.lon, t.lat, t.lon); if (d < bd) { bd = d; best = t; } } return best && bd < 60 ? best.o + '-R' + pad(best.r) : null; }
const tankHa = (j, a) => { const r = a.rig; return !r.from || !r.to ? null : spanHa(j, r.from, r.fh, r.to, r.th); };
const OLEN = {}; ROWS.forEach(x => OLEN[x.o] = (OLEN[x.o] || 0) + x.len);
const rowHa = x => x.len / OLEN[x.o] * haOf(x.o); // a row's share of its orchard's planted hectares
function spanHa(j, f, fh, to, th) { const m = rowSpan(f, fh, to, th); if (m == null) return null; if (!j.pass) return m * j.width * 2 / 10000;
  const i = RIDX(f), k = RIDX(to); let h = 0; for (let x = i; x <= k; x++) h += rowHa(ROWS[x]); if (fh) h -= rowHa(ROWS[i]) / 2; if (th) h -= rowHa(ROWS[k]) / 2; return Math.max(h, 0); }
const jRows = j => j.pass && j.where !== 'both' ? ROWS.filter(x => x.o === j.where) : ROWS;
/* how much of a product goes with L litres of mix, at lha litres a hectare */
const perMix = (p, L, lha, o) => { const r = p.r, u = p.unit || ''; return /\/100 ?L/i.test(u) ? r * L / 100 : /\/tree/i.test(u) ? r * treesIn(o) / haOf(o) * L / lha : r * L / lha; };
function rateTag(j, lha, target) { const d = (lha - target) / target * 100; return Math.abs(d) <= 10 ? `<span style="color:#1a7f37">✓ ${lha} L/ha</span>` : `<span style="color:#b42318">⚠ ${lha} L/ha (${d > 0 ? Math.round(d) + '% heavy' : Math.round(-d) + '% light'})</span>`; }
function rowForm(j, S, T) { const F = S.form; const opt = sel => jRows(j).map(x => `<option value="${x.k}" ${x.k === sel ? 'selected' : ''}>${x.o} row ${x.r}</option>`).join('');
  const m = rowSpan(F.from, F.fh, F.to, F.th), ha = spanHa(j, F.from, F.fh, F.to, F.th), lha = lhaAt(j, S.sp), tl = +F.l || S.tl;
  const pv = ha == null ? '<span style="color:#b42318">The finish row must be the same as or after the start row.</span>' : ha === 0 ? 'No area.' : `${Math.round(m).toLocaleString('en-ZA')} m of row, both sides = <b>${rF1(ha)} ha</b> · ${tl} L over it = ${rateTag(j, Math.round(tl / ha), lha)} <span class="muted">(aim ${lha} L/ha)</span>`;
  return `<div class="openiss" style="border-color:#1a73e8;background:light-dark(#eef5ff,#13233b);color:var(--ink)"><b>${F.edit ? 'Which rows did this tank cover, and how much was sprayed?' : `Tank ${T.length + 1}: which rows did it cover?`}</b>${j.pass ? `<label>Date<input type="date" data-jf="d" max="${today()}" value="${esc(F.d)}"></label>` : ''}
    <div class="cols" style="margin-top:6px"><label>Started at<select data-jf="from">${opt(F.from)}</select></label><label>Finished at<select data-jf="to">${opt(F.to)}</select></label></div>
    <label>Litres sprayed from this tank<input type="number" inputmode="decimal" min="1" step="10" data-jf="l" value="${esc(F.l)}"></label>
    <div class="small muted">Normally the full tank. If spray was left in the tank (e.g. 100 L), put in only what was sprayed (e.g. 400).</div>
    <div class="cols"><label class="small"><input type="checkbox" data-jf="fh" ${F.fh ? 'checked' : ''}> started halfway along that row</label><label class="small"><input type="checkbox" data-jf="th" ${F.th ? 'checked' : ''}> ran out halfway along that row</label></div>
    ${F.gps ? '<div class="small muted">Finish row filled in from your GPS position. Change it if it\'s wrong.</div>' : ''}
    <div class="small" style="margin:6px 0">${pv}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-jsave="${j.id}">Save tank</button>${F.edit || j.spec ? '' : `<button class="btn alt" data-jnorows="${j.id}">Save without rows</button>`}<button class="btn alt" data-jcancel="${j.id}">Cancel</button></div></div>`; }
const MET = t => [t.lon * 111320 * COSL, t.lat * 111320];
function hull(P) { P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = [];
  for (const p of P) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of P.slice().reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } return lo.slice(0, -1).concat(up.slice(0, -1)); }
let JMAP = null;
function jobMap(j, Tk) { if (!JMAP) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const pr = t => [t.lon * COSL, -t.lat]; T.forEach(t => { const [x, y] = pr(t); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const W = 360, pd = 16, sc = (W - 2 * pd) / Math.max(x1 - x0, y1 - y0), H = Math.round((y1 - y0) * sc + 2 * pd + 6), P = t => { const [x, y] = pr(t); return [pd + (x - x0) * sc, pd + (y - y0) * sc]; };
    const by = (f) => { const m = new Map(); T.forEach(t => { const k = f(t); if (!m.has(k)) m.set(k, []); m.get(k).push(P(t)); }); return m; };
    const poly = (pts, grow) => { const h = hull(pts), cx = h.reduce((a, p) => a + p[0], 0) / h.length, cy = h.reduce((a, p) => a + p[1], 0) / h.length; return { d: h.map(p => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * grow, p[1] + dy / l * grow].map(v => v.toFixed(1)).join(','); }).join(' '), cx, cy }; };
    const rowsG = new Map(); T.forEach(t => { const k = t.o + '-R' + pad(t.r); if (!rowsG.has(k)) rowsG.set(k, []); rowsG.get(k).push(t); });
    JMAP = { W, H, orch: [...by(t => t.o)].map(([k, v]) => ({ k, ...poly(v, 9) })), blk: [...by(t => t.b)].map(([k, v]) => ({ k, ...poly(v, 4) })),
      rows: [...rowsG].map(([k, L]) => { L.sort((a, b) => a.t - b.t); const seg = []; for (let i = 1; i < L.length; i++) if (dist(L[i - 1].lat, L[i - 1].lon, L[i].lat, L[i].lon) < 25) { const A = MET(L[i - 1]), B = MET(L[i]), dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1; seg.push({ i, a: P(L[i - 1]), b: P(L[i]), A, B, nx: -dy / l, ny: dx / l }); } return { k, seg, n: seg.length }; }) }; }
  const M = JMAP, cs = covState(j, Tk), JR = jRows(j), mine = k => !j.pass || j.where === 'both' || k.startsWith(j.where); let done = 0, half = 0;
  const pl = (sg, c, w) => sg.length ? `<path d="${sg.join('')}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>` : '';
  const rowsSvg = M.rows.map(r => { const g = [], o = []; let cov = 0;
    r.seg.forEach(sg => ['a', 'b'].forEach(sd => { const f = sd === 'a' ? 1.1 : -1.1, ox = sg.nx * f, oy = -sg.ny * f, d = `M${(sg.a[0] + ox).toFixed(1)} ${(sg.a[1] + oy).toFixed(1)}L${(sg.b[0] + ox).toFixed(1)} ${(sg.b[1] + oy).toFixed(1)}`; if (cs.has(r.k, sd, sg.i)) { g.push(d); cov++; } else o.push(d); }));
    const fr = r.n ? cov / (2 * r.n) : 0; if (!mine(r.k)) return pl(o.concat(g), '#b8c2c4', 1.2); if (fr >= 0.9) done++; else if (fr >= 0.2) half++;
    return pl(o, '#f0a050', 1.6) + pl(g, '#1a7f37', 2.2); }).join('');
  return `<details class="small" ${dk('map:' + j.id, !j.pass)} style="margin-top:8px"><summary><b>Map of rows sprayed</b></summary>
    <svg viewBox="0 0 ${M.W} ${M.H}" width="100%" role="img" aria-label="Schematic of orchards P1 and P2 with blocks 1 to 6, showing rows already sprayed in green and rows still to do in orange" style="background:light-dark(#f6f8f4,#1b2b2e);border-radius:8px;margin-top:4px">
    ${M.orch.map(o => `<polygon points="${o.d}" fill="none" style="stroke:var(--ink)" stroke-width="1.6"/>`).join('')}
    ${M.blk.map(b => `<polygon points="${b.d}" fill="none" stroke="#7a8a99" stroke-width="1" stroke-dasharray="5 3"/>`).join('')}
    ${rowsSvg}
    ${M.blk.map(b => `<text x="${b.cx.toFixed(1)}" y="${b.cy.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="700" style="fill:var(--ink);stroke:light-dark(#f6f8f4,#1b2b2e)" stroke-width="3" paint-order="stroke">B${esc(b.k)}</text>`).join('')}
    ${M.orch.map(o => { const yMin = Math.min(...o.d.split(' ').map(p => +p.split(',')[1])); const xs = o.d.split(' ').filter(p => Math.abs(+p.split(',')[1] - yMin) < 0.01).map(p => +p.split(',')[0]); return `<text x="${xs[0].toFixed(1)}" y="${Math.max(11, yMin - 3).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" style="fill:var(--ink);stroke:light-dark(#f6f8f4,#1b2b2e)" stroke-width="3" paint-order="stroke">${esc(o.k)}</text>`; }).join('')}
    </svg>
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:4px"><span><svg width="26" height="8"><line x1="1" y1="4" x2="25" y2="4" stroke="#1a7f37" stroke-width="3.2" stroke-linecap="round"/></svg> Sprayed (${done}${half ? ` + ${half} part-done` : ''} rows)</span><span><svg width="26" height="8"><line x1="1" y1="4" x2="25" y2="4" stroke="#f0a050" stroke-width="2.2" stroke-linecap="round"/></svg> Still to do (${JR.length - done - half} rows)</span></div>
    <div class="muted">Each row has two lines, one per side. A side turns green from the tank rows you record, ${j.pass ? '' : 'from the GPS while <b>Spraying</b> is on in the speedometer, '}or when you mark rows below.</div>
    <div class="cols" style="margin-top:6px"><label>Mark rows from<select data-mf>${JR.map(x => `<option value="${x.k}">${x.o} row ${x.r}</option>`).join('')}</select></label><label>to<select data-mt>${JR.map(x => `<option value="${x.k}">${x.o} row ${x.r}</option>`).join('')}</select></label></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px"><button class="btn alt sm" data-mark="1" data-mj="${j.id}">Mark as sprayed</button><button class="btn alt sm" data-mark="0" data-mj="${j.id}">Mark as not sprayed</button></div></details>`; }
function covState(j, Tk) { const tank = new Set(); Tk.filter(a => a.rig.from && a.rig.to).forEach(a => { const i = RIDX(a.rig.from), k = RIDX(a.rig.to); for (let x = i; x <= k && x >= 0; x++) tank.add(ROWS[x].k); });
  const man = {}, gps = {}; covApps(j).sort((a, b) => tkey(a).localeCompare(tkey(b))).forEach(a => { Object.assign(man, a.rig.man || {}); Object.entries(a.rig.sides || {}).forEach(([k, v]) => ['a', 'b'].forEach(sd => (v[sd] || []).forEach(n => gps[k + sd + n] = 1))); });
  if (COV.job === j.id) Object.entries(COV.sides).forEach(([k, v]) => ['a', 'b'].forEach(sd => (v[sd] || []).forEach(n => gps[k + sd + n] = 1)));
  return { has: (k, sd, n) => man[k] === 0 ? false : man[k] === 1 || tank.has(k) || !!gps[k + sd + n] }; }
/* ---------- live GPS coverage while spraying ---------- */
function covFix(c) { if (!COV.on || !JMAP || c.accuracy > 12) return; const p = [c.longitude * 111320 * COSL, c.latitude * 111320];
  if (!COV.prev) { COV.prev = p; return; } const hx = p[0] - COV.prev[0], hy = p[1] - COV.prev[1], hl = Math.hypot(hx, hy); if (hl < 2) return; COV.prev = p;
  const ux = hx / hl, uy = hy / hl, side = (store.get('boomside', 'right') === 'left') ? -1 : 1, bx = uy * side, by = -ux * side; let best = null, bd = 9;
  for (const r of JMAP.rows) for (const sg of r.seg) { const ax = sg.B[0] - sg.A[0], ay = sg.B[1] - sg.A[1], L2 = ax * ax + ay * ay || 1; if (Math.abs((ax * ux + ay * uy) / Math.sqrt(L2)) < 0.8) continue;
    let t = ((p[0] - sg.A[0]) * ax + (p[1] - sg.A[1]) * ay) / L2; if (t < -0.2 || t > 1.2) continue; t = Math.max(0, Math.min(1, t)); const qx = sg.A[0] + ax * t - p[0], qy = sg.A[1] + ay * t - p[1], d = Math.hypot(qx, qy);
    if (d < bd && qx * bx + qy * by > 0) { bd = d; best = { r, sg, sd: (ax * (p[1] - sg.A[1]) - ay * (p[0] - sg.A[0])) > 0 ? 'a' : 'b' }; } }
  if (!best) return; const v = COV.sides[best.r.k] || (COV.sides[best.r.k] = { a: [], b: [] }); if (!v[best.sd].includes(best.sg.i)) { v[best.sd].push(best.sg.i); COV.dirty = true; drawJobsSoon(); } }
let djT = null; const drawJobsSoon = () => { if (!djT) djT = setTimeout(() => { djT = null; drawJobs(true); }, 1500); };
function covSave() { if (!COV.dirty || !COV.job) return; COV.dirty = false; const j = JOBS.find(x => x.id === COV.job), id = COV.id, ex = rows.apps.find(a => a.id === id);
  const rig = { job: COV.job, cov: true, at: (ex && ex.rig.at) || new Date().toISOString(), by: store.get('jobby', ''), sides: JSON.parse(JSON.stringify(COV.sides)) };
  if (ex) queue('apps', 'update', { id, rig }); else queue('apps', 'insert', { id, app_date: today(), type: j.cat, area: j.where, blocks: [], products: [], note: `${j.name}: GPS rows sprayed`, rig }); }
function covToggle(on) { const j = JOBS[0]; if (!j) return; COV.on = on; COV.prev = null;
  if (on) { COV.job = j.id; const key = 'cov:' + j.id + ':' + today(); let id = store.get(key, ''); if (!id) { id = uuid(); store.set(key, id); } COV.id = id; const ex = rows.apps.find(a => a.id === id); COV.sides = ex ? JSON.parse(JSON.stringify(ex.rig.sides || {})) : {}; COV.t = setInterval(covSave, 15000); }
  else { covSave(); clearInterval(COV.t); } spdDraw(); }
function lastMix(j, S, Tk) { const R = Tk.filter(a => a.rig.to), last = R.length ? R[R.length - 1].rig : null; const C = S.lm || (S.lm = {});
  if (!C.from && j.pass) { const n = nextStart(j, Tk); C.from = n.k; C.fh = n.fh; C.left ??= 0; }
  if (!C.from) { const i = last ? RIDX(last.to) + (last.th ? 0 : 1) : 0; C.from = (ROWS[Math.min(i, ROWS.length - 1)] || ROWS[0]).k; C.fh = !!(last && last.th); }
  if (!C.to) C.to = jRows(j)[jRows(j).length - 1].k; if (C.play == null) C.play = 20; if (C.left == null) C.left = 50;
  const opt = sel => jRows(j).map(x => `<option value="${x.k}" ${x.k === sel ? 'selected' : ''}>${x.o} row ${x.r}</option>`).join('');
  const m = rowSpan(C.from, C.fh, C.to, false), lha = lhaAt(j, S.sp); let out;
  if (m == null) out = '<span style="color:#b42318">The "to" row must be the same as or after the "from" row.</span>';
  else { const ha = spanHa(j, C.from, C.fh, C.to, false), need = ha * lha, withPlay = need * (1 + (+C.play || 0) / 100), mixL = Math.ceil(withPlay / 10) * 10, o = C.from.slice(0, 2);
    out = `${Math.round(m).toLocaleString('en-ZA')} m of row, both sides = <b>${rF1(ha)} ha</b> · needs ${Math.round(need)} L at ${lha} L/ha · plus ${+C.play || 0}% = ${Math.round(withPlay)} L<br><b>Mix ${mixL} L</b> (add ${mixL} L of water${+C.left ? ` to the ${+C.left} L already in the tank, ${mixL + +C.left} L in total` : ''})${j.pass && mixL > S.tl ? `, about ${Math.round(mixL / S.tl * 10) / 10} tanks. For one tank, choose fewer rows` : ''}:
      <table class="tbl" style="margin-top:4px">${j.rates.filter(r => !r.where || r.where === 'both' || r.where === o).map(r => { const q = perMix(r, mixL, lha, o); return `<tr><td>${esc(r.p)}</td><td><b>${fmtQ(q, r.u)}</b>${/symphony/i.test(r.p) ? ` <span class="muted">(${Math.round(q * 10)} × 100 g sachets)</span>` : ''}</td></tr>`; }).join('')}</table>`; }
  return `<details class="small" ${dk('lm:' + j.id)} style="margin-top:8px"><summary><b>Calculator: mix for the last rows</b></summary>
    <div class="cols" style="margin-top:6px"><label>From<select data-lm="from">${opt(C.from)}</select></label><label>To<select data-lm="to">${opt(C.to)}</select></label></div>
    <label class="small"><input type="checkbox" data-lm="fh" ${C.fh ? 'checked' : ''}> start halfway along the "from" row</label>
    <div class="cols"><label>Extra for play (%)<input type="number" inputmode="decimal" min="0" max="100" step="5" data-lm="play" value="${esc(C.play)}"></label><label>Spray already in the tank (L)<input type="number" inputmode="decimal" min="0" step="10" data-lm="left" value="${esc(C.left)}"></label></div>
    <div class="small muted">${j.pass ? `Uses the water above (${lha} L/ha).` : `Uses the speed above (${S.sp} km/h = ${lha} L/ha).`} Spray already in the tank is full-strength mix, so the new mix only has to cover the rows.</div>
    <div style="margin-top:6px">${out}</div></details>`; }
function knapMix(j, S) { const K = S.kn || (S.kn = { l: 15, lha: 200 }); const L = +K.l || 15, lha = Math.max(50, +K.lha || 200), f = L / lha, m2 = L / lha * 10000;
  const rowsTxt = `${Math.round(m2).toLocaleString('en-ZA')} m² · about ${Math.round(m2 / j.width).toLocaleString('en-ZA')} m of a ${j.width} m strip (${Math.round(m2 / j.width / 2)} m of row, both sides)`;
  return `<details class="small" ${dk('kn:' + j.id)} style="margin-top:8px"><summary><b>Knapsack mix (spraying by hand)</b></summary>
    <div class="cols" style="margin-top:6px"><label>Knapsack size<select data-kn="l">${[5, 10, 15, 20, 25].map(v => `<option ${v === L ? 'selected' : ''} value="${v}">${v} L</option>`).join('')}</select></label>
    <label>Litres per hectare<input type="number" inputmode="decimal" min="50" step="10" data-kn="lha" value="${esc(lha)}"></label></div>
    <table class="tbl" style="margin-top:6px">${j.rates.map(r => { const q = r.r * f, sym = /symphony/i.test(r.p); return `<tr><td>${esc(r.p)}</td><td><b>${r.u === 'kg' ? Math.round(q * 1000) + ' g' : Math.round(q * 1000) + ' ml'}</b>${sym ? ` <span class="muted">= ${rF1(q * 1000 / 10)} L of sachet stock*</span>` : ''}</td></tr>`; }).join('')}</table>
    <div style="margin-top:4px">One ${L} L knapsack covers ${rowsTxt}.</div>
    <div class="muted" style="margin-top:4px">*Symphony sachets can't be split. Dissolve <b>one 100 g sachet in 10 L of water</b> in a bucket and stir well: every 1 L of that stock holds 10 g. Pour the stock into the knapsack first, then the other products, then top up with water to ${L} L. Stir the stock before each pour and use it the same day.</div>
    <div class="muted" style="margin-top:4px"><b>Check the litres per hectare once:</b> mark a strip ${j.width} m wide and 50 m long (100 m²). Put exactly 5 L of water in the knapsack and spray the strip at the worker's normal walking pace. Measure what's left. Litres used × 100 = litres per hectare. Put that number in the box above.</div></details>`; }
function rowSum(j, S, T) { const R = T.filter(a => tankHa(j, a) != null); if (!R.length) return ''; const last = R[R.length - 1].rig, ha = R.reduce((s, a) => s + tankHa(j, a), 0), w = R.reduce((s, a) => s + (+a.rig.tank_l || 0), 0), lha = lhaAt(j, S.sp);
  const li = RIDX(last.to); let rem = 0; for (let x = li + (last.th ? 0 : 1); x < ROWS.length; x++) rem += ROWS[x].len; if (last.th && li >= 0) rem -= ROWS[li].len / 2;
  const remHa = rem * j.width * 2 / 10000, tanks = Math.ceil(remHa * lha / S.tl * 10) / 10;
  return `<div class="small" style="margin-top:6px"><b>Rows done so far:</b> up to ${esc(rowLab(last.to))}${last.th ? ' (halfway)' : ''} · ${rF1(ha)} ha with ${Math.round(w).toLocaleString('en-ZA')} L = ${rateTag(j, Math.round(w / ha), lha)}<br><b>Still to do:</b> ${rF1(remHa)} ha (${(rem / 1000).toFixed(1).replace('.', ',')} km of row) ≈ <b>${tanks} tanks</b> of ${S.tl} L at ${S.sp} km/h.</div>`; }
function openRowForm(j, T, edit) { const S = jobSet(j); const prev = (edit ? T.slice(0, T.findIndex(a => a.id === edit)) : T).filter(a => a.rig.to).pop();
  const cur = edit ? (T.find(a => a.id === edit) || {}).rig || {} : {};
  let from = cur.from, fh = !!cur.fh; if (!from && j.pass) { const n = nextStart(j, T); from = n.k; fh = n.fh; } if (!from) { if (prev) { const i = RIDX(prev.rig.to); from = prev.rig.th ? prev.rig.to : (ROWS[i + 1] || ROWS[i]).k; fh = !!prev.rig.th; } else from = ROWS[0].k; }
  let g = edit ? null : nearRow(); if (g && !jRows(j).some(x => x.k === g)) g = null; let to = cur.to || g || from; if (RIDX(to) < RIDX(from)) to = from;
  S.form = { edit: edit || null, from, fh, to, th: !!cur.th, gps: !!g && !cur.to, l: cur.tank_l || S.tl, d: edit ? (T.find(a => a.id === edit) || {}).app_date : today() }; drawJobs(); }
function addTank(j, rr, L) { if (j.pass) { addPassTank(j, rr, L); return; } const S = jobSet(j), tl = L || S.tl, lha = lhaAt(j, S.sp), f = tl / lha; const n = jobApps(j).filter(a => !a.rig.finished).length + 1;
    let by = store.get('jobby', ''); if (!by) { by = (prompt('Who is spraying? (name, saved for next time)') || '').trim(); store.set('jobby', by); }
    queue('apps', 'insert', { id: uuid(), app_date: today(), type: j.cat, area: j.where, blocks: [], target: j.target, applied_by: by, note: `${j.name}: tank ${n}`,
      products: j.rates.map(r => ({ p: r.p, rate: String(r.r), unit: r.u + '/ha', per_tank: String(Math.round(r.r * f * 1000) / 1000), cat: j.cat, on: 'ground', target: j.target })),
      water: String(lha), rig: { ...rr, at: new Date().toISOString(), job: j.id, equip: j.equip, tank_l: tl, tanks: 1, speed: S.sp, lha, ha: Math.round(f * 1000) / 1000 } });
}
let JDONE = [];
function drawJobs(only) { const el = $('#jobl'); if (!el) return; if (typing()) { FPEND = true; return; } FPEND = false; JDONE = []; if (FARM.cur !== 'draken') { el.innerHTML = ''; drawPlans(); return; }
  el.innerHTML = JOBS.map(j => { const A = jobApps(j), T = A.filter(a => !a.rig.finished).sort((a, b) => tkey(a).localeCompare(tkey(b))), fin = A.find(a => a.rig.finished);
    const S = jobSet(j), tl = S.tl, sp = S.sp, lha = lhaAt(j, sp), perHa = tl / lha, planned = Math.round(j.ha * lha / tl * 10) / 10, t100 = Math.round(360 / sp);
    const water = T.reduce((s, a) => s + (+a.rig.tank_l || 0), 0), haDone = T.reduce((s, a) => s + (+a.rig.ha || 0), 0);
    const used = j.rates.map(r => T.reduce((s, a) => { const p = (a.products || []).find(x => x.p === r.p); return s + (p ? +p.per_tank || 0 : 0); }, 0));
    const mix = j.rates.map(r => `<tr><td>${esc(r.p)}</td><td><b>${fmtQ(r.r * perHa, r.u)}</b></td></tr>`).join('');
    let check = ''; if (T.length) { const ha = fin ? (+fin.rig.ha || j.ha) : j.ha, d = (used[0] / ha - j.rates[0].r) / j.rates[0].r * 100, ok = Math.abs(d) <= 10;
      check = `<div class="${fin ? (ok ? 'ok' : 'warn') : ''} small" style="margin-top:6px">${fin ? '<b>Job finished.</b> ' : '<b>So far:</b> '}${T.length} tank${T.length > 1 ? 's' : ''} = ${Math.round(water).toLocaleString('en-ZA')} L of water`
        + (fin ? ` over ${rF1(ha)} ha. Product put on: <b>${fmtQ(used[0] / ha, j.rates[0].u)} ${esc(j.rates[0].p)} per ha</b> (programme ${j.rates[0].r} ${j.rates[0].u}). ` + (ok ? '✓ Within 10% of the programme: the right amount went on.' : d > 0 ? `⚠ About ${Math.round(d)}% too much product per hectare. Check driving speed and nozzles before the next spray.` : `⚠ About ${Math.round(-d)}% too little product per hectare, or part of the area was missed.`)
          : `, enough for about ${rF1(haDone)} of ${j.ha} ha. At this speed: about ${planned} tanks of ${tl} L for the job.`) + `</div>`
        + (fin ? `<div class="small">Product used: ${j.rates.map((r, i) => esc(r.p) + ' ' + fmtQ(used[i], r.u)).join(', ')}.</div>` : ''); }
    const lastD = T.length ? T[T.length - 1].app_date : '';
    const card = `<details class="plan spl" data-jc="${j.id}" ${dk('job:' + j.id, !!S.form)}><summary><b>${fin ? '✓ ' : ''}${esc(j.name)}</b><div class="small muted">${fin ? `Finished ${esc(fin.app_date)} · ${T.length} tanks · ${rF1(+fin.rig.ha || j.ha)} ha` : T.length ? `In progress · ${T.length} of about ${planned} tanks · last ${esc(lastD)}` : 'Not started'}</div></summary><div class="small muted">${esc(j.note)}</div>
      <div class="cols" style="margin-top:6px"><label>I will drive at<select data-jsp="${j.id}">${j.speeds.map(v => `<option ${v === sp ? 'selected' : ''} value="${v}">${v} km/h</option>`).join('')}</select></label>
      <label>Tank size<select data-jt="${j.id}">${[100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600].map(v => `<option ${v === tl ? 'selected' : ''} value="${v}">${v} L</option>`).join('')}</select></label></div>
      <label class="small" style="display:block;margin-top:6px">The boom sprays on the<select data-boom><option value="right" ${store.get('boomside', 'right') === 'right' ? 'selected' : ''}>right-hand side of the vehicle</option><option value="left" ${store.get('boomside', 'right') === 'left' ? 'selected' : ''}>left-hand side of the vehicle</option></select></label>
      <button class="btn ${SPD.on ? 'alt' : ''}" data-jspeed="1" style="margin-top:6px">${SPD.on ? 'Speedometer on (tap to turn off)' : '🚜 Show speedometer'}</button>
      <div class="small" style="margin-top:4px"><b>${sp} km/h = 100 m in ${t100} seconds</b> · ${lha} L water per ha · about <b>${planned} tanks</b> of ${tl} L for the job</div>
      <table class="tbl" style="margin-top:6px"><tr><th>Mix per ${tl} L tank at ${sp} km/h</th><th>Amount</th></tr>${mix}</table>
      <div style="margin:8px 0 2px;font-size:20px"><b>Tanks done: ${T.length}</b> <span class="small muted">of about ${planned}</span></div>
      ${S.form ? rowForm(j, S, T) : ''}${rowSum(j, S, T)}${fin ? '' : lastMix(j, S, T)}${knapMix(j, S)}${jobMap(j, T)}
      ${fin || S.form ? '' : `<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-jadd="${j.id}">+1 tank done</button>${T.length ? `<button class="btn alt" data-jundo="${j.id}">Undo last</button><button class="btn alt" data-jfin="${j.id}">Job finished: check it</button>` : ''}</div>`}
      ${T.length ? `<details class="small" ${dk('tl:' + j.id, true)}><summary>Tank log</summary>${T.map((a, i) => { const h = tankHa(j, a); return `<div style="margin:3px 0">Tank ${i + 1}: ${esc(a.app_date)} · ${esc(a.rig.tank_l)} L${a.rig.speed ? ' at ' + esc(a.rig.speed) + ' km/h' : ''}${a.applied_by ? ' · ' + esc(a.applied_by) : ''}<br>${h != null ? `${esc(rowLab(a.rig.from))}${a.rig.fh ? ' (half)' : ''} to ${esc(rowLab(a.rig.to))}${a.rig.th ? ' (half)' : ''} · ${rF1(h)} ha · ${h > 0 ? rateTag(j, Math.round(a.rig.tank_l / h), lhaAt(j, a.rig.speed || S.sp)) : ''}` : '<span class="muted">Rows not recorded</span>'} <button class="btn alt sm" data-jrows="${a.id}" data-jj="${j.id}">${h != null ? 'Change rows or litres' : 'Add rows or litres'}</button></div>`; }).join('')}</details>` : ''}
      ${check}${fin ? `<button class="btn alt sm" data-jreopen="${j.id}" style="margin-top:6px">Reopen job</button>` : ''}</details>`;
    if (fin) { JDONE.push({ d: fin.app_date, h: card }); return ''; } return card; }).join(''); if (only !== true || JDONE.length) drawPlans(); }
const cardJob = el => { const c = el.closest('[data-jc]'); return c ? findJob(c.dataset.jc) : null; };
$('#feed').addEventListener('change', e => { if (e.target.matches('[data-boom]')) { store.set('boomside', e.target.value); return; } const kn = e.target.closest('[data-kn]'); if (kn) { jobSet(cardJob(kn)).kn[kn.dataset.kn] = kn.value; drawSoon(kn); return; }
  const lm = e.target.closest('[data-lm]'); if (lm) { jobSet(cardJob(lm)).lm[lm.dataset.lm] = lm.type === 'checkbox' ? lm.checked : lm.value; drawSoon(lm); return; }
  const ff = e.target.closest('[data-jf]'); if (ff) { const F = jobSet(cardJob(ff)).form; if (F) { F[ff.dataset.jf] = ff.type === 'checkbox' ? ff.checked : ff.value; if (ff.dataset.jf === 'to') F.gps = false; drawSoon(ff); } return; }
  if (passChange(e.target)) return;
  let t; if ((t = e.target.closest('[data-jt]'))) { jobSet(JOBS.find(j => j.id === t.dataset.jt)).tl = +t.value; drawJobs(); } if ((t = e.target.closest('[data-jsp]'))) { jobSet(JOBS.find(j => j.id === t.dataset.jsp)).sp = +t.value; drawJobs(); spdDraw(); } });
$('#feed').addEventListener('click', e => { let b; const job = findJob; if (e.target.closest('button') && typing()) document.activeElement.blur(); if (passClick(e)) return;
  if ((b = e.target.closest('[data-jspeed]'))) { const id = b.dataset.jspeed === '1' ? null : b.dataset.jspeed, same = SPD.on && (SPD.pass || null) === id; if (COV.on) covToggle(false); if (!same && SPD.on) { SPD.pass = id; spdDraw(); drawJobs(); } else { SPD.pass = id; spdToggle(!SPD.on); } return; }
  if ((b = e.target.closest('[data-mark]'))) { const j = job(b.dataset.mj), card = b.closest('details'), f = RIDX(card.querySelector('[data-mf]').value), t = RIDX(card.querySelector('[data-mt]').value); if (t < f) { alert('The "to" row must be the same as or after the "from" row.'); return; }
    const man = {}; for (let x = f; x <= t; x++) man[ROWS[x].k] = +b.dataset.mark; queue('apps', 'insert', { id: uuid(), app_date: today(), type: j.cat, area: j.where, blocks: [], products: [], note: `${j.name}: rows marked by hand`, rig: { job: j.id, cov: true, at: new Date().toISOString(), man } }); return; }
  const tanksOf = jobTanks;
  if ((b = e.target.closest('[data-jadd]'))) { const j = job(b.dataset.jadd); openRowForm(j, tanksOf(j)); return; }
  if ((b = e.target.closest('[data-jrows]'))) { const j = job(b.dataset.jj); openRowForm(j, tanksOf(j), b.dataset.jrows); return; }
  if ((b = e.target.closest('[data-jcancel]'))) { delete jobSet(job(b.dataset.jcancel)).form; drawJobs(); return; }
  if ((b = e.target.closest('[data-jsave]')) || (b = e.target.closest('[data-jnorows]'))) { const j = job(b.dataset.jsave || b.dataset.jnorows), S = jobSet(j), F = S.form, rows = !!b.dataset.jsave;
    if (rows && rowSpan(F.from, F.fh, F.to, F.th) == null) return; if (j.pass) { savePassTank(j, S, F, rows); return; }
    const L = Math.max(1, +F.l || S.tl), rr = rows ? { from: F.from, fh: F.fh, to: F.to, th: F.th } : {};
    if (F.edit) { const a = tanksOf(j).find(x => x.id === F.edit); if (a) { const lh = +a.rig.lha || lhaAt(j, S.sp); queue('apps', 'update', { id: a.id, rig: Object.assign({}, a.rig, rr, { tank_l: L, ha: Math.round(L / lh * 1000) / 1000 }), products: (a.products || []).map(p => Object.assign({}, p, { per_tank: String(Math.round((+p.rate || 0) * L / lh * 1000) / 1000) })) }); } delete S.form; drawJobs(); return; }
    delete S.form; addTank(j, rr, L); drawJobs(); return; }

  if ((b = e.target.closest('[data-jundo]')) && confirmOnce(b, 'Tap again to undo the last tank')) { const j = job(b.dataset.jundo); const T = jobApps(j).filter(a => !a.rig.finished).sort((a, c) => tkey(a).localeCompare(tkey(c))); const last = T[T.length - 1]; if (last) queue('apps', 'delete', { id: last.id }); return; }
  if ((b = e.target.closest('[data-jfin]'))) { const j = job(b.dataset.jfin); const ha = parseFloat((prompt(`Area actually sprayed, in hectares (whole job = ${j.ha} ha):`, String(j.ha)) || '').replace(',', '.')); if (!isFinite(ha) || ha <= 0) return;
    queue('apps', 'insert', { id: uuid(), app_date: today(), type: j.cat, area: j.where, blocks: [], products: [], note: `${j.name}: job finished`, rig: { job: j.id, finished: true, ha } }); return; }
  if ((b = e.target.closest('[data-jreopen]')) && confirmOnce(b, 'Tap again to reopen')) { const j = job(b.dataset.jreopen); jobApps(j).filter(a => a.rig.finished).forEach(a => queue('apps', 'delete', { id: a.id })); } });


/* ---------- GPS speedometer (floating, top right) ---------- */
const SPD = { on: false, id: null, buf: [], last: null, wl: null };
function spdAim() { if (SPD.pass) { const p = passJob(SPD.pass), v = p && passSpeed(p); return v ? Math.round(v.kmh * 10) / 10 : null; } const j = JOBS[0]; return j ? jobSet(j).sp : null; }
function spdDraw() { let d = $('#spd'); if (!SPD.on) { if (d) d.remove(); return; }
  if (!d) { d = document.createElement('div'); d.id = 'spd'; d.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);right:8px;z-index:10000;background:#111;color:#fff;border-radius:14px;padding:6px 12px 8px;min-width:118px;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.35);font-family:system-ui,sans-serif;user-select:none';
    d.onclick = e => { if (e.target.closest('[data-cov]')) { covToggle(!COV.on); return; } if (e.target.closest('[data-spx]')) { if (COV.on) covToggle(false); spdToggle(false); } }; spdDrag(d); document.body.append(d); }
  const now = Date.now(), B = SPD.buf.filter(x => now - x.t <= 5000), aim = spdAim();
  if (!B.length) { d.innerHTML = '<div style="font-size:13px;opacity:.8">Waiting for GPS…</div><div style="font-size:11px;opacity:.6">Go outside, phone face up</div><button data-spx aria-label="Turn the speedometer off" style="position:absolute;top:2px;left:4px;background:none;border:0;color:#aaa;font-size:16px">✕</button>'; return; }
  const v = B.reduce((a, x) => a + x.v, 0) / B.length, kmh = Math.max(0, v * 3.6), df = aim ? kmh - aim : 0, c = !aim || kmh < 0.5 ? '#fff' : Math.abs(df) < 0.35 ? '#3ddc84' : Math.abs(df) <= 0.7 ? '#ffc94d' : '#ff6b6b';
  const acc = SPD.last ? Math.round(SPD.last.acc) : null;
  d.innerHTML = `<div style="font-size:44px;font-weight:800;line-height:1;color:${c}">${kmh.toFixed(1)}</div><div style="font-size:12px;opacity:.85">km/h${aim ? ` · aim ${aim}` : ''}</div>`
    + (aim && kmh >= 0.5 ? `<div style="font-size:13px;font-weight:700;color:${c}">${Math.abs(df) < 0.35 ? '✓ spot on' : df > 0 ? '▼ slow down ' + df.toFixed(1) : '▲ speed up ' + (-df).toFixed(1)}</div>` : '')
    + `<div style="font-size:10px;opacity:.55">5 s average${acc != null ? ` · GPS ±${acc} m` : ''}</div>`
    + (SPD.pass ? '' : `<button data-cov style="margin-top:5px;width:100%;border:0;border-radius:9px;padding:7px 4px;font-weight:800;font-size:13px;background:${COV.on ? '#1a7f37' : '#444'};color:#fff">${COV.on ? '● Spraying: recording rows' : 'Spraying? Tap to record rows'}</button>`)
    + `<button data-spx aria-label="Turn the speedometer off" style="position:absolute;top:2px;left:4px;background:none;border:0;color:#aaa;font-size:16px">✕</button>`; }
function spdPlace(d) { const p = store.get('spdpos', ''); if (!p) return; const [x, y] = p.split(',').map(Number); const W = innerWidth, H = innerHeight;
  d.style.right = 'auto'; d.style.left = Math.max(0, Math.min(W - d.offsetWidth, x * W)) + 'px'; d.style.top = Math.max(0, Math.min(H - d.offsetHeight, y * H)) + 'px'; }
function spdDrag(d) { d.style.touchAction = 'none'; d.style.cursor = 'grab'; let st = null;
  d.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; const r = d.getBoundingClientRect(); st = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; d.setPointerCapture(e.pointerId); });
  d.addEventListener('pointermove', e => { if (!st || e.pointerId !== st.id) return; const W = innerWidth, H = innerHeight, x = Math.max(0, Math.min(W - d.offsetWidth, e.clientX - st.dx)), y = Math.max(0, Math.min(H - d.offsetHeight, e.clientY - st.dy));
    st.moved = true; d.style.right = 'auto'; d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.opacity = '.85'; });
  const end = e => { if (!st || e.pointerId !== st.id) return; d.style.opacity = ''; if (st.moved) { const r = d.getBoundingClientRect(); store.set('spdpos', (r.left / innerWidth).toFixed(3) + ',' + (r.top / innerHeight).toFixed(3)); } st = null; };
  d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
  requestAnimationFrame(() => spdPlace(d)); addEventListener('resize', () => spdPlace(d)); }
function spdFix(p) { const c = p.coords, t = p.timestamp || Date.now(); try { covFix(c); } catch (_) {} let v = (c.speed != null && isFinite(c.speed) && c.speed >= 0) ? c.speed : null;
  if (v == null && SPD.last && c.accuracy < 25) { const dt = (t - SPD.last.t) / 1000; if (dt >= 1) v = dist(SPD.last.lat, SPD.last.lon, c.latitude, c.longitude) / dt; }
  SPD.last = { t, lat: c.latitude, lon: c.longitude, acc: c.accuracy }; if (v != null) SPD.buf.push({ t: Date.now(), v }); SPD.buf = SPD.buf.filter(x => Date.now() - x.t <= 10000); spdDraw(); }
async function spdToggle(on) { SPD.on = on; store.set('spd', on ? '1' : '');
  if (on) { if (!navigator.geolocation) { alert('This phone can\'t give a GPS position.'); SPD.on = false; return; }
    SPD.id = navigator.geolocation.watchPosition(spdFix, e => { const d = $('#spd'); if (d) d.innerHTML = '<div style="font-size:13px">' + (e.code === 1 ? 'Location blocked: allow location for this app in the phone settings.' : 'No GPS signal yet') + '</div>'; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    SPD.tick = setInterval(spdDraw, 1000); try { SPD.wl = await navigator.wakeLock.request('screen'); } catch (_) {} }
  else { if (SPD.id != null) navigator.geolocation.clearWatch(SPD.id); clearInterval(SPD.tick); SPD.id = null; SPD.buf = []; SPD.last = null; try { SPD.wl && SPD.wl.release(); } catch (_) {} SPD.wl = null; }
  spdDraw(); drawJobs(); }
document.addEventListener('visibilitychange', async () => { if (SPD.on && document.visibilityState === 'visible') { try { SPD.wl = await navigator.wakeLock.request('screen'); } catch (_) {} } });
if (store.get('spd', '') || location.hash === '#feed') setTimeout(() => spdToggle(true), 500);

/* ---------- spray / application builder: one tank mix or spreading, made of sections ---------- */
const SECS = { N: 'Fertiliser', D: 'Disease control', I: 'Insect control', W: 'Weed & grass control' };
const HOW = { N: [['F', 'Foliar spray on the trees'], ['G', 'Granular, spread on the ground'], ['L', 'Fertigation, through the drippers']], D: [['tree', 'Sprayed on the trees'], ['ground', 'On the ground']], I: [['tree', 'Sprayed on the trees'], ['ground', 'On the ground / grass under the trees']], W: [['ground', 'On the ground around the trees']] };
const TGT = { D: 'Disease, e.g. scab', I: 'Pest, e.g. stink bug, chafer beetle', W: 'Weeds or grass, e.g. kikuyu' };
const secOf = p => { const c = p.cat || 'F'; return /[FGL]/.test(c) ? 'N' : c; };
const onOf = c => c === 'G' ? 'ground' : c === 'L' ? 'irrigation' : c === 'W' ? 'ground' : 'tree';
const typeOf = P => { const c = [...new Set(P.map(p => p.cat || 'F'))]; return c.length === 1 ? c[0] : 'M'; };
const UNITS = ['kg/ha', 'L/ha', 'kg/tree', 'g/tree', 'L/tree', 'mL/tree', 'kg/100 L', 'mL/100 L', 'g/100 L', 'kg or L/ha'];
function mkProd(box, v = {}, plan) { const d = document.createElement('div'); d.className = 'row prod';
  d.innerHTML = `<label>Product or element<input name="p" list="plist" placeholder="e.g. Zinc, MgSO4, Tilt"></label><label>Rate<input name="rate" inputmode="decimal"></label><label>Unit<select name="unit">${UNITS.map(u => `<option>${u}</option>`).join('')}</select></label><button type="button" class="x" aria-label="Remove product">×</button>
  ${plan ? '' : `<label class="pt">In each tank<input name="pt" inputmode="decimal" placeholder="kg or L"></label><p class="calc small"></p>`}${plan ? `<label>Orchard<select name="where"><option value="both">P1 + P2</option><option>P1</option><option>P2</option></select></label><label>Pass<select name="mv"></select></label>` : ''}<p class="warn small" hidden></p>`;
  const q = n => d.querySelector(`[name=${n}]`); q('p').value = v.p || ''; q('rate').value = v.rate || ''; if (v.unit) { if (!UNITS.includes(v.unit)) q('unit').add(new Option(v.unit)); q('unit').value = v.unit; } else q('unit').value = box.closest('.sec').dataset.s === 'N' && box.closest('.sec').querySelector('[name=how]').value === 'G' ? 'kg/ha' : 'L/ha';
  if (plan) { q('where').value = v.where || 'both'; q('mv').onchange = e => movePass(d, e.target.value); }
  d.querySelector('.x').onclick = () => { d.remove(); passNums(); }; q('p').addEventListener('change', () => sapaRow(d)); if (v.per_tank && q('pt')) q('pt').value = v.per_tank; if (!plan && v.where && v.where !== 'both') { d.dataset.where = v.where; q('p').insertAdjacentHTML('afterend', `<span class="small muted">${esc(v.where)} only</span>`); } box.append(d); sapaRow(d); return d; }
function mkSec(host, s, o = {}, plan) { const el = document.createElement('div'); el.className = 'sec s' + s; el.dataset.s = s;
  el.innerHTML = `<div class="sech"><b>${SECS[s]}</b><button type="button" class="x" aria-label="Remove section">×</button></div>
  <label>How<select name="how">${HOW[s].map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>${s !== 'N' ? `<label>Target<input name="target" placeholder="${TGT[s]}"></label>` : ''}<div class="prs"></div><button type="button" class="btn alt sm" data-addp>+ Product</button>`;
  const how = el.querySelector('[name=how]'); if (o.how) how.value = o.how; if (o.target && el.querySelector('[name=target]')) el.querySelector('[name=target]').value = o.target;
  el.querySelector('.sech .x').onclick = () => { el.remove(); passNums(); }; el.querySelector('[data-addp]').onclick = () => { mkProd(el.querySelector('.prs'), {}, plan); passNums(); };
  el.addEventListener('change', e => { if (e.target.name === 'how' || e.target.name === 'target') el.querySelectorAll('.prod').forEach(sapaRow); });
  host.append(el); (o.products && o.products.length ? o.products : [{}]).forEach(v => mkProd(el.querySelector('.prs'), v, plan)); passNums(); return el; }
function readSecs(host) { const out = []; host.querySelectorAll('.sec').forEach(el => { const s = el.dataset.s, how = el.querySelector('[name=how]').value, t = el.querySelector('[name=target]');
  el.querySelectorAll('.prod').forEach(r => { const q = n => r.querySelector(`[name=${n}]`); const p = q('p').value.trim(); if (!p) return; const cat = s === 'N' ? how : s;
    out.push({ p, rate: q('rate').value.trim(), unit: q('unit').value, ...(q('pt') && q('pt').value.trim() ? { per_tank: q('pt').value.trim() } : {}), cat, on: s === 'N' ? onOf(how) : how, target: t ? t.value.trim() : '', ...(q('where') ? { where: q('where').value } : r.dataset.where ? { where: r.dataset.where } : {}) }); }); }); return out; }
function fillSecs(host, P, plan) { host.innerHTML = ''; const G = new Map(); (P || []).forEach(p => { const s = secOf(p), how = s === 'N' ? (p.cat || 'F') : (p.on || (s === 'W' ? 'ground' : 'tree')), k = s + '|' + how + '|' + (p.target || ''); if (!G.has(k)) G.set(k, { s, how, target: p.target || '', products: [] }); G.get(k).products.push(p); });
  [...G.values()].sort((a, b) => 'NDIW'.indexOf(a.s) - 'NDIW'.indexOf(b.s)).forEach(g => mkSec(host, g.s, g, plan)); }
function addSecBar(host, plan) { const b = document.createElement('div'); b.className = 'addsec'; b.innerHTML = Object.entries(SECS).map(([k, n]) => `<button type="button" class="btn alt sm" data-s="${k}">+ ${n.replace(' control', '')}</button>`).join(''); b.onclick = e => { const x = e.target.closest('[data-s]'); if (x) mkSec(host, x.dataset.s, {}, plan); }; host.after(b); }
// how an application's products read in the history and plans
function rigLine(a) { const r = a.rig; if (!r || !r.equip) return ''; return `<div class="small" style="margin:4px 0">${esc(EQUIP[r.equip] || r.equip)}${r.tank_l ? ` · ${r.tank_l} L tank` : ''}${r.tanks ? ` × ${rF1(r.tanks)} tanks` : ''}${r.ha ? ` · ${rF1(r.ha)} ha` : ''}${r.tank_l && r.tanks && r.ha ? ` · <b>${rF1(r.tank_l * r.tanks / r.ha)} L water/ha</b>` : ''}</div>`; }
function prodLines(P, fallback, badge, rig) { const G = new Map(); (P || []).forEach(p => { const c = p.cat || fallback || 'F', k = c + '|' + (p.target || '') + '|' + (p.on || ''); if (!G.has(k)) G.set(k, { c, t: p.target, on: p.on, L: [] }); G.get(k).L.push(p); });
  return [...G.values()].map(g => `<div class="pline"><span class="tag ${esc(g.c)}">${esc(catName(g.c))}</span>${g.t ? ` <i>${esc(g.t)}</i>` : ''}${g.on && /[DI]/.test(g.c) ? ` <span class="small muted">${g.on === 'ground' ? 'on ground' : 'on trees'}</span>` : ''}<div class="prods">${g.L.map(p => `<span><b>${esc(p.p)}</b> ${esc(p.rate)} ${esc(p.unit || '')}${p.where && p.where !== 'both' ? ' · ' + esc(p.where) : ''}${badge && p.orig ? ` <span class="small ok">🔒 in place of ${esc(p.orig.p)}</span>` : badge && p.swap ? ' <span class="small warn">replacement waiting for confirmation</span>' : ''}${p.per_tank ? ` · ${esc(p.per_tank)} ${esc(rUbase(p.unit))}/tank` : ''}${badge && PEST(g.c) ? sapaBadge(p.p) : ''}${rig && p.per_tank && rig.tanks ? (() => { const t = rigCheck(p, rig.tank_l, rig.tanks, rig.ha); const m = t.match(/= ([^⚠✓]*?)(?: ✓| ⚠|$)/); return /⚠/.test(t) ? ` <span class="warn small">${esc(t.slice(t.indexOf('=') + 2).replace(/ At .*/, ''))}</span>` : /✓/.test(t) ? ` <span class="ok small">✓ ${esc(m ? m[1] : '')}</span>` : ''; })() : ''}</span>`).join('')}</div></div>`).join(''); }

const AF = $('#af'); addSecBar($('#secs')); mkSec($('#secs'), 'N');
/* ---------- sprayer, tanks and the check back to litres or kg per hectare ---------- */
const EQUIP = { kubota: 'Kubota boom, one side (2 m)', bakkie: 'Bakkie Sakkie', trailer: 'Trailer Pressure Sprayer', spreader: 'Fertiliser spreader', hand: 'By hand', irrigation: 'Through the irrigation' };
const TANKED = e => e === 'bakkie' || e === 'trailer';
const rNum = v => { const n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) ? n : null; };
const rF1 = n => n == null ? '' : (Math.abs(n) >= 100 ? Math.round(n).toLocaleString('en-ZA') : (Math.round(n * 100) / 100).toString());
const rUbase = u => String(u || '').split('/')[0].trim() || 'kg or L';
const haOf = (where, blocks) => { const H = b => BLK[b] ? BLK[b][0] : 0; const s = L => Math.round(L.reduce((a, b) => a + H(b), 0) * 100) / 100;
  return where === 'P1' ? s([1, 2, 3]) : where === 'P2' ? s([4, 5, 6]) : where === 'blocks' ? s(String(blocks || '').split(/\D+/).map(Number).filter(n => n >= 1 && n <= 6)) : s([1, 2, 3, 4, 5, 6]); };
const tankL = () => AF.tank.value === 'other' ? rNum(AF.tanko.value) : rNum(AF.tank.value);
// works out what actually went on, from the amount per tank, number of tanks and hectares
function rigCheck(p, tank, tanks, ha, expT) { const pt = rNum(p.per_tank), rate = rNum(p.rate), u = p.unit || '', b = rUbase(u); if (pt == null && !(rate && tank && ha)) return '';
  if (/\/100 ?L/i.test(u)) { if (pt == null || !tank) return rate && tank ? `Put ${rF1(rate * tank / 100)} ${b} in each tank.` : ''; const c = pt / (tank / 100); return `${rF1(pt)} ${b} per ${tank} L tank = ${rF1(c)} ${u}` + (rate ? rCmp(c, rate) : ''); }
  if (/\/ha$/i.test(u)) { if (pt == null) { const T2 = tanks || expT; return rate && T2 && ha ? `Put ${rF1(rate * ha / T2)} ${b} in each tank (${rF1(rate)} ${u} over ${rF1(ha)} ha in ${tanks ? rF1(tanks) : 'about ' + Math.round(T2 * 10) / 10} tanks).` : ''; }
    let t = ''; if (tanks && ha) { const tot = pt * tanks, act = tot / ha; t = `Total ${rF1(tot)} ${b} over ${rF1(ha)} ha = ${rF1(act)} ${u}` + (rate ? rCmp(act, rate) : ''); }
    if (rate && ha) t += `${t ? ' ' : ''}At ${rF1(pt)} ${b} a tank, ${Math.round(rate * ha / pt * 10) / 10} tanks give the planned ${rF1(rate)} ${u}.`; return t; }
  return pt != null && tanks ? `Total ${rF1(pt * tanks)} ${b}.` : ''; }
const rCmp = (act, rate) => { const d = (act - rate) / rate * 100; return Math.abs(d) <= 10 ? ` ✓ on target (planned ${rF1(rate)})` : ` ⚠ ${Math.round(Math.abs(d))}% ${d < 0 ? 'under' : 'over'} the planned ${rF1(rate)}`; };
function rigCalc() { const e = AF.equip.value, tk = TANKED(e); $('#tankrow').hidden = !tk; $('#pwl').hidden = !tk; $('#tanko').hidden = AF.tank.value !== 'other'; $$('#secs .pt, #secs .calc').forEach(x => { if (x.hidden !== !tk) x.hidden = !tk; });
  const tank = tankL(), tanks = rNum(AF.tanks.value), ha = rNum(AF.ha.value), pw = rNum(AF.pwater.value), expT = tank && ha && pw ? ha * pw / tank : null; let h = '';
  if (tk && expT && !tanks) h = `At ${rF1(pw)} L/ha over ${rF1(ha)} ha you'll need about <b>${Math.round(expT * 10) / 10} tanks</b> of ${tank} L. Fill in how much of each product goes into a tank, and the tanks sprayed when you finish.`;
  if (tk && tank && tanks) { const w = tank * tanks; h = `Water: ${rF1(tanks)} × ${tank} L = <b>${rF1(w)} L</b>${ha ? ` over ${rF1(ha)} ha = <b>${rF1(w / ha)} L/ha</b>` : ''}.`; }
  if ($('#rigcalc').innerHTML !== h) $('#rigcalc').innerHTML = h;
  $$('#secs .prod').forEach(r => { const c = r.querySelector('.calc'); if (!c) return; const q = n => r.querySelector(`[name=${n}]`); const u = q('unit').value; r.querySelector('.pt').firstChild.textContent = `In each tank (${rUbase(u)})`;
    const t = tk ? (() => { const w = r.dataset.where, h2 = w && AF.where.value === 'both' ? haOf(w) : ha, f = h2 && ha ? h2 / ha : 1; return rigCheck({ per_tank: q('pt').value, rate: q('rate').value, unit: u }, tank, tanks && tanks * f, h2, expT && expT * f) + (f !== 1 ? ` (${w} only: ${rF1(h2)} ha)` : ''); })() : ''; if (c.textContent !== t) c.textContent = t; const cl = 'calc small' + (/⚠/.test(t) ? ' warnc' : /✓/.test(t) ? ' okc' : ''); if (c.className !== cl) c.className = cl; }); }
const setHa = () => { AF.ha.value = haOf(AF.where.value, AF.blocks.value) || ''; };
AF.equip.value = store.get('equip', 'bakkie'); AF.tank.value = store.get('tank5', '500'); setHa();
AF.addEventListener('input', rigCalc); AF.addEventListener('change', e => { if (e.target.name === 'where' || e.target.name === 'blocks') setHa(); if (e.target.name === 'equip') store.set('equip', AF.equip.value); if (e.target.name === 'tank') store.set('tank5', AF.tank.value); rigCalc(); });
new MutationObserver(rigCalc).observe($('#secs'), { childList: true, subtree: true }); rigCalc(); setTimeout(loadDraft, 0);
/* the form keeps itself while she sprays, so the tank doses she typed at the start are still there when she enters the tanks at the end */
const AFF = ['date', 'where', 'blocks', 'equip', 'tank', 'tanko', 'tanks', 'ha', 'pwater', 'water', 'by', 'note'];
let draftT = null; function saveDraft() { clearTimeout(draftT); draftT = setTimeout(() => { const d = { planItem: AF.dataset.planItem || '', products: readSecs($('#secs')), at: Date.now() }; AFF.forEach(k => d[k] = AF[k].value); store.set('afDraft', d); }, 400); }
function clearDraft() { clearTimeout(draftT); store.set('afDraft', null); }
function loadDraft() { const d = store.get('afDraft', null); if (!d || !(d.products || []).some(x => x.p && x.rate) || (d.at && Date.now() - d.at > 3 * 864e5)) { if (d) clearDraft(); return; } AFF.forEach(k => { if (d[k] != null) AF[k].value = d[k]; }); $('#bl').hidden = AF.where.value !== 'blocks'; fillSecs($('#secs'), d.products);
  if (d.planItem) { AF.dataset.planItem = d.planItem; $('#afpick').value = d.planItem; } $('#afdraft').hidden = false; $('#afdraft').innerHTML = 'Your unfinished spray is still here. Add the tanks sprayed when you finish, then Save. <button type="button" class="btn alt sm" id="afnew">Start a new spray instead</button>'; $('#afnew').onclick = () => clearForm(); rigCalc(); }
AF.addEventListener('input', saveDraft); AF.addEventListener('change', saveDraft);
$('#afclear').onclick = e => { if (!confirmOnce(e.target, 'Tap again to clear the whole form')) return; clearForm(); };
function clearForm() { clearDraft(); delete AF.dataset.planItem; AF.reset(); AF.date.value = today(); $('#afpick').value = ''; $('#afplan').hidden = true; $('#afdraft').hidden = true; fillSecs($('#secs'), []); mkSec($('#secs'), 'N'); AF.equip.value = store.get('equip', 'bakkie'); AF.tank.value = store.get('tank5', '500'); setHa(); rigCalc(); setTimeout(clearDraft, 450); $('#am').textContent = 'Form cleared.'; }
const passLabel = (it, pl) => { const P = it.products || []; const k = [...new Set(P.map(p => secOf(p)))].map(x => ({ N: P.some(p => p.cat === 'G') && !P.some(p => p.cat === 'F') ? 'Granular' : 'Fertiliser', D: 'Disease', I: 'Insects', W: 'Weeds' }[x])).join(' + ');
  return `${pl ? pl.title : 'Plan'} · ${it.seq}: ${k}`; };
function fillPick() { const sel = $('#afpick'); if (!sel) return; const cur = AF.dataset.planItem || sel.value; const open = rows.plans.filter(p => p.status === 'open');
  const opts = open.flatMap(pl => rows.plan_items.filter(i => i.plan_id === pl.id && i.status !== 'done').sort((a, b) => a.seq - b.seq).map(i => `<option value="${esc(i.id)}">${esc(passLabel(i, pl))}</option>`));
  const R = rows.plans.filter(p => p.status === 'recipe').sort((a, b) => String(a.title).localeCompare(String(b.title)));
  sel.innerHTML = '<option value="">Not from a plan</option>' + (R.length ? '<optgroup label="Saved sprays">' + R.map(r => `<option value="rec:${esc(r.id)}">${esc(r.title)}</option>`).join('') + '</optgroup>' : '') + JOBS.map(j => `<option value="job:${j.id}">Spray job: ${esc(j.name)}</option>`).join('') + opts.join(''); sel.value = cur; if (sel.value !== cur) sel.value = ''; }
function loadPass(id) { const it = rows.plan_items.find(i => i.id === id), pl = it && rows.plans.find(p => p.id === it.plan_id); const f = AF; if (!it) return;
  f.reset(); f.date.value = today(); const ws = [...new Set((it.products || []).map(p => p.where || 'both'))]; f.where.value = ws.length === 1 ? ws[0] : 'both'; $('#bl').hidden = true;
  fillSecs($('#secs'), (it.products || []).map(p => ({ ...p, cat: p.cat || it.cat }))); f.equip.value = (it.products || []).every(p => p.cat === 'G') ? 'spreader' : store.get('equip', 'bakkie'); f.tank.value = store.get('tank5', '500'); if (it.water) f.pwater.value = it.water; setHa();
  f.note.value = `${pl ? pl.title + ', ' : ''}pass ${it.seq}${ws.length > 1 ? ' (' + (it.products || []).map(p => p.p + ': ' + whereName(p.where)).join('; ') + ')' : ''}`;
  f.dataset.planItem = it.id; fillPick(); $('#afpick').value = it.id; $('#afplan').hidden = false; $('#afplan').textContent = `Spraying pass ${it.seq} of "${pl ? pl.title : 'plan'}". Put in how much of each product goes into a tank, spray, then add the tanks sprayed and Save.`; rigCalc(); saveDraft(); }
$('#afpick').addEventListener('change', e => { e.stopPropagation(); $('#afrec').hidden = !e.target.value.startsWith('rec:'); if (e.target.value.startsWith('rec:')) { loadRecipe(e.target.value.slice(4)); return; } if (e.target.value.startsWith('job:')) { const id0 = e.target.value.slice(4); e.target.value = ''; OPEN['job:' + id0] = true; drawJobs(); $('#jobl').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } if (e.target.value && passLogs({ id: e.target.value }).length) { goPass(e.target.value); e.target.value = ''; return; } if (e.target.value) loadPass(e.target.value); else { delete AF.dataset.planItem; $('#afplan').hidden = true; saveDraft(); } });
/* saved sprays: a named mix kept for later (stored as a plan marked 'recipe') */
function loadRecipe(id) { const r = rows.plans.find(p => p.id === id); if (!r || !r.rec) return; const c = r.rec;
  delete AF.dataset.planItem; $('#afplan').hidden = true; AF.date.value = today();
  if (c.where) { AF.where.value = c.where; $('#bl').hidden = c.where !== 'blocks'; } if (c.blocks) AF.blocks.value = c.blocks;
  if (c.equip) AF.equip.value = c.equip; if (c.tank) { if (![...AF.tank.options].some(o => o.value === String(c.tank))) AF.tank.value = 'other', AF.tanko.value = c.tank; else AF.tank.value = String(c.tank); } if (c.pwater) AF.pwater.value = c.pwater;
  fillSecs($('#secs'), c.products || []); setHa(); if (c.blocks) AF.ha.value = haOf(AF.where.value, AF.blocks.value) || ''; rigCalc(); saveDraft();
  $('#afdraft').hidden = false; $('#afdraft').textContent = `Loaded "${r.title}". Check the rates, fill in what goes into each tank, then Save.`; }
$('#afsave').onclick = () => { const P = readSecs($('#secs')).map(({ per_tank, ...p }) => p); if (!P.length) { $('#am').textContent = 'Add the products first.'; return; }
  const name = (prompt('Name for this spray (e.g. "Scab spray, Tilt + Score"):') || '').trim(); if (!name) return;
  const old = rows.plans.find(p => p.status === 'recipe' && String(p.title).toLowerCase() === name.toLowerCase());
  const rec = { products: P, where: AF.where.value, blocks: AF.blocks.value, equip: AF.equip.value, tank: AF.tank.value === 'other' ? AF.tanko.value : AF.tank.value, pwater: AF.pwater.value };
  if (old) queue('plans', 'update', { id: old.id, rec, plan_date: today() }); else queue('plans', 'insert', { id: uuid(), title: name, source: 'Saved spray', plan_date: today(), status: 'recipe', rec });
  $('#am').textContent = `Saved as "${name}". Pick it next time under "Which spray is this?".`; };
$('#afrecdel').onclick = e => { const v = $('#afpick').value; if (!v.startsWith('rec:') || !confirmOnce(e.target, 'Tap again to delete this saved spray')) return; queue('plans', 'delete', { id: v.slice(4) }); $('#afpick').value = ''; $('#afrec').hidden = true; };
function rigOf() { const e = AF.equip.value; return TANKED(e) ? { equip: e, tank_l: tankL(), tanks: rNum(AF.tanks.value), ha: rNum(AF.ha.value) } : { equip: e, ha: rNum(AF.ha.value) }; }
AF.where.onchange = e => $('#bl').hidden = e.target.value !== 'blocks';
AF.date.value = today(); $('#rf').date.value = today();
AF.onsubmit = e => { e.preventDefault(); const f = e.target; const products = readSecs($('#secs')); if (!products.length) { $('#am').textContent = 'Add at least one product.'; return; }
  const id = uuid(), pi = f.dataset.planItem || null; const tg = [...new Set(products.map(p => p.target).filter(Boolean))].join(', ');
  queue('apps', 'insert', { id, app_date: f.date.value, type: typeOf(products), area: f.where.value, blocks: f.where.value === 'blocks' ? f.blocks.value.split(/\D+/).map(Number).filter(n => n >= 1 && n <= 6) : [], products, rig: rigOf(), water: f.water.value.trim() || (() => { const r = rigOf(); return r.tank_l && r.tanks && r.ha ? rF1(r.tank_l * r.tanks / r.ha) : ''; })(), applied_by: f.by.value.trim(), note: f.note.value.trim(), target: tg, plan_item: pi });
  if (pi) queue('plan_items', 'update', { id: pi, status: 'done', done_app: id, done_at: new Date().toISOString(), done_by: (f.by.value.trim() || (user && user.email) || '') });
  clearDraft(); $('#afdraft').hidden = true; $('#afpick').value = ''; $('#am').textContent = pi ? 'Saved and ticked off on the plan.' : 'Saved.'; delete f.dataset.planItem; $('#afplan').hidden = true; f.reset(); f.date.value = today(); $('#bl').hidden = true; fillSecs($('#secs'), []); mkSec($('#secs'), 'N'); AF.equip.value = store.get('equip', 'bakkie'); AF.tank.value = store.get('tank5', '500'); setHa(); rigCalc(); };

/* ---------- plans (fertiliser, disease, insect and weed programmes) ---------- */
const KINDS = [['G', 'Granular'], ['F', 'Foliar nutrition'], ['L', 'Fertigation'], ['D', 'Disease'], ['I', 'Insects / pests'], ['W', 'Weeds & grass']];
const whereName = w => w === 'both' || !w ? 'P1 + P2' : w;
function drawPlans() { const el = $('#planl'); if (!el) return; if (typing()) { FPEND = true; return; } const P = [...rows.plans.filter(p => p.status !== 'recipe')].sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || String(b.plan_date).localeCompare(String(a.plan_date)));
  const open = [], fin = [...JDONE];
  P.forEach(pl => { const I = rows.plan_items.filter(i => i.plan_id === pl.id).sort((a, b) => a.seq - b.seq || String(a.cat).localeCompare(b.cat)); const left = I.filter(i => i.status !== 'done'), dn = I.filter(i => i.status === 'done'), over = pl.status !== 'open' || (I.length && !left.length);
    const lastD = dn.map(i => String(i.done_at || '').slice(0, 10)).sort().pop() || pl.plan_date || ''; let nf = 0; const nm2 = new Map(I.map(i => [i.id, passProds(i).every(p => p.cat === 'G') ? 'Granular' : passProds(i).every(p => p.cat === 'L') ? 'Fertigation' : `${passProds(i).some(p => p.cat === 'F') ? 'Foliar spray' : 'Spray'} ${++nf}`]));
    const nxt = left.find(i => passLogs(i).length) || left[0];
    const card = `<details class="plan spl" ${dk('plan:' + pl.id, !over && !open.length)}><summary><b>${over ? '✓ ' : ''}${esc(pl.title || 'Plan')}</b><div class="small muted">${over ? (left.length ? `Closed · ${dn.length} of ${I.length} done` : `All ${I.length} done · last ${esc(lastD)}`) : `${dn.length} of ${I.length} done${nxt ? ` · next: ${esc(nm2.get(nxt.id))}` : ''}`}${pl._pending ? ' · waiting to send' : ''}</div></summary>
    <div class="small muted">${esc(pl.source || '')} · ${esc(pl.plan_date || '')}</div>${pl.note ? `<div class="small" style="margin-top:4px">${esc(pl.note)}</div>` : ''}
    ${[...left, ...dn].map(i => passCard(i, pl, nm2.get(i.id), i === nxt)).join('')}
    <details class="small" ${dk('ord:' + pl.id)}><summary><b>What to order</b></summary>${orderTable(pl.rec && pl.rec.length && !I.some(i => (i.products || []).some(p => p.orig)) ? pl.rec : sumProds(I.flatMap(i => passProds(i))))}</details>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${pl.status === 'open' ? (left.length ? `<button class="btn alt sm" data-pclose="${esc(pl.id)}">Close plan</button>` : '') : `<button class="btn alt sm" data-popen="${esc(pl.id)}">Reopen</button>`}<button class="btn alt sm" data-pdel="${esc(pl.id)}">Delete</button></div></details>`;
    if (over) fin.push({ d: lastD, h: card }); else open.push(card); });
  el.innerHTML = open.join('') || '<p class="muted small">No plan waiting. Tap "New plan", or import a Shortlands workbook under Leaf sap to start from its recommendation.</p>';
  $('#donel').innerHTML = fin.sort((a, b) => String(b.d).localeCompare(String(a.d))).map(x => x.h).join('') || '<p class="muted small">Nothing finished yet.</p>'; }
/* ---------- product check: match what the shop has to what the plan asks for, element by element ---------- */
const ELS = { Zn: 'zinc', Cu: 'copper', Mn: 'manganese', Fe: 'iron', B: 'boron', Mo: 'molybdenum', Ni: 'nickel', Co: 'cobalt', N: 'nitrogen', P: 'phosphorus', K: 'potassium', Ca: 'calcium', Mg: 'magnesium', S: 'sulphur', Si: 'silicon', Na: 'sodium' };
const BASES = ['g/kg', 'g/L', '% m/m', '% m/v', 'mg/kg', 'mg/L'];
let SW = null; // the product being checked now: { id: pass, ix: product number, ... }
const baseU = f => f === 'solid' ? 'kg' : 'L';
/* grams of an element in one litre (liquid) or one kilogram (solid); null when the label basis needs a density we don't have */
function strength(x, form, dens) { const v = rNum(x.v); if (v == null || v < 0) return null; const byVol = /L$|m\/v/.test(x.b), g = x.b === 'g/kg' || x.b === 'g/L' ? v : /^%/.test(x.b) ? v * 10 : v / 1000;
  if (form === 'solid') return byVol ? null : g; if (byVol) return g; const d = rNum(dens); return d > 0 ? g * d : null; }
const strOf = (s, el) => { const x = (s.an || []).find(y => y.e === el); return x ? strength(x, s.form, s.dens) : null; };
/* planned product per hectare, in litres or kilograms */
function planPerHa(p, lha) { const r = rNum(p.rate); if (r == null) return null; const q = perMix({ r, unit: p.unit }, lha, lha, p.where === 'P2' ? 'P2' : 'P1'); return /^(g|ml)$/i.test(rUbase(p.unit)) ? q / 1000 : q; }
const g1 = n => n == null ? '–' : n >= 1000 ? (Math.round(n / 10) / 100) + ' kg' : n >= 10 ? Math.round(n) + ' g' : (Math.round(n * 100) / 100) + ' g';
function swCalc(w, j) { const src = w.src0, lha = lhaAt(j), rh = planPerHa(src, lha), rs = strOf(w.ref, w.el), ns = strOf(w.nw, w.el); const need = rNum(w.need) > 0 ? rNum(w.need) : rh != null && rs != null ? rh * rs : null;
  return { lha, rh, rs, ns, need, dose: need != null && ns > 0 ? Math.round(need / ns * 100) / 100 : null }; }
const guessEl = name => Object.keys(ELS).find(e => new RegExp(`(^|[^A-Za-z])${e}([^a-z]|$)`).test(name)) || Object.entries(ELS).filter(([e]) => e.length > 1 || e === 'B').map(([e, n]) => [e, n]).find(([e, n]) => new RegExp(n, 'i').test(name))?.[0] || (/^ureum|urea/i.test(name) ? 'N' : 'Zn');
const inName = (name, e) => new RegExp(`(^|[^A-Za-z])${e}([^a-z]|$)`).test(name) || new RegExp(ELS[e], 'i').test(name);
function swOpen(id, ix) { const it = rows.plan_items.find(i => i.id === id); if (!it) return; const p = passProds(it)[ix], o = p.orig ? { ...p, ...p.orig } : p, s = p.swap;
  let ref = null; rows.plan_items.forEach(i => (i.products || []).forEach(x => { const n = x.orig ? x.orig.p : x.p; if (!ref && x.swap && x.swap.ref && normP(n) === normP(o.p)) ref = x.swap.ref; }));
  const el = s ? s.el : guessEl(o.p), c = x => JSON.parse(JSON.stringify(x));
  SW = { id, ix, src0: { p: o.p, rate: o.rate, unit: o.unit, where: p.where }, el, need: s ? s.need || '' : '', name: s ? s.p : '', nw: s ? c(s.nw) : { form: 'liquid', dens: '', an: [{ e: el, v: '', b: 'g/kg' }] }, ref: c((s && s.ref) || ref || { form: /^(kg|g)$/i.test(rUbase(o.unit)) ? 'solid' : 'liquid', dens: '', an: [{ e: el, v: '', b: 'g/kg' }] }), info: s ? s.info || null : null, by: s && s.by || '', who: 'Freddie', msg: '', blob: null, busy: false };
  OPEN['pass:' + id] = true; OPEN['sw:' + id] = true; drawJobs(); const el2 = $('#swbox'); if (el2) el2.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function anTable(s, w) { return `<div class="cols"><label>Type<select data-sf="${w}.form"><option value="liquid" ${s.form === 'liquid' ? 'selected' : ''}>Liquid</option><option value="solid" ${s.form === 'solid' ? 'selected' : ''}>Powder or granules</option></select></label>${s.form === 'liquid' ? `<label>Density (kg per L)<input inputmode="decimal" data-sf="${w}.dens" value="${esc(s.dens || '')}" placeholder="e.g. 1.35"></label>` : ''}</div>
  ${s.an.map((x, n) => `<div class="anr"><select data-sf="${w}.an.${n}.e" aria-label="Element">${Object.keys(ELS).map(e => `<option ${e === x.e ? 'selected' : ''}>${e}</option>`).join('')}</select><input inputmode="decimal" data-sf="${w}.an.${n}.v" value="${esc(x.v)}" placeholder="amount" aria-label="Amount on the label"><select data-sf="${w}.an.${n}.b" aria-label="Unit">${BASES.map(b => `<option ${b === x.b ? 'selected' : ''}>${b}</option>`).join('')}</select><button type="button" class="x" data-sdel="${w}.${n}" aria-label="Remove">×</button></div>`).join('')}
  <button type="button" class="btn alt sm" data-sadd="${w}">+ Element</button>`; }
const needDens = s => s.form === 'liquid' && !(rNum(s.dens) > 0) && s.an.some(x => x.v !== '' && /kg|m\/m/.test(x.b));
function swResult(w, j, it) { const c = swCalc(w, j), u = baseU(w.nw.form), ou = baseU(w.ref.form), nm = ELS[w.el]; let h = '';
  if (needDens(w.nw) || needDens(w.ref)) h += `<p class="warn small">The label gives ${nm} per kilogram but you measure a liquid in litres, so the density (kg per litre) is needed. It is on the label or the safety sheet.</p>`;
  if (c.need == null) return h + `<p class="small muted">Fill in how much ${nm} is in ${esc(w.src0.p)}, or type in the grams of ${nm} per hectare Freddie wants.</p>`;
  h += `<div class="small"><b>${esc(nm[0].toUpperCase() + nm.slice(1))} needed:</b> ${rNum(w.need) > 0 ? `${g1(c.need)} per ha, as given by Freddie` : `${esc(w.src0.rate)} ${esc(w.src0.unit)} × ${g1(c.rs)} per ${ou} = <b>${g1(c.need)} per ha</b>`}</div>`;
  if (c.dose == null) return h + `<p class="small muted">Now fill in how much ${nm} is in the product you can get.</p>`;
  const tl = jobSet(j).tl, others = (it.products || []).filter((x, n) => n !== w.ix);
  h += `<div class="swdose">Use <b>${c.dose} ${u}/ha</b> of ${esc(w.name || 'this product')}<div class="small">${g1(c.ns)} ${nm} per ${u} · ${fmtQ(perMix({ r: c.dose, unit: u + '/ha' }, tl, c.lha), u)} in each ${tl} L tank at ${c.lha} L/ha · about ${rF1(Math.ceil(c.dose * haOf(w.src0.where || 'both')))} ${u} for the job</div></div>`;
  h += `<table class="tbl"><tr><th>Goes on per ha</th><th>Planned</th><th>This product</th></tr>${[...new Set([...w.nw.an, ...w.ref.an].filter(x => x.v !== '').map(x => x.e))].map(e => { const a = strOf(w.ref, e), b = strOf(w.nw, e), pl = e === w.el ? c.need : a != null && c.rh != null ? a * c.rh : null, got = b != null ? b * c.dose : null, also = e !== w.el && b ? others.filter(x => inName(x.p, e)).map(x => x.p) : []; return `<tr><td>${ELS[e]} (${e})${also.length ? `<div class="warn small">also in ${esc(also.join(', '))}</div>` : ''}</td><td>${g1(pl)}</td><td><b>${g1(got)}</b>${e === w.el ? ' ✓' : got && !pl ? ' <span class="small">extra</span>' : ''}</td></tr>`; }).join('')}</table>`;
  const mx = w.info && rNum(w.info.max_per_ha), m1 = w.info && rNum(w.info.max_per_100l); if (mx && c.dose > mx * 1.001) h += `<p class="warn small">⚠ The label maximum found is ${mx} ${u}/ha. This dose is above it. Don't lock it in unless the manufacturer agrees in writing.</p>`;
  if (m1 && c.dose / c.lha * 100 > m1 * 1.001) h += `<p class="warn small">⚠ The label maximum strength found is ${m1} ${u} per 100 L of water; this mix is ${rF1(c.dose / c.lha * 100)}. Too strong can burn the leaves: use more water or split the spray.</p>`;
  if (!mx && !m1) h += '<p class="small muted">No label maximum is recorded here. Ask about the highest safe rate for pecans when you confirm.</p>'; return h; }
const safeUrl = u => /^https?:\/\//i.test(String(u || ''));
function swCard(i, j) { const w = SW; if (!w || w.id !== i.id) return ''; const c = swCalc(w, j), f = w.info;
  return `<div class="swbox" id="swbox"><div class="sech"><b>Product in place of ${esc(w.src0.p)}</b><button type="button" class="x" data-sx aria-label="Close">×</button></div><div class="small muted">Plan: ${esc(w.src0.rate)} ${esc(w.src0.unit)}</div>
    <h4>1. The product you can get</h4><label>Name on the bottle<input data-sf="name" value="${esc(w.name)}" placeholder="e.g. maker and product name"></label>
    ${w.blob ? `<img src="${w.url}" alt="Photo of the label" class="swph">` : ''}
    <div class="swbt"><label class="btn alt sm swf">📷 ${w.blob ? 'Another photo' : 'Photo of the label'}<input type="file" accept="image/*" data-sph hidden></label><button type="button" class="btn sm" data-slook ${w.busy ? 'disabled' : ''}>${w.busy ? 'Searching… up to 2 minutes' : 'Look it up'}</button></div>
    <p class="small muted">A close, sharp photo of the analysis table works best. Or skip the search and type in the label figures below.</p>
    ${w.msg ? `<p class="small warn" role="status">${esc(w.msg)}</p>` : ''}
    ${f ? `<div class="small swinfo"><b>${esc(f.product || w.name)}</b>${f.maker ? ', ' + esc(f.maker) : ''}${f.reg_no ? ' · reg. ' + esc(f.reg_no) : ''}${f.label_rate ? `<br>Label rate: ${esc(f.label_rate)}` : ''}${f.mixing ? `<br>Mixing: ${esc(f.mixing)}` : ''}${f.notes ? `<br>${esc(f.notes)}` : ''}${(f.sources || []).filter(safeUrl).length ? '<br>Found at: ' + f.sources.filter(safeUrl).slice(0, 4).map((u, n) => `<a href="${esc(u)}" target="_blank" rel="noopener">page ${n + 1}</a>`).join(', ') : ''}<br><b>Check these figures against the bottle.</b></div>` : ''}
    <div class="small" style="margin-top:6px"><b>What's in it (from the label)</b></div>${anTable(w.nw, 'nw')}
    <h4>2. What the plan asks for</h4><label>Match on<select data-sf="el">${Object.entries(ELS).map(([e, n]) => `<option value="${e}" ${e === w.el ? 'selected' : ''}>${n} (${e})</option>`).join('')}</select></label>
    <div class="small" style="margin-top:6px"><b>What's in ${esc(w.src0.p)}</b></div>${anTable(w.ref, 'ref')}
    <label>Or: grams of ${ELS[w.el]} per hectare, if Freddie gives it<input inputmode="decimal" data-sf="need" value="${esc(w.need)}"></label>
    <h4>3. The dose</h4>${swResult(w, j, i)}
    ${c.dose != null ? `<h4>4. Confirm, then lock it in</h4><div class="swbt"><button type="button" class="btn alt sm" data-sask="Freddie">Ask Freddie</button><button type="button" class="btn alt sm" data-sask="maker">Ask the manufacturer</button></div><p class="small muted">Opens a ready message to send on WhatsApp or email, and keeps this product waiting on the plan.</p>
    <label>Confirmed by (name)<input data-sf="by" value="${esc(w.by)}" placeholder="e.g. Freddie Bredenhann"></label><button type="button" class="btn" data-slock style="margin-top:8px">They're happy: lock it into the plan</button>` : ''}</div>`; }
const swRec = (w, j, status) => { const c = swCalc(w, j); return { status, p: w.name.trim(), rate: String(c.dose), unit: baseU(w.nw.form) + '/ha', el: w.el, need: w.need, g_ha: Math.round(c.need), nw: w.nw, ref: w.ref, info: w.info, by: w.by.trim(), at: today() }; };
function swSave(w, j, status) { const it = rows.plan_items.find(i => i.id === w.id); if (!it) return false; const s = swRec(w, j, status), P = (it.products || []).map(x => ({ ...x })), p = P[w.ix];
  if (status === 'locked') P[w.ix] = { ...p, orig: p.orig || { p: p.p, rate: p.rate, unit: p.unit }, p: s.p, rate: s.rate, unit: s.unit, swap: s }; else P[w.ix] = { ...p, ...(p.orig || {}), orig: undefined, swap: s };
  queue('plan_items', 'update', { id: w.id, products: JSON.parse(JSON.stringify(P)) }); return true; }
function swText(w, j, who) { const c = swCalc(w, j), u = baseU(w.nw.form), it = rows.plan_items.find(i => i.id === w.id), oth = (it.products || []).filter((x, n) => n !== w.ix).map(x => `${x.p} ${x.rate} ${x.unit}`);
  const an = w.nw.an.filter(x => x.v !== '').map(x => `${x.e} ${x.v} ${x.b}`).join(', ');
  return `${who === 'Freddie' ? 'Hi Freddie' : 'Good day'}\n\n${who === 'Freddie' ? `I can't always get ${w.src0.p}, so I'd like to check a replacement with you before we spray the pecans.` : `We farm pecans near Bergville and would like to use ${w.name} as a foliar spray. Please check our rate before we spray.`}\n\n${who === 'Freddie' ? `Your plan: ${w.src0.p} at ${w.src0.rate} ${w.src0.unit}\n` : ''}Product: ${w.name} (${an}${w.nw.form === 'liquid' && w.nw.dens ? `, density ${w.nw.dens}` : ''})\nRate to give ${g1(c.need)} ${ELS[w.el]} per ha: ${c.dose} ${u}/ha in ${c.lha} L water/ha\n${oth.length ? `Same tank: ${oth.join(', ')}\n` : ''}\nAre you happy with this rate${oth.length ? ' and with these products in one tank' : ''}, and is there a maximum we should stay under on pecans?\n\nThank you\nDave Bennett, Draken Farming`; }
async function swAsk(who) { const w = SW, j = passJob(w.id); if (!w.name.trim()) { alert('Fill in the product name first.'); return; } const text = swText(w, j, who); swSave(w, j, 'asked');
  try { if (navigator.share) await navigator.share({ text }); else window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener'); } catch (e) { } }
function swPrompt(w) { return `${w.blob ? 'The photo shows the label of a fertiliser or foliar feed product.' + (w.name ? ` The farmer calls it "${w.name}".` : '') + ' Read the label first, then search the internet for the same product to fill in what the photo does not show.' : `Find this fertiliser or foliar feed product: "${w.name}".`} It is for pecan trees in KwaZulu-Natal, South Africa. Prefer the manufacturer's own label or data sheet for the South African version.
Also find the analysis of the product it replaces, "${w.src0.p}"${/agrimicrofix/i.test(w.src0.p) ? ' (the AgriMicroFix range)' : ''}, which the plan uses at ${w.src0.rate} ${w.src0.unit}.
Give elements, not oxides (turn P2O5, K2O, CaO and MgO into P, K, Ca and Mg and say so in notes). Use the label's own unit. Use null for anything you did not find. Reply with a very short sentence and then this JSON:
{"product":"full name","maker":"","reg_no":"","form":"liquid or solid","density_kg_per_l":null,"analysis":[{"el":"Zn","value":0,"basis":"${BASES.join(' or ')}"}],"label_rate":"foliar rate for pecans or tree crops as printed","max_per_ha":null,"max_per_100l":null,"mixing":"what not to mix it with","notes":"anything uncertain, and if the match may be a different product","sources":["https://..."],"replaces":{"found":false,"form":"liquid or solid","density_kg_per_l":null,"analysis":[]}}
max_per_ha and max_per_100l are numbers in L (liquid) or kg (solid) and only from a label.`; }
function swParse(t) { t = String(t || ''); const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b < a) return null; try { return JSON.parse(t.slice(a, b + 1).replace(/[\r\n\t]+/g, ' ')); } catch (e) { const k = t.lastIndexOf('{"product"'); try { return k >= 0 ? JSON.parse(t.slice(k, b + 1).replace(/[\r\n\t]+/g, ' ')) : null; } catch (_) { return null; } } }
const swAn = L => (Array.isArray(L) ? L : []).filter(x => x && ELS[x.el] && rNum(x.value) != null && BASES.includes(x.basis)).map(x => ({ e: x.el, v: String(x.value), b: x.basis }));
const str = (x, n = 300) => x == null ? '' : String(x).slice(0, n);
async function swLook() { const w = SW; if (w.busy) return; if (!w.name.trim() && !w.blob) { w.msg = 'Type the product name or add a photo first.'; drawJobs(); return; } if (!navigator.onLine) { w.msg = 'No signal. Type in the label figures, or look it up when you have signal.'; drawJobs(); return; }
  w.busy = true; w.msg = ''; drawJobs();
  try { const { data: id, error } = await sb.rpc('product_ask', { p_farm: FARM.cur, p_prompt: swPrompt(w), p_img: w.blob ? await b64blob(w.blob) : null });
    if (error) throw new Error(/does not exist|schema cache|PGRST20|Could not find/.test(error.message + (error.code || '')) ? 'The internet search isn\'t switched on yet: one step in Supabase (products.sql) still has to be run. You can type in the label figures meanwhile.' : error.message.replace(/^.*?:\s*/, ''));
    const t0 = Date.now(); let r; while (Date.now() - t0 < 240000) { await new Promise(z => setTimeout(z, 3000)); const q = await sb.rpc('product_result', { p_id: id }); r = q.data; if (r && r.status !== 'pending') break; }
    if (!r || r.status === 'pending') throw new Error('No answer yet. Try again in a minute.'); if (r.status === 'error') throw new Error(r.answer || 'Something went wrong.');
    const a = swParse(r.answer); if (!a) throw new Error('The search came back without usable figures. Try the full name on the bottle, or a closer photo of the analysis table.');
    w.info = { product: str(a.product, 120), maker: str(a.maker, 120), reg_no: str(a.reg_no, 40), label_rate: str(a.label_rate), mixing: str(a.mixing), notes: str(a.notes, 500), max_per_ha: rNum(a.max_per_ha), max_per_100l: rNum(a.max_per_100l), sources: (Array.isArray(a.sources) ? a.sources : []).filter(safeUrl).slice(0, 4) };
    if (!w.name.trim() && a.product) w.name = str(a.product, 120); const an = swAn(a.analysis), hasRef = w.ref.an.some(x => x.v !== '');
    if (an.length) w.nw = { form: a.form === 'solid' ? 'solid' : 'liquid', dens: str(a.density_kg_per_l, 8), an }; else w.msg = 'The product\'s analysis wasn\'t found. Type it in from the label below.';
    const rp = a.replaces || {}, ra = swAn(rp.analysis); if (!hasRef && ra.length) w.ref = { form: rp.form === 'solid' ? 'solid' : 'liquid', dens: str(rp.density_kg_per_l, 8), an: ra }; else if (!hasRef) w.msg += `${w.msg ? ' ' : ''}The analysis of ${w.src0.p} wasn't found. Ask Freddie how much ${ELS[w.el]} is in it, or how many grams a hectare he wants.`;
  } catch (e) { w.msg = e.message; } w.busy = false; if (SW === w) drawJobs(); }
function swNote(p) { const s = p.swap; if (!s) return ''; return s.status === 'locked' && p.orig ? `<span class="small ok">🔒 In place of ${esc(p.orig.p)} ${esc(p.orig.rate)} ${esc(p.orig.unit)}. Confirmed by ${esc(s.by)}, ${esc(s.at)}.</span>` : `<span class="small warn">Waiting for confirmation: ${esc(s.p)} at ${esc(s.rate)} ${esc(s.unit)}</span>`; }
function swList(i, j) { if (!j) return ''; const P = passProds(i), n = P.filter(p => p.swap).length; return `<details class="small" ${dk('sw:' + i.id, P.some(p => p.swap && p.swap.status !== 'locked'))}><summary><b>Check or change a product</b>${n ? ` (${n})` : ''}</summary>${P.map((p, ix) => `<div class="swr"><div><b>${esc(p.p)}</b> ${esc(p.rate)} ${esc(p.unit || '')}<div>${swNote(p)}</div></div><button type="button" class="btn alt sm" data-sopen="${ix}" data-si="${esc(i.id)}">${p.swap ? 'Open' : 'Use another'}</button>${p.orig ? `<button type="button" class="btn alt sm" data-sback="${ix}" data-si="${esc(i.id)}">Undo</button>` : ''}</div>`).join('')}</details>${swCard(i, j)}`; }
function swChange(t) { if (!SW) return false; if (t.matches('[data-sph]')) { const fl = t.files[0]; if (fl) shrink(fl).then(b => { SW.blob = b; SW.url = URL.createObjectURL(b); SW.msg = ''; drawJobs(); }); return true; }
  if (!t.dataset.sf) return false; const k = t.dataset.sf.split('.'); let o = SW; while (k.length > 1) o = o[k.shift()]; o[k[0]] = t.value; drawSoon(t); return true; }
function swClick(t) { let b; if ((b = t.closest('[data-sopen]'))) { swOpen(b.dataset.si, +b.dataset.sopen); return true; }
  if ((b = t.closest('[data-sback]'))) { if (confirmOnce(b, 'Tap again to undo')) { const it = rows.plan_items.find(i => i.id === b.dataset.si), P = (it.products || []).map((x, n) => { if (n !== +b.dataset.sback || !x.orig) return x; const { orig, swap, ...r } = x; return { ...r, ...orig }; }); SW = null; queue('plan_items', 'update', { id: it.id, products: P }); } return true; }
  if (!SW) return false; if (t.closest('[data-sx]')) { SW = null; drawJobs(); return true; }
  if (t.closest('[data-slook]')) { swLook(); return true; }
  if ((b = t.closest('[data-sadd]'))) { const s = SW[b.dataset.sadd]; s.an.push({ e: Object.keys(ELS).find(e => !s.an.some(x => x.e === e)) || 'Zn', v: '', b: (s.an[0] || {}).b || 'g/kg' }); drawJobs(); return true; }
  if ((b = t.closest('[data-sdel]'))) { const [k, n] = b.dataset.sdel.split('.'); SW[k].an.splice(+n, 1); drawJobs(); return true; }
  if ((b = t.closest('[data-sask]'))) { swAsk(b.dataset.sask); return true; }
  if (t.closest('[data-slock]')) { const w = SW, j = passJob(w.id); if (!w.name.trim()) { alert('Fill in the product name first.'); return true; } if (w.by.trim().length < 3) { alert('Fill in who confirmed it (Freddie, or the person at the manufacturer).'); return true; }
    const c = swCalc(w, j); if (!confirm(`Lock in ${w.name} at ${c.dose} ${baseU(w.nw.form)}/ha in place of ${w.src0.p}, confirmed by ${w.by}?`)) return true; if (swSave(w, j, 'locked')) { SW = null; delete jobSet(j).lm; OPEN['sw:' + w.id] = true; drawJobs(); } return true; }
  return false; }
/* driving speed from the sprayer's output: litres a metre of row comes from litres a hectare and the row width */
function passSpeed(j) { const S = jobSet(j), fl = rNum(S.flow), os = j.where === 'both' ? ORCH : [j.where]; if (!(fl > 0)) return null; const len = os.reduce((a, o) => a + OLEN[o], 0), w = j.ha * 10000 / len, lm = lhaAt(j) * w / 10000, per = lm / (S.sides === 1 ? 1 : 2); return { kmh: fl / per * 0.06, w, lm, tankM: S.tl / lm, tankMin: S.tl / fl }; }
function speedBox(j) { const S = jobSet(j), v = passSpeed(j), R = jRows(j), avg = R.reduce((a, x) => a + x.len, 0) / R.length;
  return `<details class="small" ${dk('sp:' + j.id)}><summary><b>Driving speed</b>${v ? `: ${v.kmh.toFixed(1)} km/h` : ''}</summary><div class="cols"><label>Sprayer output (litres a minute)<input inputmode="decimal" data-ps="flow" value="${esc(S.flow || '')}" placeholder="measured"></label><label>Driving past each row<select data-ps="sides"><option value="2" ${S.sides !== 1 ? 'selected' : ''}>twice, once per side</option><option value="1" ${S.sides === 1 ? 'selected' : ''}>once</option></select></label></div>
    ${v ? `<div style="margin-top:6px"><b>Drive at ${v.kmh.toFixed(1)} km/h</b> (100 m in ${Math.round(360 / v.kmh)} seconds) to put on ${lhaAt(j)} L/ha.<br>A ${S.tl} L tank lasts ${Math.round(v.tankMin)} minutes of spraying and does about ${Math.round(v.tankM).toLocaleString('en-ZA')} m of row, roughly ${rF1(Math.round(v.tankM / avg * 10) / 10)} rows.</div>${v.kmh > 5 ? '<div class="warn">That is fast for tall trees. Check that the tops are wet, or use smaller nozzles or more water per hectare.</div>' : v.kmh < 1 ? '<div class="warn">That is very slow. Use less water per hectare or a bigger nozzle.</div>' : ''}<button type="button" class="btn alt sm" data-jspeed="${esc(j.id)}" style="margin-top:6px">${SPD.on && SPD.pass === j.id ? 'Turn the speedometer off' : '🚜 Show speedometer'}</button>` : '<div class="muted">Spray clean water into a drum for one minute at working pressure, with all the nozzles you will use, and fill in the litres.</div>'}</details>`; }
/* ---------- doing a plan pass: tanks and rows for sprays, rows a day for granular ---------- */
const passProds = it => (it.products || []).map(p => ({ ...p, cat: p.cat || it.cat || 'F' }));
const passLogs = it => rows.apps.filter(a => a.rig && a.rig.job === it.id && !a.rig.cov);
// passes with irrigation, weed or other ground products keep the ordinary form, and so do farms without a tree map here
const passRuns = it => { const P = passProds(it); return FARM.cur === 'draken' && P.length > 0 && !P.some(p => p.cat === 'L' || p.cat === 'W' || (p.on === 'ground' && p.cat !== 'G')); };
function passJob(id) { const it = rows.plan_items.find(i => i.id === id); if (!it) return null; const pl = rows.plans.find(p => p.id === it.plan_id) || {}, P = passProds(it), tk = P.filter(p => p.cat !== 'G'), ws = [...new Set(tk.map(p => p.where || 'both'))], where = ws.length === 1 ? ws[0] : 'both';
  return { id, pass: true, it, pl, name: `${pl.title || 'Plan'}, pass ${it.seq}`, cat: tk.length ? typeOf(tk) : 'G', where, spec: where === 'both' && ws.some(w => w !== 'both'), ha: haOf(where), target: [...new Set(tk.map(p => p.target).filter(Boolean))].join(', '),
    rates: tk.map(p => ({ ...p, r: rNum(p.rate) || 0, u: rUbase(p.unit) })), gr: P.filter(p => p.cat === 'G').map(p => ({ ...p, r: rNum(p.rate) || 0, u: rUbase(p.unit) })) }; }
function passSet(j) { const T = jobTanks(j), l = T.length ? T[T.length - 1].rig : {}, v = (store.get('pset', {}) || {})[j.id] || {}; const eq = v.eq || l.equip || store.get('equip', 'bakkie');
  return { tl: +v.tl || +l.full || +store.get('tank5', '500') || 500, lha: +v.lha || +l.lha || +j.it.water || 300, eq: TANKED(eq) ? eq : 'bakkie', sp: 0, sides: v.sides || 2, flow: store.get('flow_' + (TANKED(eq) ? eq : 'bakkie'), '') }; }
function passKeep(j) { const S = jobSet(j), m = store.get('pset', {}) || {}; m[j.id] = { tl: S.tl, lha: S.lha, eq: S.eq, sides: S.sides }; store.set('pset', m); }
/* which half-rows are done, from the tanks and the rows marked by hand */
function passCover(j, Tk) { const c = {}; Tk.forEach(a => { const r = a.rig; if (!r.from || !r.to) return; const i = RIDX(r.from), k = RIDX(r.to); if (i < 0) return; for (let x = i; x <= k; x++) { const h = c[ROWS[x].k] || (c[ROWS[x].k] = [0, 0]); if (!(x === i && r.fh)) h[0] = 1; if (!(x === k && r.th)) h[1] = 1; } });
  covApps(j).sort((a, b) => tkey(a).localeCompare(tkey(b))).forEach(a => Object.entries(a.rig.man || {}).forEach(([k, v]) => { c[k] = v ? [1, 1] : [0, 0]; })); return c; }
function nextStart(j, Tk) { const R = jRows(j), c = passCover(j, Tk), L = Tk.filter(a => a.rig.to).pop(); let s = L ? R.findIndex(x => x.k === L.rig.to) : 0; if (s < 0) s = 0;
  for (let n = 0; n < R.length; n++) { const x = R[(s + n) % R.length], h = c[x.k] || [0, 0]; if (!h[0] || !h[1]) return { k: x.k, fh: !!h[0] }; } return { k: R[R.length - 1].k, fh: false }; }
function passState(j) { const T = jobTanks(j), c = passCover(j, T), R = jRows(j); let done = 0, full = 0; R.forEach(x => { const h = c[x.k]; if (h) { done += rowHa(x) * (h[0] + h[1]) / 2; if (h[0] && h[1]) full++; } });
  const loose = T.filter(a => !a.rig.from).reduce((s, a) => s + (+a.rig.ha || 0), 0); return { T, done: Math.min(j.ha, done + loose), full, n: R.length, left: Math.max(0, j.ha - done - loose), L: T.reduce((s, a) => s + (+a.rig.tank_l || 0), 0) }; }
const rowsIn = o => ROWS.filter(x => x.o === o).length;
const granLogs = j => jobApps(j).filter(a => a.rig.gran).sort((a, b) => String(a.app_date).localeCompare(String(b.app_date)) || tkey(a).localeCompare(tkey(b)));
const goesOn = (p, o) => !p.where || p.where === 'both' || p.where === o;
const granDone = (j, p, o) => granLogs(j).filter(a => a.area === o && (a.products || []).some(x => x.p === p.p)).reduce((s, a) => s + (+a.rig.rows_n || 0), 0);
const granLeft = j => ORCH.flatMap(o => j.gr.filter(p => goesOn(p, o)).map(p => Math.max(0, rowsIn(o) - granDone(j, p, o)))).reduce((a, b) => Math.max(a, b), 0);
const tankProds = (j, L, lha, o) => j.rates.filter(r => !o || goesOn(r, o)).map(({ r, u, swap, orig, ...p }) => ({ ...p, per_tank: String(Math.round(perMix({ ...p, r }, L, lha, o || 'P1') * 1000) / 1000) }));
const tankArea = (j, rr) => rr.from ? (rr.from.slice(0, 2) === rr.to.slice(0, 2) ? rr.from.slice(0, 2) : 'both') : j.where;
const whoBy = () => { let by = store.get('jobby', ''); if (!by) { by = (prompt('Who is doing the work? (name, saved for next time)') || '').trim(); store.set('jobby', by); } return by; };
function addPassTank(j, rr, L, d) { const S = jobSet(j), lha = lhaAt(j), n = jobTanks(j).length + 1;
  queue('apps', 'insert', { id: uuid(), app_date: d || today(), type: j.cat, area: tankArea(j, rr), blocks: [], target: j.target, applied_by: whoBy(), note: `${j.name}: tank ${n}`, products: tankProds(j, L, lha, rr.from ? rr.from.slice(0, 2) : j.where === 'both' ? null : j.where), water: String(lha), plan_item: j.id,
    rig: { ...rr, at: new Date().toISOString(), job: j.id, equip: S.eq, tank_l: L, full: S.tl, tanks: 1, lha, ha: Math.round((rr.from ? spanHa(j, rr.from, rr.fh, rr.to, rr.th) : L / lha) * 1000) / 1000 } }); }
function savePassTank(j, S, F, withRows) { const rr = withRows ? { from: F.from, fh: !!F.fh, to: F.to, th: !!F.th } : {}, L = Math.max(1, +F.l || S.tl), d = F.d || today();
  if (withRows && j.spec && F.from.slice(0, 2) !== F.to.slice(0, 2)) { alert('Some products in this spray are for one orchard only, so a tank can\'t run from P1 into P2. Record it as two tanks.'); return; }
  if (F.edit) { const a = jobTanks(j).find(x => x.id === F.edit); if (a) { const lha = +a.rig.lha || lhaAt(j); queue('apps', 'update', { id: a.id, app_date: d, area: tankArea(j, rr), products: tankProds(j, L, lha, rr.from ? rr.from.slice(0, 2) : null), rig: { ...a.rig, ...rr, tank_l: L, ha: Math.round((rr.from ? spanHa(j, rr.from, rr.fh, rr.to, rr.th) : L / lha) * 1000) / 1000 } }); } }
  delete S.form; delete S.lm; if (!F.edit) addPassTank(j, rr, L, d); drawJobs(); }
const prodWhere = p => p.where && p.where !== 'both' ? ` <span class="small muted">${esc(p.where)} only</span>` : '';
function byDay(L) { const m = new Map(); L.forEach(a => { if (!m.has(a.app_date)) m.set(a.app_date, []); m.get(a.app_date).push(a); }); return [...m].sort((a, b) => b[0].localeCompare(a[0])); }
function tankRun(j, done) { const S = jobSet(j), st = passState(j), T = st.T, lha = lhaAt(j), tl = S.tl, all = Math.ceil(j.ha * lha / tl * 10) / 10, leftT = Math.ceil(st.left * lha / tl * 10) / 10;
  const covers = tl / lha, os = j.where === 'both' ? ORCH : [j.where], perO = j.rates.some(r => /\/tree/i.test(r.unit || ''));
  const mix = (perO ? os : [os[0]]).map(o => `<table class="tbl" style="margin-top:6px"><tr><th>Mix per ${tl} L tank${perO && os.length > 1 ? ' in ' + o : ''}</th><th>Amount</th></tr>${j.rates.filter(r => !perO || goesOn(r, o)).map(r => `<tr><td>${esc(r.p)}${prodWhere(r)}</td><td>${r.r ? `<b>${fmtQ(perMix(r, tl, lha, o), r.u)}</b>` : '<span class="warn">no rate in the plan</span>'}</td></tr>`).join('')}</table>`).join('');
  const days = byDay(T).map(([d, L]) => `<details class="small" ${dk('day:' + j.id + d, d === today())}><summary><b>${esc(dayLbl(d))}</b>: ${L.length} tank${L.length > 1 ? 's' : ''} · ${Math.round(L.reduce((s, a) => s + (+a.rig.tank_l || 0), 0)).toLocaleString('en-ZA')} L · ${rF1(L.reduce((s, a) => s + (+a.rig.ha || 0), 0))} ha</summary>${L.map(a => { const h = tankHa(j, a); return `<div style="margin:6px 0">Tank ${T.indexOf(a) + 1}: ${esc(a.rig.tank_l)} L${a.applied_by ? ' · ' + esc(a.applied_by) : ''}${a._pending ? ' · waiting to send' : ''}<br>${h != null ? `${esc(rowLab(a.rig.from))}${a.rig.fh ? ' (half)' : ''} to ${esc(rowLab(a.rig.to))}${a.rig.th ? ' (half)' : ''} · ${rF1(h)} ha${h > 0 ? ' · ' + rateTag(j, Math.round(a.rig.tank_l / h), +a.rig.lha || lha) : ''}` : '<span class="muted">Rows not recorded</span>'}${done ? '' : `<br><button class="btn alt sm" data-jrows="${a.id}" data-jj="${j.id}">Change</button> <button class="btn alt sm" data-jdel="${a.id}">Delete</button>`}</div>`; }).join('')}</details>`).join('');
  const use = T.length ? `<div class="small" style="margin-top:6px"><b>Product used so far:</b> ${j.rates.map(r => esc(r.p) + ' ' + fmtQ(T.reduce((s, a) => { const p = (a.products || []).find(x => x.p === r.p); return s + (p ? +p.per_tank || 0 : 0); }, 0), r.u)).join(', ')}.${st.done > 0 ? ` Water: ${rateTag(j, Math.round(st.L / st.done), lha)}.` : ''}</div>` : '';
  const prog = `<div style="margin-top:8px"><b>${T.length} tank${T.length === 1 ? '' : 's'} done</b> · ${rF1(st.done)} of ${rF1(j.ha)} ha · ${st.full} of ${st.n} rows<div class="pbar"><i style="width:${Math.min(100, Math.round(st.done / j.ha * 100))}%"></i></div>${done ? '' : st.left > 0.02 ? `<span class="small">Still to do: ${rF1(st.left)} ha, about <b>${leftT} tanks</b> of ${tl} L.</span>` : '<span class="ok small">✓ All rows are done. Tap "Finished" below.</span>'}</div>`;
  if (done) return prog + use + days;
  return `<div class="cols"><label>Sprayer<select data-ps="eq">${['bakkie', 'trailer'].map(e => `<option value="${e}" ${e === S.eq ? 'selected' : ''}>${EQUIP[e]}</option>`).join('')}</select></label><label>Tank size<select data-ps="tl">${[...new Set([100, 200, 300, 400, 500, 600, 1000, 2000, tl])].sort((a, b) => a - b).map(v => `<option ${v === tl ? 'selected' : ''} value="${v}">${v} L</option>`).join('')}</select></label></div>
    <label>Water (L per hectare)<input type="number" inputmode="decimal" min="50" step="10" data-ps="lha" value="${esc(lha)}"></label>
    ${mix}<div class="small muted" style="margin-top:4px">One tank covers about ${rF1(covers)} ha. The whole job is about ${all} tanks.</div>${speedBox(j)}
    ${prog}${S.form ? rowForm(j, S, T) : `<button class="btn" style="margin-top:8px" data-jadd="${j.id}">+1 tank done</button>`}
    ${days}${use}${lastMix(j, S, T)}${jobMap(j, T)}`; }
function granRun(j, done) { const S = jobSet(j), os = ORCH.filter(o => j.gr.some(p => goesOn(p, o))); const L = granLogs(j), g = S.g || (S.g = { d: today(), o: L.length && os.includes(L[L.length - 1].area) ? L[L.length - 1].area : os[0], n: '', off: {} });
  const table = `<table class="tbl" style="margin-top:6px"><tr><th>Rows done</th>${os.map(o => `<th>${o}</th>`).join('')}</tr>${j.gr.map(p => `<tr><td>${esc(p.p)}<div class="small muted">${esc(p.rate)} ${esc(p.unit || '')}</div></td>${os.map(o => { if (!goesOn(p, o)) return '<td class="muted">–</td>'; const n = granDone(j, p, o), N = rowsIn(o); return `<td class="${n >= N ? 'okc' : ''}"><b>${rF1(n) || 0}</b> of ${N}${n >= N ? ' ✓' : ''}</td>`; }).join('')}</tr>`).join('')}</table>`;
  const days = byDay(L).map(([d, A]) => `<details class="small" ${dk('gday:' + j.id + d, d === today())}><summary><b>${esc(dayLbl(d))}</b>: ${ORCH.filter(o => A.some(a => a.area === o)).map(o => `${o} ${A.filter(a => a.area === o).map(a => rF1(+a.rig.rows_n)).join(' + ')} rows`).join(', ')}</summary>${A.map(a => `<div style="margin:6px 0">${esc(a.area)}, ${rF1(+a.rig.rows_n)} rows (about ${rF1(+a.rig.ha)} ha)${a.applied_by ? ' · ' + esc(a.applied_by) : ''}${a._pending ? ' · waiting to send' : ''}<br>${(a.products || []).map(p => `${esc(p.p)} ${esc(p.used || '')}`).join(', ')}${done ? '' : `<br><button class="btn alt sm" data-jdel="${a.id}">Delete</button>`}</div>`).join('')}</details>`).join('');
  if (done) return table + days;
  const on = j.gr.filter(p => goesOn(p, g.o)), N = rowsIn(g.o), n = rNum(g.n), ha = n > 0 ? n / N * haOf(g.o) : 0;
  return `<div class="cols"><label>Date<input type="date" data-pg="d" max="${today()}" value="${esc(g.d)}"></label><label>Orchard<select data-pg="o">${os.map(o => `<option ${o === g.o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
    <label>Rows done that day (${g.o} has ${N} rows)<input type="number" inputmode="decimal" min="0" max="${N}" step="0.5" data-pg="n" value="${esc(g.n)}" placeholder="e.g. 8"></label>
    <div class="small" style="margin-top:6px"><b>What was spread</b> (untick anything that wasn't)</div>${on.map(p => `<label class="pk"><input type="checkbox" data-po="${esc(p.p)}" ${g.off[p.p] ? '' : 'checked'}> ${esc(p.p)}${ha && p.r ? ` <span class="small muted">about ${fmtQ(Math.round(perMix(p, 1, 1, g.o) * ha), p.u)}</span>` : ''}</label>`).join('')}
    <button class="btn" style="margin-top:8px" data-gsave="${j.id}">Save this day's rows</button>
    ${table}${days}`; }
function saveGran(j) { const g = jobSet(j).g, n = rNum(g.n), N = rowsIn(g.o), P = j.gr.filter(p => goesOn(p, g.o) && !g.off[p.p]);
  if (!(n > 0)) { alert('Fill in how many rows were done.'); return; } if (!P.length) { alert('Tick at least one product.'); return; }
  const over = P.find(p => granDone(j, p, g.o) + n > N); if (over) { alert(`${g.o} has ${N} rows and ${rF1(granDone(j, over, g.o)) || 0} already have ${over.p}. Check the number of rows.`); return; }
  const ha = n / N * haOf(g.o);
  queue('apps', 'insert', { id: uuid(), app_date: g.d || today(), type: 'G', area: g.o, blocks: [], applied_by: whoBy(), note: `${j.name}: ${rF1(n)} rows`, plan_item: j.id, products: P.map(({ r, u, swap, orig, ...p }) => ({ ...p, used: r ? fmtQ(Math.round(perMix({ ...p, r }, 1, 1, g.o) * ha), u) : '' })),
    rig: { job: j.id, gran: true, at: new Date().toISOString(), equip: 'spreader', rows_n: n, ha: Math.round(ha * 1000) / 1000 } }); g.n = ''; drawJobs(); }
function passCard(i, pl, name, isNext) { const P = passProds(i), done = i.status === 'done', logs = passLogs(i), runs = passRuns(i), j = runs ? passJob(i.id) : null, prog = !done && logs.length > 0;
  let bit = ''; if (j && logs.length) { const b = []; if (j.rates.length) { const st = passState(j); b.push(`${st.T.length} tank${st.T.length === 1 ? '' : 's'}, ${rF1(st.done)} of ${rF1(j.ha)} ha`); } if (j.gr.length) ORCH.forEach(o => { const on = j.gr.filter(p => goesOn(p, o)); if (on.length) b.push(`${o} ${rF1(Math.min(...on.map(p => granDone(j, p, o)))) || 0} of ${rowsIn(o)} rows`); }); bit = b.join(' · '); }
  const ds = logs.map(a => a.app_date).sort(), when = done ? (ds.length ? (ds[0] === ds[ds.length - 1] ? dayLbl(ds[0]) : `${dayLbl(ds[0])} to ${dayLbl(ds[ds.length - 1])}`) : String(i.done_at || '').slice(0, 10)) : '';
  return `<details class="pass spl ${done ? 'done' : prog ? 'prog' : isNext ? 'next' : ''}" data-jc="${esc(i.id)}" ${dk('pass:' + i.id, isNext && !done)}><summary><b>${done ? '✓ ' : ''}${esc(name)}</b>${prog ? ' <span class="tag">busy</span>' : isNext && !done ? ' <span class="tag">next</span>' : ''}<div class="small muted">${done ? `Done ${esc(when)}${i.done_by ? ' by ' + esc(i.done_by) : ''}${bit ? ' · ' + bit : ''}` : bit || esc(P.map(p => p.p).join(', '))}</div></summary>
    ${prodLines(i.products, i.cat, true)}${i.water ? `<div class="small muted">${esc(i.water)} L water/ha planned</div>` : ''}
    ${done ? '' : swList(i, j)}
    ${done ? (j && logs.length ? (j.rates.length ? tankRun(j, true) : '') + (j.gr.length ? granRun(j, true) : '') : '') + `<button class="btn alt sm" data-preopen="${esc(i.id)}">Reopen</button>`
      : !runs ? `<button class="btn" data-pdo="${esc(i.id)}">Done: log it</button>`
      : `<details class="runbox" ${dk('run:' + i.id, prog)}><summary>${prog ? 'Carry on' : 'Start'}: ${j.rates.length ? 'tank mix, tanks and rows' : 'log the rows done each day'} ▾</summary><div class="runin">${j.rates.length ? tankRun(j) : ''}${j.gr.length ? granRun(j) : ''}</div></details>
        ${prog ? `<button class="btn go" data-pfin="${esc(i.id)}">Finished: tick it off</button>` : `<button class="btn alt sm" data-pdo="${esc(i.id)}">Or log the whole job at once</button>`}`}</details>`; }
function goPass(id) { const it = rows.plan_items.find(i => i.id === id); if (!it) return; OPEN['plan:' + it.plan_id] = OPEN['pass:' + id] = OPEN['run:' + id] = true; drawJobs(); const el = $(`[data-k="pass:${id}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function passChange(t) { if (swChange(t)) return true; const c = t.closest('[data-jc]'); if (!c || !t.matches('[data-ps],[data-pg],[data-po]')) return false; const j = findJob(c.dataset.jc); if (!j) return true; const S = jobSet(j);
  if (t.dataset.ps) { const k = t.dataset.ps; if (k === 'eq') { S.eq = t.value; S.flow = store.get('flow_' + S.eq, ''); } else if (k === 'flow') { S.flow = t.value; store.set('flow_' + S.eq, t.value); } else if (k === 'sides') S.sides = +t.value; else S[k] = Math.max(k === 'lha' ? 50 : 1, rNum(t.value) || (k === 'lha' ? +j.it.water || 300 : 500)); passKeep(j); }
  else if (t.dataset.pg) { S.g[t.dataset.pg] = t.value; } else S.g.off[t.dataset.po] = t.checked ? 0 : 1; drawSoon(t); return true; }
function passClick(e) { let b; const t = e.target; if (swClick(t)) return true;
  if ((b = t.closest('[data-gsave]'))) { saveGran(findJob(b.dataset.gsave)); return true; }
  if ((b = t.closest('[data-jdel]'))) { if (confirmOnce(b, 'Tap again to delete')) { const j = cardJob(b); if (j) delete jobSet(j).lm; queue('apps', 'delete', { id: b.dataset.jdel }); } return true; }
  if ((b = t.closest('[data-preopen]'))) { if (confirmOnce(b, 'Tap again to reopen')) queue('plan_items', 'update', { id: b.dataset.preopen, status: 'planned', done_at: null, done_by: null, done_app: null }); return true; }
  if ((b = t.closest('[data-pfin]'))) { const id = b.dataset.pfin, j = findJob(id), w = []; if (j.rates.length) { const st = passState(j); if (st.left > j.ha * 0.03) w.push(`${rF1(st.left)} ha not sprayed yet`); } if (j.gr.length && granLeft(j) > 0) w.push('some rows not spread yet');
    if (!confirm(w.length ? `The records still show ${w.join(' and ')}. Tick it off anyway?` : 'Tick this off as finished?')) return true;
    const L = passLogs({ id }).sort((a, c) => String(a.app_date).localeCompare(String(c.app_date))), last = L[L.length - 1]; delete OPEN['pass:' + id]; delete OPEN['run:' + id]; delete jobSet(j).form;
    queue('plan_items', 'update', { id, status: 'done', done_app: last ? last.id : null, done_at: last ? last.app_date + 'T12:00:00+02:00' : new Date().toISOString(), done_by: (last && last.applied_by) || store.get('jobby', '') || (user && user.email) || '' }); return true; }
  return false; }
$('#feed').addEventListener('click', e => { let b;
  if ((b = e.target.closest('[data-pdo]'))) { loadPass(b.dataset.pdo); AF.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if ((b = e.target.closest('[data-pclose]'))) { queue('plans', 'update', { id: b.dataset.pclose, status: 'closed' }); return; }
  if ((b = e.target.closest('[data-popen]'))) { queue('plans', 'update', { id: b.dataset.popen, status: 'open' }); return; }
  if ((b = e.target.closest('[data-pdel]')) && confirmOnce(b, 'Tap again to delete')) { const id = b.dataset.pdel; rows.plan_items.filter(i => i.plan_id === id).forEach(i => queue('plan_items', 'delete', { id: i.id })); queue('plans', 'delete', { id }); } });
// plan editor: passes, each a tank mix (or spreading) built from the same sections
function mkPass(P, water) { const host = $('#pep'); const c = document.createElement('div'); c.className = 'pcard'; c.innerHTML = `<div class="sech"><b class="pn">Pass</b><button type="button" class="x" aria-label="Remove pass">×</button></div><div class="cols"><label>Water (L/ha)<input name="pw" inputmode="decimal" value="300"></label><label>Split evenly into<select name="split"><option value="">…</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label></div><div class="secs"></div>`;
  c.querySelector('[name=split]').onchange = e => { const n = +e.target.value; e.target.value = ''; if (n > 1) splitPass(c, n); };
  c.querySelector('.sech .x').onclick = () => { c.remove(); passNums(); }; host.append(c); const sx = c.querySelector('.secs'); addSecBar(sx, true); if (P) fillSecs(sx, P, true); if (water) c.querySelector('[name=pw]').value = water; else if (P && P.length && P.every(p => p.cat === 'G')) c.querySelector('[name=pw]').value = ''; passNums(); return c; }
function splitPass(c, n) { const P = readSecs(c.querySelector('.secs')); if (!P.length) return; const d = P.map(p => ({ ...p, rate: (() => { const r = rNum(p.rate); return r == null ? p.rate : String(Math.round(r / n * 1000) / 1000); })() }));
  const w = c.querySelector('[name=pw]').value; fillSecs(c.querySelector('.secs'), d, true); let after = c; for (let i = 1; i < n; i++) { const x = mkPass(d, w); after.after(x); after = x; } passNums(); recCheck(); }
// does what's planned across all passes add up to what Shortlands recommended?
let PLAN_REC = null; const nm = s => normP(s);
function recCheck() { const el = $('#pecheck'); if (!el) return; if (!PLAN_REC || !PLAN_REC.length) { el.innerHTML = ''; return; } const all = $$('#pep .pcard').flatMap(c => readSecs(c.querySelector('.secs')));
  const gnd = p => p.cat === 'G' || p.on === 'ground', tot = (name, where, g) => all.filter(p => nm(p.p) === nm(name) && (p.where || 'both') === (where || 'both') && gnd(p) === g).reduce((a, p) => a + (rNum(p.rate) || 0), 0);
  el.innerHTML = `<h4 style="margin:10px 0 4px">Check against Shortlands</h4><div class="scroll"><table class="tbl"><thead><tr><th>Product</th><th>Shortlands</th><th>Planned</th></tr></thead><tbody>${PLAN_REC.map(r => { const want = rNum(r.rate) || 0, got = Math.round(tot(r.p, r.where, r.cat === 'G') * 1000) / 1000, d = got - want, ok = Math.abs(d) <= want * 0.02;
    return `<tr><td><b>${esc(r.p)}</b>${r.where && r.where !== 'both' ? `<div class="small muted">${esc(r.where)} only</div>` : ''}</td><td>${esc(r.rate)} ${esc(r.unit)}</td><td class="${ok ? 'okc' : 'warnc'}">${rF1(got)} ${esc(r.unit)} ${ok ? '✓' : d < 0 ? `⚠ ${rF1(-d)} still to plan` : `⚠ ${rF1(d)} too much`}</td></tr>`; }).join('')}</tbody></table></div>`; }
$('#pep').addEventListener('input', recCheck); $('#pep').addEventListener('change', () => setTimeout(recCheck, 0)); new MutationObserver(() => setTimeout(recCheck, 0)).observe($('#pep'), { childList: true });
function passNums() { const C = $$('#pep .pcard'); C.forEach((c, i) => { c.querySelector('.pn').textContent = `Pass ${i + 1}`; c.dataset.n = i + 1; });
  $$('#pep .prod [name=mv]').forEach(sel => { const me = sel.closest('.pcard').dataset.n; sel.innerHTML = C.map((c, i) => `<option value="${i + 1}">${i + 1}</option>`).join('') + '<option value="new">New pass</option>'; sel.value = me; }); }
function movePass(row, to) { const fromSec = row.closest('.sec'); let card = to === 'new' ? mkPass() : $$('#pep .pcard')[+to - 1]; if (!card) return;
  const s = fromSec.dataset.s, how = fromSec.querySelector('[name=how]').value, tg = fromSec.querySelector('[name=target]')?.value || '';
  let sec = [...card.querySelectorAll('.sec')].find(x => x.dataset.s === s && x.querySelector('[name=how]').value === how && (x.querySelector('[name=target]')?.value || '') === tg);
  if (!sec) { sec = mkSec(card.querySelector('.secs'), s, { how, target: tg, products: [] }, true); sec.querySelector('.prod').remove(); }
  sec.querySelector('.prs').append(row); if (!fromSec.querySelector('.prod')) fromSec.remove(); passNums(); }
/* foliar split: group foliar products into 1, 2 or 3 tank mixes by how they react together */
const FGRP = p => { const n = String(p || '');
  if (/\bCa\b|CaNO3|calcium|kalsium/i.test(n)) return 'C';
  if (/\bMAP\b|MKP|phosph|fosfa/i.test(n)) return 'P';
  if (/fulvi|humi/i.test(n)) return 'H';
  if (/MgSO4|magnes/i.test(n)) return 'Mg';
  if (/K2SO4|KNO3|potass|kalium/i.test(n)) return 'K';
  if (/AgriMicroFix|chelat|solu?bor|solibor|\b(Cu|Zn|Fe|Mn|Co|Mo|B)\b/i.test(n)) return 'M';
  return 'O'; };
function foliarSplit(F, n) { const g = k => F.filter(x => FGRP(x.p) === k), M = g('M'), C = g('C'), P = g('P'), H = g('H'), Mg = g('Mg'), K = g('K'), O = g('O');
  let S; if (n === 1) S = [F.slice()];
  else if (n === 2) S = C.length ? [[...M, ...C, ...H], [...P, ...Mg, ...K, ...O]] : [[...M, ...Mg, ...H], [...P, ...K, ...O]];
  else S = [[...M, ...C, ...H], [...P, ...O], [...Mg, ...K]];
  return S.filter(x => x.length); }
const FSPLIT_TXT = {
  1: 'One spray with everything. Fewest trips, but the phosphate (MAP) can lock up the copper and zinc in the tank, and all the salts together give the strongest mix on the leaves (more risk of leaf burn in heat). Only if Freddie says they mix.',
  2: 'Two sprays. Spray 1: copper, zinc and other trace elements with magnesium sulphate and the fulvic. Spray 2: MAP with potassium sulphate and MosEnergy. Keeps the phosphate away from the trace elements.',
  3: 'Three sprays (safest). Spray 1: trace elements (copper, zinc…) with fulvic. Spray 2: MAP with MosEnergy. Spray 3: potassium and magnesium sulphate. Nothing that reacts is in the same tank and each mix is mild on the leaves.' };
function drawFSplit(n) { const el = $('#pefs'); if (!PLAN_REC) { el.hidden = true; return; } const F = PLAN_REC.filter(x => x.cat !== 'G'), G = PLAN_REC.filter(x => x.cat === 'G'); if (F.length < 2) { el.hidden = true; return; }
  el.hidden = false; el.innerHTML = `<div class="panel" style="margin:8px 0"><b>Split the foliar products into</b> <span class="seg">${[1, 2, 3].map(k => `<button type="button" data-fs="${k}" aria-pressed="${k === n}">${k} spray${k > 1 ? 's' : ''}</button>`).join('')}</span><p class="small" style="margin:6px 0 0">${FSPLIT_TXT[n]} Agree the split with Freddie before spraying; you can still move any product with its "Pass" box.</p></div>`;
  $('#pep').innerHTML = ''; [G, ...foliarSplit(F, n)].filter(P => P.length).forEach(P => mkPass(P)); recCheck(); }
$('#pefs').addEventListener('click', e => { const b = e.target.closest('[data-fs]'); if (b) drawFSplit(+b.dataset.fs); });
/* Freddie groups foliar products with a blank line between each spray; keep his groups and order */
function freddiePasses(rows2) { const G = rows2.filter(x => x.cat === 'G'), F = rows2.filter(x => x.cat !== 'G'), gs = [...new Set(F.map(x => x.grp ?? 0))].sort((a, b) => a - b);
  return [G, ...gs.map(g => F.filter(x => (x.grp ?? 0) === g))].filter(P => P.length); }
function openPlan(pre) { PLAN_REC = pre && pre.rec ? pre.rec : null; const f = $('#pef'); f.reset(); f.date.value = today(); $('#pep').innerHTML = ''; $('#pem').textContent = ''; if (pre) { f.title.value = pre.title || ''; if (pre.source) f.source.value = pre.source; }
  (pre && pre.passes ? pre.passes : [null]).forEach(P => { const c = mkPass(P); if (!P) mkSec(c.querySelector('.secs'), 'N', {}, true); });
  $('#pefs').hidden = true; if (pre && pre.fsplit) drawFSplit(pre.fsplit);
  recCheck(); $('#pedit').hidden = false; show('feed'); setTimeout(() => $('#pedit').scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }
$('#newplan').onclick = () => openPlan(); $('#peadd').onclick = () => { const c = mkPass(); mkSec(c.querySelector('.secs'), 'N', {}, true); }; $('#pecancel').onclick = () => { $('#pedit').hidden = true; };
$('#pef').onsubmit = e => { e.preventDefault(); const f = e.target; const passes = $$('#pep .pcard').map(c => Object.assign(readSecs(c.querySelector('.secs')), { water: rNum(c.querySelector('[name=pw]').value) })).filter(P => P.length);
  if (!passes.length) { $('#pem').textContent = 'Add at least one product.'; return; }
  const id = uuid(); queue('plans', 'insert', { id, title: f.title.value.trim(), source: f.source.value, plan_date: f.date.value, note: f.note.value.trim(), status: 'open', ...(PLAN_REC ? { rec: PLAN_REC } : {}) });
  passes.forEach((P, i) => queue('plan_items', 'insert', { id: uuid(), plan_id: id, seq: i + 1, cat: typeOf(P), products: [...P], status: 'planned', ...(P.water ? { water: P.water } : {}) }));
  $('#pedit').hidden = true; $('#plans').scrollIntoView({ behavior: 'smooth', block: 'start' }); };

/* ---------- SAPA list check ---------- */
// lib/sapa.json = SAPA registered product list for pecans (Oct 2023). Extra rows can be added in the sapa_list table.
let SAPA = store.get('sapa2', []), SAPA_SRC = '';
async function loadSapa() { try { const r = await fetch('lib/sapa.json', { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); SAPA_SRC = j.src; SAPA = j.items; } } catch (e) { }
  if (navigator.onLine) { try { const { data, error } = await sb.from('sapa_list').select('product,active,cat,target,rate,reg_no'); if (!error && data && data.length) SAPA = [...SAPA.filter(x => x.src !== 'db'), ...data.map(d => ({ product: d.product, active: d.active, cat: d.cat, reg_no: d.reg_no, src: 'db', uses: [{ t: d.target || '', dose: d.rate || '', phi: '' }] }))]; } catch (e) { } }
  store.set('sapa2', SAPA); sapaStatus(); drawPlans(); drawFeed(); }
function sapaStatus() { const el = $('#sapast'); if (el) el.textContent = SAPA.length ? `SAPA registered list (${SAPA_SRC.replace(/^.*update /, '') || 'loaded'}): ${SAPA.length} products. Disease, insect and weed products are checked against it, and the registered dose for the target is shown.` : 'SAPA list not loaded yet.'; }
const normP = s => String(s || '').toLowerCase().replace(/®|™/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function sapaFind(name) { const n = normP(name); if (!n || !SAPA.length) return null;
  return SAPA.find(x => normP(x.product) === n) || SAPA.find(x => { const m = normP(x.product); return m.length > 3 && (n.startsWith(m + ' ') || m.startsWith(n + ' ')); }) || false; }
const tMatch = (u, t) => { const a = normP(u.t), b = normP(t); return a && b && (a.includes(b) || b.includes(a)); };
function sapaBadge(name) { const r = sapaFind(name); return r === null ? '' : r ? ' <span class="ok small">✓ SAPA</span>' : ' <span class="warn small">⚠ not on SAPA list</span>'; }
function sapaText(r, target) { const U = r.uses || [], hit = target ? U.filter(u => tMatch(u, target)) : [];
  const fmt = u => `${u.t}${u.dose ? ': ' + u.dose : ''}${u.phi && !/^(Not applicable|N\/A|-)$/i.test(u.phi) ? ', ' + u.phi + ' days before harvest' : ''}`;
  let t = `✓ On the SAPA list: ${r.product}${r.active ? ' (' + r.active + ')' : ''}, reg. ${r.reg_no || '?'}. `;
  if (target && !hit.length && U.length && !/weed|adjuvant/i.test(U[0].t)) return { ok: false, t: t + `⚠ Not registered for "${target}". Registered for: ${U.map(u => u.t).join(', ')}.` };
  const show = hit.length ? hit : U; if (show.some(u => u.dose)) t += 'Registered dose: ' + [...new Set(show.map(fmt))].slice(0, 6).join('; ') + (show.length > 6 ? '…' : '') + '.';
  if (r.hhp) t += ' ⚠ Highly hazardous pesticide: only trained people may handle it.';
  return { ok: true, t }; }
function sapaRow(d) { const w = d.querySelector('p.warn,p.ok'); if (!w) return; const sec = d.closest('.sec'); const cat = sec ? sec.dataset.s : 'N'; const name = d.querySelector('[name=p]').value; if (!PEST(cat) || !name) { w.hidden = true; return; } const r = sapaFind(name);
  if (r === null) { w.hidden = true; return; } w.hidden = false; const tg = (sec.querySelector('[name=target]')?.value || '').trim();
  if (!r) { w.className = 'warn small'; w.textContent = '⚠ Not on the SAPA registered list for pecans. Check with your adviser before using it.'; return; }
  const x = sapaText(r, tg); w.className = (x.ok ? 'ok' : 'warn') + ' small'; w.textContent = x.t; }

/* ---------- recommendation and order quantities ---------- */
// Totals two ways: by the actual number of trees, and by area assuming the whole farm is 29 ha (a little spare over the 28.1 ha planted).
const FARM_HA = 29;
const treesIn = o => T.filter(t => t.o === o).length;
function sumProds(P) { const m = new Map(); P.forEach(p => { const k = normP(p.p) + '|' + (p.where || 'both') + '|' + (p.unit || ''); const r = rNum(p.rate); if (!m.has(k)) m.set(k, { ...p, rate: r == null ? p.rate : 0 }); const e = m.get(k); if (r != null && typeof e.rate === 'number') e.rate = Math.round((e.rate + r) * 1000) / 1000; }); return [...m.values()].map(p => ({ ...p, rate: String(p.rate) })); }
function orderRows(P, water) { water = water || 300; const plantedAll = haOf('both');
  return (P || []).filter(p => p.p).map(p => { const os = !p.where || p.where === 'both' ? ['P1', 'P2'] : [p.where]; const trees = os.reduce((a, o) => a + treesIn(o), 0), planted = os.reduce((a, o) => a + haOf(o), 0), area = FARM_HA * planted / plantedAll;
    const rate = rNum(p.rate), u = p.unit || 'kg/ha'; let b = uBaseO(u), k = /^(g|mL)$/i.test(b) ? 1 / 1000 : 1; const big = /^g$/i.test(b) ? 'kg' : /^mL$/i.test(b) ? 'L' : b;
    let perHa = null, perTree = null; if (rate != null) { if (/\/tree/i.test(u)) { perTree = rate * k; perHa = perTree * trees / planted; } else if (/\/100 ?L/i.test(u)) { perHa = rate * k * water / 100; perTree = perHa * planted / trees; } else { perHa = rate * k; perTree = perHa * planted / trees; } }
    const byTrees = perTree != null ? perTree * trees : null, byArea = perHa != null ? perHa * area : null, order = Math.max(byTrees || 0, byArea || 0);
    return { ...p, os, trees, area, big, perHa, perTree, byTrees, byArea, order }; }); }
const uBaseO = u => String(u || '').split('/')[0].trim() || 'kg';
const qty = (n, b) => { if (n == null) return '–'; if (/^kg/.test(b) && n >= 1000) return (Math.ceil(n / 10) / 100).toLocaleString('en-ZA') + ' t'; return Math.ceil(n).toLocaleString('en-ZA') + ' ' + b; };
const sm = (n, b) => n == null ? '–' : (n >= 10 ? Math.round(n).toLocaleString('en-ZA') : Math.round(n * 100) / 100) + ' ' + b;
function orderTable(P, title) { const R = orderRows(P); if (!R.length) return '';
  const rowsH = R.map(x => `<tr><td><b>${esc(x.p)}</b><div class="small muted">${esc(catName(x.cat || 'F'))}${x.where && x.where !== 'both' ? ' · ' + esc(x.where) + ' only' : ''}</div></td><td>${esc(x.rate || '–')} ${esc(x.unit || '')}<div class="small muted">${/\/ha/.test(x.unit || '') ? '= ' + sm(x.perTree, x.big) + '/tree' : '= ' + sm(x.perHa, x.big) + '/ha'}</div></td><td><b>${qty(x.order, x.big)}</b><div class="small muted">${x.trees.toLocaleString('en-ZA')} trees: ${qty(x.byTrees, x.big)}<br>${Math.round(x.area * 10) / 10} ha: ${qty(x.byArea, x.big)}</div></td></tr>`).join('');
  return `<div class="ordt">${title ? `<h4>${esc(title)}</h4>` : ''}<div class="scroll"><table class="tbl"><thead><tr><th>Product</th><th>Shortlands rate</th><th>Order</th></tr></thead><tbody>${rowsH}</tbody></table></div>
  <p class="small muted">Order = the larger of the two totals, rounded up. Rates per 100 L assume 300 L of water a hectare. P1 has ${treesIn('P1')} trees on ${haOf('P1')} ha, P2 ${treesIn('P2')} trees on ${haOf('P2')} ha.</p>
  <button type="button" class="btn alt sm" data-share-order="${esc(encodeURIComponent(JSON.stringify(R.map(x => [x.p, x.rate + ' ' + x.unit, qty(x.order, x.big), x.where || 'both']))))}">Share order list</button></div>`; }
document.addEventListener('click', async e => { const b = e.target.closest('[data-share-order]'); if (!b) return; const R = JSON.parse(decodeURIComponent(b.dataset.shareOrder));
  const txt = 'Draken Farming order list\n' + R.map(([p, r, q, w]) => `${p}: ${q} (${r}${w !== 'both' ? ', ' + w + ' only' : ''})`).join('\n');
  try { if (navigator.share) await navigator.share({ text: txt }); else { await navigator.clipboard.writeText(txt); b.textContent = 'Copied'; } } catch (err) { } });

/* ---------- leaf sap import (Shortlands workbook) ---------- */
const LEAF0 = JSON.parse(JSON.stringify(D.leaf));
function applyLeafImports(c) { if (!c) return; ORCH.forEach(o => { const base = JSON.parse(JSON.stringify(LEAF0[o])); const V = (c.vals || []).filter(v => v.orch === o);
  const ds = [...new Set([...base.dates, ...V.map(v => v.sample_date)])].sort(); const ix = new Map(ds.map((d, i) => [d, i]));
  base.params.forEach(p => { const nv = Array(ds.length).fill(null); base.dates.forEach((d, i) => { nv[ix.get(d)] = p.v[i]; }); p.v = nv; });
  V.forEach(v => { let p = base.params.find(x => x.s === v.sym); if (!p) { p = { n: v.sym, s: v.sym, std: v.std, v: Array(ds.length).fill(null) }; base.params.push(p); } const n = parseFloat(v.val); const t = String(v.val).trim(); p.v[ix.get(v.sample_date)] = (/^[<>]/.test(t) || !isFinite(n) || !/^[\d.\s-]+$/.test(t)) ? t : n; });
  base.dates = ds;
  (c.recs || []).filter(r => r.orch === o).forEach(r => { let e = base.recs.find(x => x.p === r.product && x.sec === r.sec); if (!e) { e = { p: r.product, sec: r.sec, a: [] }; base.recs.push(e); } if (!e.a.some(x => x[0] === r.rec_date)) e.a.push([r.rec_date, +r.rate]); });
  D.leaf[o] = base; }); HIST = buildHist(); }
async function loadLeafImports() { const c0 = store.get('leafimp', null); if (c0) { applyLeafImports(c0); drawFeed(); }
  if (!navigator.onLine) return; try { const [a, b] = await Promise.all([sb.from('leaf_import').select('orch,sample_date,sym,val,std').limit(20000), sb.from('leaf_recs').select('orch,rec_date,sec,product,rate').limit(20000)]);
    if (!a.error && !b.error) { const c = { vals: a.data, recs: b.data }; store.set('leafimp', c); applyLeafImports(c); drawFeed(); if ($('#leaf').classList.contains('on')) drawLeaf(); } } catch (e) { } }
const loadScript = src => new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); });
let LIMP = null;
$('#lfile').addEventListener('change', async e => { const f = e.target.files[0]; const el = $('#lprev'); if (!f) return; el.innerHTML = '<p class="small">Reading…</p>';
  try { await loadScript('lib/xlsx.full.min.js'); await loadScript('leafimport.js'); const r = parseShortlands(await f.arrayBuffer());
    if (!r.P1 && !r.P2) { el.innerHTML = '<p class="warn">This does not look like a Shortlands leaf sap workbook (no "Land: 1" or "Land: 2" sheet found).</p>'; return; }
    LIMP = r; let h = '';
    ORCH.forEach(o => { if (!r[o]) return; const have = new Set(D.leaf[o].dates), nw = r[o].dates.filter(d => !have.has(d)); const rd = r[o].recs.map(x => x.rec_date).sort().pop(); const L = r[o].recs.filter(x => x.rec_date === rd);
      h += `<div class="lpv"><b>${o}</b>: ${r[o].dates.length} samples in the file, <b>${nw.length} new</b>${nw.length ? ' (' + nw.map(esc).join(', ') + ')' : ''}.${rd ? `<br>Latest recommendation ${esc(rd)}: <b>granular</b> ${L.filter(x => x.sec === 'G').map(x => esc(x.product + ' ' + x.rate)).join(', ') || 'none'}; <b>foliar</b> ${L.filter(x => x.sec === 'F').map(x => esc(x.product + ' ' + x.rate)).join(', ') || 'none'}.` : ''}</div>`; });
    const LR = latestRec(r); if (LR.length) h += `<h4 style="margin:12px 0 4px">Shortlands recommendation ${esc(LR.date)}</h4>` + orderTable(LR.filter(x => x.cat === 'G'), 'Granular, spread on the ground') + orderTable(LR.filter(x => x.cat !== 'G'), 'Foliar, sprayed on the trees');
    el.innerHTML = h + `<div class="cols" style="margin-top:10px"><button class="btn" id="lsave">Save results</button><button class="btn alt" id="lplan">Save and make a plan</button></div><p class="small" id="lmsg" role="status"></p>`;
    $('#lsave').onclick = () => saveLeafImport(false); $('#lplan').onclick = () => saveLeafImport(true);
  } catch (err) { el.innerHTML = `<p class="warn">Could not read this file: ${esc(err.message || err)}</p>`; } });
function latestRec(r) { const rows2 = [], last = {}; ORCH.forEach(o => { if (r[o]) last[o] = r[o].recs.map(x => x.rec_date).sort().pop(); });
  const pick = o => r[o] ? r[o].recs.filter(x => x.rec_date === last[o]) : []; const A = pick('P1'), B = pick('P2'); const key = x => x.sec + '|' + x.product + '|' + x.rate;
  const solid = n => /SO4|MAP|MKP|KNO3|NO3|ureum|urea|kan\b|solu?bor|solibor|tegni|technical/i.test(n) && !/liquid|vloei/i.test(n);
  const mk = (x, where) => ({ p: x.product, rate: x.rate, unit: x.sec === 'F' && !solid(x.product) ? 'L/ha' : 'kg/ha', cat: x.sec, ...(x.grp != null ? { grp: x.grp } : {}), on: x.sec === 'G' ? 'ground' : 'tree', where });
  const kb = new Set(B.map(key)), ka = new Set(A.map(key)); A.forEach(x => rows2.push(mk(x, kb.has(key(x)) ? 'both' : 'P1'))); B.filter(x => !ka.has(key(x))).forEach(x => rows2.push(mk(x, 'P2')));
  rows2.date = last.P1 || last.P2 || ''; return rows2; }
async function saveLeafImport(plan) { const r = LIMP; if (!r) return; const m = $('#lmsg'); if (!navigator.onLine) { m.textContent = 'Saving needs signal.'; return; } m.textContent = 'Saving…';
  const V = [], RC = []; ORCH.forEach(o => { if (r[o]) { V.push(...r[o].vals); RC.push(...r[o].recs.map(({ grp, ...x }) => x)); } });
  try { for (let i = 0; i < V.length; i += 500) { const { error } = await sb.from('leaf_import').upsert(V.slice(i, i + 500), { onConflict: 'orch,sample_date,sym' }); if (error) throw error; }
    for (let i = 0; i < RC.length; i += 500) { const { error } = await sb.from('leaf_recs').upsert(RC.slice(i, i + 500), { onConflict: 'orch,rec_date,sec,product' }); if (error) throw error; }
  } catch (err) { m.textContent = 'Not saved: ' + (err.message || err) + (/relation|does not exist/.test(err.message || '') ? ' (run sprays.sql in Supabase first)' : ''); return; }
  m.textContent = 'Saved. The graphs now include these results.'; await loadLeafImports(); drawLeaf();
  if (plan) { const rows2 = latestRec(r);
    const rd = rows2.date; openPlan({ title: `Shortlands recommendation ${rd}`, source: 'Shortlands (leaf sap)', rec: rows2.map(x => ({ p: x.p, rate: x.rate, unit: x.unit, cat: x.cat, where: x.where })), passes: freddiePasses(rows2) });
    const nF = freddiePasses(rows2).length - (rows2.some(x => x.cat === 'G') ? 1 : 0); $('#pem').textContent = `Pass 1 is all the granular as one application (split it on site by logging what was put down each day). Then ${nF} foliar spray${nF === 1 ? '' : 's'} in Freddie's order, grouped as on his sheet. You can add disease, insect or weed products to any pass, then Save plan.`; } }

/* ---------- rain ---------- */
const WX = { lat: -28.6337, lon: 29.0010, fc: null, hist: null, src: 'model', per: 'cal', yrs: null, day: null, busy: false };
const ymd = d => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });
const addD = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
const dayLbl = s => new Date(s + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YC = ['#00727a', '#7abdd4', '#f2a900', '#2f6db5', '#c8412b', '#4f7a28', '#8a5a2b', '#009cab', '#6d4c9f', '#555'];
async function loadWeather() { if (WX.busy) return; WX.busy = true;
  const fc = store.get('om_fc', null), hi = store.get('om_hist', null); if (fc) WX.fc = fc; if (hi) WX.hist = hi; drawRain();
  if (navigator.onLine) { try {
    if (!fc || Date.now() - fc.at > 60 * 60e3) {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${WX.lat}&longitude=${WX.lon}&hourly=precipitation,precipitation_probability&daily=precipitation_sum,precipitation_probability_max&timezone=Africa%2FJohannesburg&past_days=7&forecast_days=8`;
      const j = await (await fetch(u)).json(); if (j && j.daily) { WX.fc = { at: Date.now(), daily: j.daily, hourly: j.hourly }; store.set('om_fc', WX.fc); } }
    const t = today(); if (!hi || hi.upd !== t) { const h = hi && hi.d ? hi : { d: {} }; const ks = Object.keys(h.d).sort(); const from = ks.length ? addD(ks[ks.length - 1], -10) : '2016-01-01', to = addD(t, -1);
      const j = await (await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${WX.lat}&longitude=${WX.lon}&start_date=${from}&end_date=${to}&daily=precipitation_sum&timezone=Africa%2FJohannesburg`)).json();
      if (j && j.daily) { j.daily.time.forEach((d, i) => { const v = j.daily.precipitation_sum[i]; if (v != null) h.d[d] = v; }); h.upd = t; WX.hist = h; store.set('om_hist', h); } }
  } catch (e) { } }
  WX.busy = false; drawRain(); }
function modelDay(d) { const f = WX.fc && WX.fc.daily; if (f) { const i = f.time.indexOf(d); if (i >= 0 && d < today() && f.precipitation_sum[i] != null && !(WX.hist && WX.hist.d && d in WX.hist.d)) return f.precipitation_sum[i]; } return WX.hist && WX.hist.d ? WX.hist.d[d] : undefined; }
function gaugeMap() { const m = {}; rows.rain.forEach(r => { m[r.rain_date] = (m[r.rain_date] || 0) + (+r.mm || 0); }); return m; }
function icForecast() { const sn = PR.snap || (store.get('probes', null) || {}).data; const r = sn && sn.recommendation ? Object.values(sn.recommendation).find(x => x.forecast) : null; const m = {};
  if (r) Object.entries(r.forecast).forEach(([k, f]) => { const mm = parseFloat((String(f.rain).match(/([\d.]+)\s*mm/) || [])[1]); m[k] = isFinite(mm) ? mm : null; }); return m; }
function drawRain() { const t = today(), F = WX.fc, ic = icForecast(), G = gaugeMap();
  $('#rstat').textContent = F ? `Forecast from Open-Meteo, updated ${new Date(F.at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}.` : (navigator.onLine ? 'Loading forecast…' : 'Offline: no forecast saved on this phone yet.');
  // next rain
  if (F && F.hourly) { const H = F.hourly, nowH = new Date().toLocaleString('sv-SE', { timeZone: 'Africa/Johannesburg' }).slice(0, 13).replace(' ', 'T');
    const i = H.time.findIndex((h, k) => h.slice(0, 13) >= nowH && H.precipitation[k] >= 0.2);
    if (i < 0) { $('#rnx').textContent = 'None expected in the next 7 days'; $('#rnx2').textContent = ''; }
    else { const d = H.time[i].slice(0, 10), j = F.daily.time.indexOf(d), tot = j >= 0 ? F.daily.precipitation_sum[j] : null, pr = j >= 0 ? F.daily.precipitation_probability_max[j] : null;
      $('#rnx').textContent = `${dayLbl(d)}, from about ${H.time[i].slice(11, 16)}`; $('#rnx2').textContent = `${tot != null ? tot.toFixed(1) + ' mm forecast that day' : ''}${pr != null ? ` · ${pr}% chance` : ''}`; } }
  // next 7 days
  if (F && F.daily) { const D = F.daily, days = D.time.filter(d => d >= t).slice(0, 7);
    $('#rfc').innerHTML = days.map(d => { const i = D.time.indexOf(d), mm = D.precipitation_sum[i] || 0, pr = D.precipitation_probability_max[i], icv = ic[new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }).replace(',', '')];
      return `<button data-rday="${d}" aria-pressed="${WX.day === d}" class="${mm >= 1 ? 'wet' : ''}">${esc(dayLbl(d).split(' ').slice(0, 2).join(' '))}<b>${mm.toFixed(1)}</b>mm${pr != null ? `<br>${pr}%` : ''}${icv != null ? `<br><span class="muted">IrriCheck ${icv}</span>` : ''}</button>`; }).join('');
    drawHours(); } else $('#rfc').innerHTML = '';
  // last 7 days
  const past = [...Array(7)].map((_, k) => addD(t, k - 7));
  $('#rpast').innerHTML = past.map(d => { const g = G[d], m = modelDay(d), v = g != null ? g : m; return `<div class="${v >= 1 ? 'wet' : ''}">${esc(dayLbl(d).split(' ').slice(0, 2).join(' '))}<b>${v == null ? '–' : (+v).toFixed(1)}</b>mm<br><span class="muted">${g != null ? 'gauge' : (m != null ? 'model' : '')}</span></div>`; }).join('');
  drawMonths();
  const R = [...rows.rain].sort((a, b) => String(b.rain_date).localeCompare(String(a.rain_date)));
  $('#rl tbody').innerHTML = R.length ? R.slice(0, 60).map(r => `<tr><td>${esc(r.rain_date)}</td><td>${esc(r.mm)}</td><td>${esc(r.note || '')}</td><td><button class="x" data-rd="${esc(r.rain_date)}" aria-label="Delete">×</button></td></tr>`).join('') : '<tr><td colspan="4" class="muted">No gauge readings recorded yet.</td></tr>'; }
function drawHours() { const F = WX.fc; if (!WX.day || !F || !F.hourly) { $('#rhr').hidden = true; return; } const H = F.hourly, idx = H.time.map((h, i) => h.startsWith(WX.day) ? i : -1).filter(i => i >= 0);
  const mx = Math.max(1, ...idx.map(i => H.precipitation[i] || 0)); $('#rhr').hidden = false;
  const wet = idx.filter(i => H.precipitation[i] >= 0.1).map(i => `${H.time[i].slice(11, 16)} ${H.precipitation[i]} mm`);
  $('#rhrt').textContent = `${dayLbl(WX.day)}, hour by hour${wet.length ? '' : ': no rain forecast'}`;
  $('#rhrs').innerHTML = idx.map(i => `<div title="${H.time[i].slice(11, 16)}: ${H.precipitation[i]} mm, ${H.precipitation_probability[i]}%"><span>${H.precipitation[i] >= 0.1 ? H.precipitation[i] : ''}</span><i style="height:${(H.precipitation[i] || 0) / mx * 80}px"></i>${+H.time[i].slice(11, 13) % 3 === 0 ? H.time[i].slice(11, 13) : ''}</div>`).join('') + (wet.length ? `<p class="small" style="flex:1 0 100%">${esc(wet.join(' · '))}</p>` : ''); }
$('#rfc').addEventListener('click', e => { const b = e.target.closest('[data-rday]'); if (!b) return; WX.day = WX.day === b.dataset.rday ? null : b.dataset.rday; drawRain(); });
function series() { if (WX.src === 'gauge') return gaugeMap(); const m = Object.assign({}, WX.hist ? WX.hist.d : {}); const f = WX.fc && WX.fc.daily; if (f) f.time.forEach((d, i) => { if (d < today() && !(d in m) && f.precipitation_sum[i] != null) m[d] = f.precipitation_sum[i]; }); return m; }
function drawMonths() { const S = series(), season = WX.per === 'season', yk = d => { const y = +d.slice(0, 4), mo = +d.slice(5, 7); return season ? (mo >= 7 ? y : y - 1) : y; };
  const mi = d => { const mo = +d.slice(5, 7) - 1; return season ? (mo + 6) % 12 : mo; }, ord = season ? [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5] : [...Array(12).keys()];
  const T = {}; Object.entries(S).forEach(([d, v]) => { if (v == null) return; const y = yk(d); (T[y] = T[y] || Array(12).fill(null)); T[y][mi(d)] = (T[y][mi(d)] || 0) + (+v); });
  const ys = Object.keys(T).map(Number).sort((a, b) => b - a), lbl = y => season ? `${y}/${String(y + 1).slice(2)}` : String(y), t = today(), cy = yk(t);
  $('#rsl').textContent = season ? 'mm this season' : 'mm this year';
  $('#rs').textContent = T[cy] ? T[cy].reduce((a, v) => a + (v || 0), 0).toFixed(0) : '–'; $('#rm').textContent = T[cy] && T[cy][mi(t)] != null ? T[cy][mi(t)].toFixed(0) : '–';
  if (!ys.length) { $('#ryrs').innerHTML = ''; $('#rch').innerHTML = `<p class="muted">${WX.src === 'gauge' ? 'No gauge readings recorded yet.' : 'Loading rainfall history…'}</p>`; $('#rtab').innerHTML = ''; return; }
  if (!WX.yrs || !WX.yrs.some(y => T[y])) WX.yrs = ys.slice(0, 3); const sel = WX.yrs.filter(y => T[y]).sort((a, b) => b - a), col = y => YC[ys.indexOf(y) % YC.length];
  $('#ryrs').innerHTML = ys.map(y => `<label><input type="checkbox" data-ry="${y}" ${sel.includes(y) ? 'checked' : ''}><i style="background:${col(y)}"></i>${lbl(y)}</label>`).join('');
  const W = 360, Hh = 180, pl = 30, pb = 18, mx = Math.max(10, ...sel.flatMap(y => T[y].map(v => v || 0))), gw = (W - pl) / 12, bw = Math.max(2, (gw - 4) / Math.max(1, sel.length));
  let g = ''; [0, .5, 1].forEach(f => { const yv = Hh - pb - f * (Hh - pb - 8); g += `<line x1="${pl}" x2="${W}" y1="${yv}" y2="${yv}" stroke="currentColor" opacity=".15"/><text x="${pl - 4}" y="${yv + 3}" text-anchor="end">${Math.round(f * mx)}</text>`; });
  ord.forEach((m, k) => { const x0 = pl + k * gw + 2; sel.forEach((y, j) => { const v = T[y][k] || 0, h = v / mx * (Hh - pb - 8); g += `<rect x="${x0 + j * bw}" y="${Hh - pb - h}" width="${bw - 1}" height="${h}" fill="${col(y)}"><title>${lbl(y)} ${MON[m]}: ${v.toFixed(0)} mm</title></rect>`; }); g += `<text x="${x0 + gw / 2 - 2}" y="${Hh - 4}" text-anchor="middle">${MON[m]}</text>`; });
  $('#rch').innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Monthly rainfall by year">${g}</svg>`;
  $('#rtab').innerHTML = `<thead><tr><th>Month</th>${sel.map(y => `<th>${lbl(y)}</th>`).join('')}</tr></thead><tbody>${ord.map((m, k) => `<tr><td>${MON[m]}</td>${sel.map(y => `<td>${T[y][k] == null ? '–' : T[y][k].toFixed(0)}</td>`).join('')}</tr>`).join('')}<tr><td><b>Total</b></td>${sel.map(y => `<td><b>${T[y].reduce((a, v) => a + (v || 0), 0).toFixed(0)}</b></td>`).join('')}</tr></tbody>`; }
$('#ryrs').addEventListener('change', e => { const c = e.target.closest('[data-ry]'); if (!c) return; const y = +c.dataset.ry; WX.yrs = c.checked ? [...new Set([...(WX.yrs || []), y])] : (WX.yrs || []).filter(x => x !== y); drawMonths(); });
$('#rsrc').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; WX.src = b.dataset.s; WX.yrs = null; $$('#rsrc button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawMonths(); });
$('#rper').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; WX.per = b.dataset.p; WX.yrs = null; $$('#rper button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawMonths(); });
$('#rl').addEventListener('click', e => { const b = e.target.closest('[data-rd]'); if (b && confirmOnce(b, '?')) queue('rain', 'delete', { rain_date: b.dataset.rd }); });
$('#rf').onsubmit = e => { e.preventDefault(); const f = e.target, mm = parseFloat(f.mm.value); if (!isFinite(mm)) { $('#rmsg').textContent = 'Enter the millimetres as a number.'; return; }
  queue('rain', 'insert', { rain_date: f.date.value, mm, note: f.note.value.trim() }); $('#rmsg').textContent = 'Saved.'; f.mm.value = ''; f.note.value = ''; };

/* ---------- documents ---------- */
async function drawDocs() { const Ld = [...rows.docs].sort((a, b) => String(b.doc_date || '').localeCompare(String(a.doc_date || '')));
  $('#dl').innerHTML = Ld.length ? Ld.map(d => `<div class="doc"><div style="flex:1"><div><a href="#" data-doc="${esc(d.path || '')}">${esc(d.name)}</a> ${d._pending ? '<span class="pend">waiting to send</span>' : ''}</div><div class="small muted">${esc(d.kind || '')} · ${esc(d.orch === 'both' ? 'P1 + P2' : d.orch || '')} ${d.doc_date ? '· ' + esc(d.doc_date) : ''} ${d.note ? '· ' + esc(d.note) : ''}</div></div></div>`).join('') : '<p class="muted">No documents yet. Add soil and leaf reports, drawings and advice here.</p>'; }
$('#dl').addEventListener('click', async e => { const a = e.target.closest('[data-doc]'); if (!a) return; e.preventDefault(); const p = a.dataset.doc; if (!p) return; const [u] = await photoUrls([p], 'docs'); if (u) window.open(u, '_blank'); });
$('#df').onsubmit = async e => { e.preventDefault(); const f = e.target, file = f.file.files[0]; if (!file) return;
  if (!navigator.onLine) { $('#dmsg').textContent = 'Documents need signal to upload.'; return; }
  $('#dmsg').textContent = 'Uploading…'; const path = `${FARM.ok && FARM.cur !== 'draken' ? FARM.cur + '/' : ''}${uuid()}/${file.name.replace(/[^\w.\-]+/g, '_')}`;
  const { error } = await sb.storage.from('docs').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) { $('#dmsg').textContent = 'Upload failed: ' + error.message; return; }
  queue('docs', 'insert', { id: uuid(), name: file.name, kind: f.kind.value, orch: f.orch.value, doc_date: f.date.value || today(), note: f.note.value.trim(), path });
  $('#dmsg').textContent = 'Uploaded.'; f.reset(); };

/* ---------- blocks ---------- */
$('#bt tbody').innerHTML = [1, 2, 3, 4, 5, 6].map(b => { const L2 = T.filter(t => t.b === b); const c = k => L2.filter(t => CV[t.cv].k === k).length; return `<tr><td><b style="color:${BC[b]}">Block ${b}</b></td><td>${b <= 3 ? 'P1' : 'P2'}</td><td>${BLK[b][0]} ha</td><td>${BLK[b][1] ? BLK[b][1] + ' m³/h' : 'not given'}</td><td>${L2.length}</td><td>${c('U')}</td><td>${c('B')}</td><td>${c('S')}</td></tr>`; }).join('');

/* ---------- private section (Dave and Betsie only) ---------- */
// Real protection is in Supabase: only listed emails can read the pdocs table or the private bucket.
// The PIN / fingerprint lock below stops anyone who picks up an unlocked phone.
const V = { member: false, until: 0, docs: [], timer: null };
const vKey = () => 'vault_' + (user ? user.email.toLowerCase() : '');
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
async function pinHash(pin, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(salt), iterations: 150000, hash: 'SHA-256' }, k, 256)); }
async function checkVault() { if (!user) return; let ok = store.get('vm_' + user.email.toLowerCase(), false);
  if (navigator.onLine) { try { const { data, error } = await sb.rpc('is_private_member'); if (!error) { ok = data === true; store.set('vm_' + user.email.toLowerCase(), ok); } } catch (e) { } }
  V.member = ok; $('#vtab').hidden = $('#wtab').hidden = !ok; if (!ok) { ['wage_workers', 'wage_days'].forEach(t => { rows[t] = []; saveLocal(t); }); if ($('#vault').classList.contains('on') || $('#wages').classList.contains('on')) show('map'); } }
function vLock(msg) { V.until = 0; V.docs = []; clearTimeout(V.timer); $('#vdl').innerHTML = ''; $('#vfinb').innerHTML = ''; $('#vloanb').innerHTML = ''; $('#vbody').hidden = true; if ($('#vault').classList.contains('on')) vaultShow(); if (msg) $('#vmsg').textContent = msg; }
function vOpen() { V.until = Date.now() + 5 * 60e3; clearTimeout(V.timer); V.timer = setTimeout(() => vLock('Locked after 5 minutes.'), 5 * 60e3);
  $('#vlock').hidden = true; $('#vbody').hidden = false; $('#vmsg').textContent = ''; const c = store.get(vKey(), {});
  $('#vbioset').hidden = !!c.cred || !window.PublicKeyCredential; loadPdocs(); loadFin(); loadLoan(); }
async function vaultShow() { if (!V.member) { show('map'); return; }
  if (Date.now() < V.until) { vOpen(); return; }
  const c = store.get(vKey(), {}); $('#vlock').hidden = false; $('#vbody').hidden = true;
  $('#vsetup').hidden = !!c.hash; $('#vunlock').hidden = !c.hash; $('#vrf').hidden = true; $('#vbio').hidden = !c.cred;
  if (c.cred && !V.tried) { V.tried = true; bioUnlock(); } }
async function bioUnlock() { const c = store.get(vKey(), {}); if (!c.cred) return;
  try { await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: unb64(c.cred) }], userVerification: 'required', timeout: 60000 } }); c.bad = 0; store.set(vKey(), c); vOpen(); }
  catch (e) { $('#vmsg').textContent = 'Fingerprint / face not accepted. Try again or use your PIN.'; } }
$('#vbio').onclick = bioUnlock;
$('#vsf').onsubmit = async e => { e.preventDefault(); const f = e.target; if (f.pin.value !== f.pin2.value) { $('#vmsg').textContent = 'The two PINs are different.'; return; }
  const salt = b64(rnd(16)); store.set(vKey(), { salt, hash: await pinHash(f.pin.value, salt), bad: 0 }); f.reset(); vOpen(); };
$('#vpf').onsubmit = async e => { e.preventDefault(); const f = e.target, c = store.get(vKey(), {});
  if (await pinHash(f.pin.value, c.salt) === c.hash) { c.bad = 0; store.set(vKey(), c); f.reset(); vOpen(); return; }
  c.bad = (c.bad || 0) + 1; store.set(vKey(), c); f.reset();
  if (c.bad >= 5) { store.set(vKey(), {}); $('#vmsg').textContent = 'Five wrong PINs. Signing out for safety.'; setTimeout(async () => { await sb.auth.signOut(); store.set('wasIn', false); location.reload(); }, 1500); }
  else $('#vmsg').textContent = `Wrong PIN. ${5 - c.bad} tries left.`; };
$('#vforgot').onclick = () => { $('#vrf').hidden = false; $('#vmsg').textContent = 'Enter the password you use to sign in to this app.'; };
$('#vrf').onsubmit = async e => { e.preventDefault(); const f = e.target; if (!navigator.onLine) { $('#vmsg').textContent = 'Resetting needs signal.'; return; }
  const { error } = await sb.auth.signInWithPassword({ email: user.email, password: f.pw.value }); f.reset();
  if (error) { $('#vmsg').textContent = 'Password not recognised.'; return; } store.set(vKey(), {}); V.tried = true; $('#vmsg').textContent = 'Lock removed. Choose a new PIN.'; vaultShow(); };
$('#vbioadd').onclick = async () => { const c = store.get(vKey(), {});
  try { const cr = await navigator.credentials.create({ publicKey: { challenge: rnd(32), rp: { name: 'Draken Farming App' }, user: { id: rnd(16), name: user.email, displayName: user.email },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
    c.cred = b64(cr.rawId); store.set(vKey(), c); $('#vbioset').hidden = true; $('#vdmsg').textContent = 'Fingerprint / face unlock is on for this phone.'; }
  catch (e) { $('#vdmsg').textContent = 'This phone did not allow fingerprint / face unlock. The PIN still works.'; } };
$('#vlockbtn').onclick = () => vLock('Locked.');
document.addEventListener('visibilitychange', () => { if (document.hidden && V.until) { V.tried = false; vLock(); } });
const Rf = n => (n < 0 ? '−R ' : 'R ') + Math.abs(Math.round(n)).toLocaleString('en-ZA');
async function loadFin() { const el = $('#vfinb'); if (!navigator.onLine) { el.innerHTML = '<p class="small muted">Needs signal.</p>'; return; }
  const { data, error } = await sb.from('pfin').select('data').eq('id', 'summary').maybeSingle();
  if (error || !data) { el.innerHTML = '<p class="small muted">Not set up yet: run private_financials.sql in Supabase.</p>'; return; }
  const d = data.data;
  if (!d.loan) { el.innerHTML = '<p class="small muted">Run the latest private_financials.sql in Supabase to see the new layout.</p>'; return; }
  const L = d.loan, last = L[L.length - 1], pin = L.reduce((a, x) => a + Math.max(0, x.mv), 0), pout = -L.reduce((a, x) => a + Math.min(0, x.mv), 0), c10 = (d.coc || []).find(x => x.rate === '10%') || {};
  const T = (head, rows) => `<div class="scroll"><table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  el.innerHTML = `<h3>Loan account by year, from the statements</h3><div class="pgrid"><div><span>Owed to you at ${esc(d.asof)}</span><b>${Rf(last.bal)}</b></div><div><span>Put in</span><b>${Rf(pin)}</b></div><div><span>Paid back</span><b>${Rf(pout)}</b></div><div><span>Worth at 10% by ${esc(d.cocA || 'Feb 2025')}</span><b>${Rf((c10.a ?? c10.feb25) || 0)}</b></div></div>
  ${T(['Year', 'Put in / (paid back)', 'Balance'], L.map(x => [esc(x.y), Rf(x.mv), Rf(x.bal)]))}
  <h3>Per hectare, year by year</h3>
  ${T(['Year', 'Revenue', 'Nut sales', 'Fertiliser &amp; poison', 'Fuel', 'Labour'], d.years.map(y => [esc(y.y), Rf(y.rha), Rf(y.nha), Rf(y.fert), Rf(y.fuel), Rf(y.lab)]))}
  <h3>Signed results</h3>
  ${T(['Year', 'Revenue', 'Costs', 'Profit before tax'], d.years.map(y => [esc(y.y), Rf(y.rev), Rf(y.cost), Rf(y.pbt)]))}
  <h3>At a cost of capital</h3>
  ${T(['Interest a year', 'Worth by ' + esc(d.cocA || 'Feb 2025'), 'Worth by ' + esc(d.cocB || 'Feb 2026'), 'Still to recover'], (d.coc || []).map(x => [esc(x.rate === '0%' ? '0% (cash only)' : x.rate), Rf(x.a ?? x.feb25), Rf(x.b ?? x.feb26), Rf(x.gap)]))}
  <p class="small muted">"Still to recover" is after the company's book value of ${Rf(d.book)}. ${esc(d.notes || '')}</p>`; }
async function loadLoan() { const el = $('#vloanb'); if (!navigator.onLine) { el.innerHTML = '<p class="small muted">Needs signal.</p>'; return; }
  const { data, error } = await sb.from('ploan').select('*').order('as_at', { ascending: false });
  if (error) { el.innerHTML = '<p class="small muted">Not set up yet: run loan_account.sql in Supabase.</p>'; return; }
  V.loan = data || []; drawLoan(); }
function drawLoan() { const el = $('#vloanb'), L = V.loan || []; if (!L.length) { el.innerHTML = '<p class="small muted">No balances yet.</p>'; return; }
  const tot = r => Number(r.total ?? ((+r.dave || 0) + (+r.betsie || 0))), a = L[0], b = L[1], ch = b ? tot(a) - tot(b) : null;
  const fd = d => new Date(d + 'T00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
  el.innerHTML = `<div class="pgrid"><div><span>Owed to you at ${esc(fd(a.as_at))}</span><b>${Rf(tot(a))}</b></div>
    ${a.dave != null || a.betsie != null ? `<div><span>In Dave's name</span><b>${Rf(+a.dave || 0)}</b></div><div><span>In Betsie's name</span><b>${Rf(+a.betsie || 0)}</b></div>` : ''}
    ${ch != null ? `<div><span>Change since ${esc(fd(b.as_at))}</span><b>${ch >= 0 ? '+' : ''}${Rf(ch)}</b></div>` : ''}</div>
    <p class="small muted">Latest from: ${esc(a.source || '—')}${a.note ? ' · ' + esc(a.note) : ''}. Interest-free, no fixed repayment terms.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>As at</th><th>Dave</th><th>Betsie</th><th>Total</th><th>Source</th><th></th></tr></thead><tbody>${L.map(r => `<tr><td>${esc(fd(r.as_at))}</td><td>${r.dave == null ? '—' : Rf(+r.dave)}</td><td>${r.betsie == null ? '—' : Rf(+r.betsie)}</td><td>${Rf(tot(r))}</td><td>${esc(r.source || '')}</td><td><button class="x" data-lx="${esc(r.id)}" aria-label="Delete">×</button></td></tr>`).join('')}</tbody></table></div>`; }
$('#vloanb').addEventListener('click', async e => { if (Date.now() > V.until) return vLock();
  const x = e.target.closest('[data-lx]'); if (x && confirmOnce(x, '?')) { await sb.from('ploan').delete().eq('id', x.dataset.lx); V.loan = V.loan.filter(r => r.id !== x.dataset.lx); drawLoan(); } });
$('#vlf').onsubmit = async e => { e.preventDefault(); if (Date.now() > V.until) return vLock(); const f = e.target;
  if (!navigator.onLine) { $('#vlmsg').textContent = 'Saving needs signal.'; return; }
  const n = v => v === '' ? null : Number(v), row = { as_at: f.d.value, dave: n(f.dave.value), betsie: n(f.bet.value), source: f.src.value.trim() || 'Entered in the app' };
  if (row.dave == null && row.betsie == null) { $('#vlmsg').textContent = 'Enter at least one amount.'; return; }
  const { data, error } = await sb.from('ploan').insert(row).select().single();
  if (error) { $('#vlmsg').textContent = 'Not saved: ' + error.message; return; }
  V.loan = [data, ...(V.loan || [])].sort((p, q) => q.as_at.localeCompare(p.as_at)); drawLoan(); f.reset(); $('#vlmsg').textContent = 'Saved.'; };
async function loadPdocs() { if (!navigator.onLine) { $('#vdl').innerHTML = '<p class="muted">Private documents need signal to open.</p>'; return; }
  const { data, error } = await sb.from('pdocs').select('*').order('doc_date', { ascending: false });
  if (error) { $('#vdl').innerHTML = '<p class="muted">Could not load private documents. If the private setup has not been run in Supabase yet, run supabase/private.sql.</p>'; return; }
  V.docs = data || []; drawPdocs(); }
function drawPdocs() { $('#vdl').innerHTML = V.docs.length ? V.docs.map(d => `<div class="doc"><div style="flex:1"><div><a href="#" data-pd="${esc(d.path || '')}">${esc(d.name)}</a></div><div class="small muted">${esc(d.kind || '')}${d.doc_date ? ' · ' + esc(d.doc_date) : ''}${d.note ? ' · ' + esc(d.note) : ''} · ${esc(d.by_email || '')}</div></div><button class="x" data-pdx="${esc(d.id)}" aria-label="Delete">×</button></div>`).join('') : '<p class="muted">No private documents yet.</p>'; }
$('#vdl').addEventListener('click', async e => { if (Date.now() > V.until) return vLock();
  const a = e.target.closest('[data-pd]'); if (a) { e.preventDefault(); const { data } = await sb.storage.from('private').createSignedUrl(a.dataset.pd, 300); if (data && data.signedUrl) window.open(data.signedUrl, '_blank'); return; }
  const x = e.target.closest('[data-pdx]'); if (x && confirmOnce(x, '?')) { const d = V.docs.find(r => r.id === x.dataset.pdx); if (!d) return;
    if (d.path) await sb.storage.from('private').remove([d.path]); await sb.from('pdocs').delete().eq('id', d.id); V.docs = V.docs.filter(r => r !== d); drawPdocs(); } });
$('#vdf').onsubmit = async e => { e.preventDefault(); if (Date.now() > V.until) return vLock(); const f = e.target, file = f.file.files[0]; if (!file) return;
  if (!navigator.onLine) { $('#vdmsg').textContent = 'Uploading needs signal.'; return; }
  $('#vdmsg').textContent = 'Uploading…'; const path = `${uuid()}/${file.name.replace(/[^\w.\-]+/g, '_')}`;
  const { error } = await sb.storage.from('private').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) { $('#vdmsg').textContent = 'Upload failed: ' + error.message; return; }
  const row = { name: file.name, kind: f.kind.value, doc_date: f.date.value || today(), note: f.note.value.trim(), path };
  const r2 = await sb.from('pdocs').insert(row).select().single();
  if (r2.error) { $('#vdmsg').textContent = 'Saved the file but not its details: ' + r2.error.message; return; }
  V.docs.unshift(r2.data); drawPdocs(); $('#vdmsg').textContent = 'Uploaded.'; f.reset(); };

/* ---------- wages (Dave and Betsie only; enforced in Supabase by wages.sql) ---------- */
const WG = { start: null, col: store.get('wagesCol', false), oth: false, ok: store.get('wagesOk', false), ver: 0, setup: false };
const wIso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const wAdd = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return wIso(d); };
const wSat = iso => wAdd(iso, -((new Date(iso + 'T12:00').getDay() + 1) % 7));
const wFmt = (iso, o = { day: 'numeric', month: 'short' }) => new Date(iso + 'T12:00').toLocaleDateString('en-ZA', o);
const wR = n => 'R ' + (Math.round(n * 100) / 100).toLocaleString('en-ZA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const wDays = s => rows.wage_days.filter(d => d.day >= s && d.day <= wAdd(s, 6));
const wPeople = s => { const has = new Set(wDays(s).map(d => d.worker)); return rows.wage_workers.filter(w => w.active !== false || has.has(w.id)).sort((a, b) => a.name.localeCompare(b.name)); };
const wRate = () => { const w = rows.wage_workers.find(x => x.active !== false); return w ? +w.rate : 220; };
const wTel = p => String(p || '').replace(/\D/g, '').replace(/^0027/, '27').replace(/^0/, '27');
const wQueue = (t, op, row) => { WG.ver++; return queue(t, op, row); };
const wAct = s => new Set([...wDays(s).map(d => d.worker), ...WCK.ev.map(e => e.worker)]);
const wWeekly = (w, s, act) => !WG.col || act.has(w.id) || (!!w.last_on && w.last_on >= wAdd(s, -61));
function wagesShow() { if (!WG.start) WG.start = wSat(today()); drawWages(); loadWages(); loadWPhotos(); loadClockWeek(); loadStaff(); loadConsents(); }
/* Photos live in the private storage bucket (Dave and Betsie only): wages-face/<worker>.jpg and wages-card/<worker>.jpg */
const WP = { face: new Map(), card: new Set(), open: null, pick: null, unl: 0, view: null };
const wPath = (k, id) => `wages-${k}/${id}.jpg`;
async function loadWPhotos() { if (!navigator.onLine || !V.member) return; const st = sb.storage.from('private');
  try { const [f, c] = await Promise.all(['wages-face', 'wages-card'].map(d => st.list(d, { limit: 1000 }))); if (f.error || c.error) return;
    const ids = L => (L || []).filter(x => x.name.endsWith('.jpg')).map(x => x.name.slice(0, -4)); WP.card = new Set(ids(c.data));
    const fi = ids(f.data); const m = new Map(); if (fi.length) { const { data } = await st.createSignedUrls(fi.map(i => wPath('face', i)), 3600); (data || []).forEach((d, i) => d.signedUrl && m.set(fi[i], d.signedUrl)); } WP.face = m; drawWages(); } catch (e) { } }
async function loadWages() { if (!navigator.onLine || !V.member) return; const s = WG.start, v = WG.ver, a = wAdd(s, -7), b = wAdd(s, 13);
  const [w, d] = await Promise.all([sb.from('wage_workers').select('*'), sb.from('wage_days').select('*').gte('day', a).lte('day', b)]).catch(e => [{ error: e }, {}]);
  if (w.error || d.error) { const m = [w.error, d.error].map(e => e ? (e.code || '') + ' ' + e.message : '').join(' '); if (/does not exist|schema cache|PGRST205|42P01/.test(m)) { WG.ok = false; WG.setup = true; store.set('wagesOk', false); } drawWages(); return; }
  WG.ok = true; WG.setup = false; store.set('wagesOk', true);
  const lc = await sb.from('wage_workers').select('last_on').limit(1).then(r => r, e => ({ error: e })); if (!lc.error) WG.col = true; else if (/42703|does not exist/.test((lc.error.code || '') + ' ' + lc.error.message)) WG.col = false; store.set('wagesCol', WG.col);
  if (v !== WG.ver) { setTimeout(loadWages, 1500); drawWages(); return; } // something was tapped meanwhile: fetch again
  rows.wage_workers = w.data; rows.wage_days = [...rows.wage_days.filter(x => x.day < a || x.day > b), ...d.data];
  outbox.filter(o => o.table === 'wage_workers' || o.table === 'wage_days').forEach(o => { const L = rows[o.table], i = L.findIndex(r => r.id === o.row.id); if (o.op === 'delete') { if (i >= 0) L.splice(i, 1); } else if (i >= 0) L[i] = { ...L[i], ...o.row }; else L.push({ ...o.row }); });
  saveLocal('wage_workers'); saveLocal('wage_days'); drawWages(); drawClockWeek(); }
function wSums() { const D7 = wDays(WG.start), sum = k => D7.filter(d => !k || d.work === k).reduce((a, d) => a + +d.rate, 0), n = k => D7.filter(d => d.work === k).length; return { all: sum(), c: sum('cattle'), p: sum('pecan'), nc: n('cattle'), np: n('pecan') }; }
function drawWages() { if (!WG.start) return; const s = WG.start, fri = wAdd(s, 6);
  $('#wsetup').hidden = !WG.setup; $('#wbody').hidden = !WG.ok;
  if (!WG.ok) return;
  $('#wwk').textContent = `Sat ${wFmt(s)} – Fri ${wFmt(fri)}`; $('#wpay').textContent = `Owed on Friday ${wFmt(fri, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const S = wSums(); $('#wtot').textContent = wR(S.all); $('#wsplit').textContent = `Cattle ${wR(S.c)} (${S.nc} day${S.nc === 1 ? '' : 's'}) · Pecans ${wR(S.p)} (${S.np} day${S.np === 1 ? '' : 's'})`;
  const un = wPeople(s).reduce((a, w) => a + [0, 1, 2, 3, 4, 5, 6].filter(i => { const d = wAdd(s, i); return WCK.on.has(w.id + d) && !rows.wage_days.some(x => x.id === `${w.id}_${d}`); }).length, 0);
  if (un) $('#wsplit').innerHTML += `<p class="warn">${un} clocked-in day${un === 1 ? '' : 's'} marked "?" not counted yet. Tap to choose cattle or pecans.</p>`;
  const by = new Map(wDays(s).map(d => [d.worker + d.day, d])), act = wAct(s), find = $('#wfind').value.trim(), P = wPeople(s).filter(w => find ? nHit(find, w.name) : wWeekly(w, s, act)).sort((a, b) => act.has(b.id) - act.has(a.id)), dd = [0, 1, 2, 3, 4, 5, 6].map(i => wAdd(s, i));
  $('#wlist').innerHTML = P.length ? P.map(w => { const mine = dd.map(d => by.get(w.id + d)).filter(Boolean);
    return `<div class="wcard"><div class="wtop"><b>${esc(w.name)}</b><span>${mine.length} day${mine.length === 1 ? '' : 's'} · <b>${wR(mine.reduce((a, d) => a + +d.rate, 0))}</b></span></div><div class="wdays">${dd.map(d => { const r = by.get(w.id + d), k = r ? r.work : '', ck = !k && WCK.on.has(w.id + d); return `<button class="${k || (ck ? 'seen' : '')}" data-ww="${esc(w.id)}" data-wd="${d}" aria-label="${esc(w.name)}, ${wFmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${k || (ck ? 'clocked in, not marked yet' : 'not working')}"><small>${wFmt(d, { weekday: 'short' }).slice(0, 3)}</small>${k ? k[0].toUpperCase() : ck ? '?' : '–'}</button>`; }).join('')}</div></div>`; }).join('') : `<p class="muted">${$('#wfind').value ? 'No name like that.' : 'No workers yet. Add them below.'}</p>`;
  const A = rows.wage_workers.filter(w => w.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const card = w => { const f = WP.face.get(w.id), has = WP.card.has(w.id), row = (k, t) => `<div class="wph"><b>${t}</b><div class="links"><button class="btn alt sm" data-wp="cam" data-k="${k}">Take photo</button><button class="btn alt sm" data-wp="gal" data-k="${k}">From gallery</button>${(k === 'face' ? f : has) ? `${k === 'card' ? '<button class="btn sm" data-wp="see" data-k="card">🔒 View</button>' : ''}<button class="btn alt sm" data-wp="del" data-k="${k}">Delete</button>` : ''}</div></div>`;
    return `<div class="wrk" data-wid="${esc(w.id)}"><div class="doc">${f ? `<img class="wface" src="${esc(f)}" alt="Photo of ${esc(w.name)}">` : `<span class="wface">${esc(w.name.slice(0, 1).toUpperCase())}</span>`}<div style="flex:1"><b>${esc(w.name)}</b><div class="small">${w.phone ? `<a href="tel:${esc(w.phone)}">${esc(w.phone)}</a>` : '<span class="muted">No number</span>'}${has ? ' · bank card saved' : ''}${CS.ok ? (csOf(w.id) ? ' · signed' : ' · <b>not signed</b>') : ''}</div></div><button class="btn alt sm" data-wp="open" aria-expanded="${WP.open === w.id}">Details</button></div>${WP.open === w.id ? `<div class="panel">${CS.ok ? (c => `<div class="wph"><b>POPIA sign-off</b><div class="small">${c ? `Signed ${wFmt(ckDay(c.at), { day: 'numeric', month: 'short', year: 'numeric' })}. Photos: ${c.photo ? 'yes' : 'no'}. Bank card photo: ${c.card ? 'yes' : 'no'}.` : 'Not signed yet.'}</div><div class="links"><button class="btn ${c ? 'alt ' : ''}sm" data-wp="sign">${c ? 'Sign again / change' : 'Sign now'}</button>${c && !c.wait ? '<button class="btn alt sm" data-wp="cs">View</button>' : ''}</div></div>`)(csOf(w.id)) : ''}${row('face', 'Photo of the person')}${row('card', 'Bank card')}<p class="small muted">Front of the card only. Never photograph the back, because of the 3-digit code.</p><button class="btn alt sm" data-wx="${esc(w.id)}">Remove worker</button>${WG.col && w.last_on && wWeekly(w, s, act) && !act.has(w.id) ? ` <button class="btn alt sm" data-wp="off">Take off the weekly list</button>` : ''}</div>` : ''}</div>`; };
  const on = A.filter(w => wWeekly(w, s, act)), off = A.filter(w => !wWeekly(w, s, act));
  $('#wwork').innerHTML = `${off.length ? `<h3>On the weekly list (${on.length})</h3>` : ''}${on.map(card).join('')}${off.length ? `<details class="panel" id="woth" ${WG.oth ? 'open' : ''}><summary><b>Others (${off.length})</b>, not in the last 2 months</summary>${off.map(card).join('')}</details>` : ''}`;
  if ($('#woth')) $('#woth').ontoggle = e => { WG.oth = e.target.open; };
  $('#wothf').hidden = !off.length; if (document.activeElement !== $('#wothf').w) $('#wothf').w.innerHTML = '<option value="">Choose a name</option>' + off.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('');
  if (document.activeElement !== $('#wrate').rate) $('#wrate').rate.value = wRate();
  const can = 'contacts' in navigator && 'ContactsManager' in window; $('#wpick').hidden = !can; if (!can) $('#wpickn').textContent = 'To pick straight from your contacts, open this app on your Android phone. On this device, type them in here.'; }
function wSet(worker, day, work) { const id = `${worker}_${day}`, w = rows.wage_workers.find(x => x.id === worker), old = rows.wage_days.find(d => d.id === id);
  if (!work) { if (old) wQueue('wage_days', 'delete', { id }); } else { wQueue('wage_days', 'insert', { id, worker, day, work, rate: old ? +old.rate : +w.rate }); if (WG.col && (!w.last_on || w.last_on < day)) wQueue('wage_workers', 'update', { id: worker, last_on: day }); } }
$('#wlist').addEventListener('click', e => { const b = e.target.closest('[data-ww]'); if (!b) return; const { ww, wd } = b.dataset, r = rows.wage_days.find(d => d.id === `${ww}_${wd}`);
  wSet(ww, wd, !r ? 'cattle' : r.work === 'cattle' ? 'pecan' : ''); const n = $(`#wlist [data-ww="${CSS.escape(ww)}"][data-wd="${wd}"]`); if (n) n.focus({ preventScroll: true }); });
const wGo = n => { WG.start = wAdd(WG.start, n); $('#wmsg').textContent = ''; drawWages(); loadWages(); loadClockWeek(); };
$('#wprev').onclick = () => wGo(-7); $('#wnext').onclick = () => wGo(7);
$('#wcopy').onclick = () => { const s = WG.start, act = new Set(rows.wage_workers.filter(w => w.active !== false).map(w => w.id)), have = new Set(wDays(s).map(d => d.id)); let n = 0;
  wDays(wAdd(s, -7)).forEach(d => { const day = wAdd(d.day, 7); if (act.has(d.worker) && !have.has(`${d.worker}_${day}`)) { wSet(d.worker, day, d.work); n++; } });
  $('#wmsg').textContent = n ? `Copied ${n} days. Days already filled in were left alone.` : 'Nothing to copy from last week.'; };
$('#wshare').onclick = async () => { const s = WG.start, S = wSums(), L = wPeople(s).map(w => [w, wDays(s).filter(d => d.worker === w.id)]).filter(x => x[1].length);
  if (!L.length) { $('#wmsg').textContent = 'No days filled in for this week yet.'; return; }
  const text = [`Wages: Sat ${wFmt(s)} to Fri ${wFmt(wAdd(s, 6))}`, ...L.map(([w, d]) => `${w.name}: ${d.length} day${d.length === 1 ? '' : 's'} = ${wR(d.reduce((a, x) => a + +x.rate, 0))}`), `Total: ${wR(S.all)}`].join('\n');
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); $('#wmsg').textContent = 'Pay list copied. Paste it where you need it.'; } } catch (e) { if (e.name !== 'AbortError') $('#wmsg').textContent = 'Could not send the pay list.'; } };
function wAddWorker(name, phone, last = today()) { name = String(name || '').trim(); phone = String(phone || '').trim(); if (!name) name = phone; if (!name) return false;
  const t = wTel(phone), dup = rows.wage_workers.find(w => (t && wTel(w.phone) === t) || w.name.toLowerCase() === name.toLowerCase());
  const lo = WG.col && last ? { last_on: last } : {};
  if (dup) { const u = { ...(phone && !dup.phone ? { phone } : {}), ...(dup.active === false ? { active: true, rate: wRate() } : {}), ...(lo.last_on && (!dup.last_on || dup.last_on < last) ? lo : {}) }; if (Object.keys(u).length) wQueue('wage_workers', 'update', { id: dup.id, ...u }); return dup.active === false; }
  wQueue('wage_workers', 'insert', { id: uuid(), name, phone: phone || null, rate: wRate(), active: true, ...lo }); return true; }
$('#wothf').onsubmit = e => { e.preventDefault(); const id = e.target.w.value, w = rows.wage_workers.find(x => x.id === id); if (!w) return; e.target.w.blur(); const d = WG.start > today() ? WG.start : wAdd(WG.start, 6) < today() ? wAdd(WG.start, 6) : today();
  wQueue('wage_workers', 'update', { id, last_on: w.last_on > d ? w.last_on : d }); $('#wmsg').textContent = `${w.name} is on the weekly sheet. Tap the days worked.`; };
$('#wpick').onclick = async () => { let c; try { c = await navigator.contacts.select(['name', 'tel'], { multiple: true }); } catch (e) { $('#wmsg').textContent = ''; $('#wpickn').textContent = 'The contact list did not open. Type the worker in below instead.'; return; }
  const n = c.filter(x => wAddWorker((x.name || [])[0], (x.tel || [])[0])).length; if (c.length) $('#wpickn').textContent = `Added ${n} worker${n === 1 ? '' : 's'}${c.length > n ? `; ${c.length - n} already on the list` : ''}.`; };
$('#wadd').onsubmit = e => { e.preventDefault(); const f = e.target; const ok = wAddWorker(f.elements.name.value, f.phone.value); $('#wpickn').textContent = ok ? 'Worker added.' : 'That worker is already on the list.'; if (ok) f.reset(); };
$('#wbulk').onsubmit = e => { e.preventDefault(); const f = e.target, L = f.list.value.split('\n').map(x => x.trim()).filter(Boolean); let n = 0;
  const hd = x => /^others:?$/i.test(x); if (L.some(hd) && !WG.col) { $('#wpickn').textContent = 'First do the switch-on steps under "Clock-ins this week" above, then paste the list again.'; return; }
  let oth = false, tot = 0; L.forEach(x => { if (hd(x)) { oth = true; return; } tot++; const q = x.split(/[,;\t]/).map(y => y.trim()), day = q.slice(1).find(y => /^\d{4}-\d\d-\d\d$/.test(y)); if (wAddWorker(q[0], q.slice(1).find(y => y && y !== day) || '', oth ? null : day || today())) n++; });
  $('#wpickn').textContent = `Added ${n} worker${n === 1 ? '' : 's'}${tot > n ? `; ${tot - n} already on the list` : ''}.`; f.reset(); toast(`${n} workers added`); };
const nHit = (q, n) => !q || n.toLowerCase().includes(q.trim().toLowerCase());
$('#wfind').oninput = () => drawWages(); $('#ckfind').oninput = () => drawClock();
$('#wrate').onsubmit = e => { e.preventDefault(); const r = +String(e.target.rate.value).replace(',', '.'); if (!(r > 0)) return; e.target.rate.blur();
  rows.wage_workers.filter(w => w.active !== false && +w.rate !== r).map(w => w.id).forEach(id => wQueue('wage_workers', 'update', { id, rate: r }));
  rows.wage_days.filter(d => d.day >= WG.start && +d.rate !== r).map(d => d.id).forEach(id => wQueue('wage_days', 'update', { id, rate: r })); toast(`Pay per day is now ${wR(r)}`); };
async function wPurgeClock(id) { if (WCK.setup) return true; try { const { data, error } = await sb.from('clock_events').select('id,path').eq('worker', id).not('path', 'is', null); if (error) return /PGRST205|42P01/.test(error.code || ''); if (!data.length) return true;
  const r = await sb.storage.from('clock').remove(data.map(x => x.path)); if (r.error) return false; const u = await sb.from('clock_events').update({ path: null }).eq('worker', id); return !u.error; } catch (e) { return false; } }
async function wDelPhoto(k, id) { const { error } = await sb.storage.from('private').remove([wPath(k, id)]).then(r => r, e => ({ error: e })); if (error) return false; WP[k].delete(id); return true; }
$('#wwork').addEventListener('click', async e => { const m = $('#wphm'), box = e.target.closest('[data-wid]'); if (!box) return; const id = box.dataset.wid;
  const x = e.target.closest('[data-wx]'); if (x) { if (!confirmOnce(x, 'Tap again: also deletes the photos')) return;
    if (!navigator.onLine) { m.textContent = 'Removing a worker needs signal, so the photos can be deleted too.'; return; }
    if (!await wPurgeClock(id)) { m.textContent = 'The clock-in photos could not be deleted, so the worker was not removed. Try again.'; return; }
    for (const k of ['face', 'card']) if (!await wDelPhoto(k, id)) { m.textContent = 'The photos could not be deleted, so the worker was not removed. Try again.'; return; }
    WP.open = null; wQueue('wage_workers', 'update', { id, active: false }); m.textContent = 'Worker removed and photos deleted. Days already worked are kept.'; return; }
  const b = e.target.closest('[data-wp]'); if (!b) return; const { wp, k } = b.dataset;
  if (wp === 'open') { WP.open = WP.open === id ? null : id; drawWages(); return; }
  if (wp === 'sign') { csOpen(id, (rows.wage_workers.find(w => w.id === id) || {}).name); return; }
  if (wp === 'cs') { csView(id); return; }
  if (wp === 'off') { WP.open = null; wQueue('wage_workers', 'update', { id, last_on: null }); m.textContent = 'Moved to Others.'; return; }
  if ((wp === 'cam' || wp === 'gal') && CS.ok && !(csOf(id) || {})[k === 'face' ? 'photo' : 'card']) { m.textContent = csOf(id) ? 'This worker said no to that photo.' : 'Let the worker sign the POPIA form first.'; return; }
  if (wp === 'cam' || wp === 'gal') { if (!navigator.onLine) { m.textContent = 'Saving photos needs signal.'; return; } WP.pick = { id, k }; const i = $(wp === 'cam' ? '#wcam' : '#wgal'); i.value = ''; i.click(); return; }
  if (wp === 'del') { if (!confirmOnce(b, 'Tap again to delete')) return; m.textContent = await wDelPhoto(k, id) ? 'Photo deleted.' : 'Not deleted. Check your signal and try again.'; drawWages(); return; }
  if (wp === 'see') wSee(id); });
for (const s of ['#wcam', '#wgal']) $(s).onchange = async e => { const file = e.target.files[0], p = WP.pick, m = $('#wphm'); if (!file || !p) return; m.textContent = 'Saving photo…';
  const blob = await shrink(file); if (blob.type !== 'image/jpeg') { m.textContent = 'That picture could not be read. Take a new photo instead.'; return; }
  const { error } = await sb.storage.from('private').upload(wPath(p.k, p.id), blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '0' }).then(r => r, x => ({ error: x }));
  if (error) { m.textContent = 'Photo not saved: ' + error.message; return; } m.textContent = 'Photo saved.'; if (p.k === 'card') WP.card.add(p.id); else WP.face.set(p.id, URL.createObjectURL(blob)); drawWages(); };
/* Viewing a bank card uses the same PIN / fingerprint as the Private tab */
function wClose() { WP.view = null; $('#wvm').classList.remove('pre'); $('#wview').hidden = true; $('#wvimg').hidden = true; $('#wvimg').removeAttribute('src'); $('#wvpin').reset(); }
async function wSee(id) { const w = rows.wage_workers.find(x => x.id === id), c = store.get(vKey(), {}); WP.view = id;
  $('#wvt').textContent = `Bank card: ${w ? w.name : ''}`; $('#wvm').textContent = ''; $('#wvpin').hidden = true; $('#wvimg').hidden = true; $('#wview').hidden = false;
  if (Date.now() < WP.unl) return wImg();
  if (!c.hash) { $('#wvm').textContent = 'First choose a PIN: open the Private tab, set your PIN, then come back here.'; return; }
  $('#wvpin').hidden = false;
  if (c.cred) { try { await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: unb64(c.cred) }], userVerification: 'required', timeout: 60000 } }); if (WP.view === id) { WP.unl = Date.now() + 2 * 60e3; wImg(); } } catch (e) { $('#wvm').textContent = 'Use your PIN instead.'; } } }
async function wImg() { const id = WP.view; $('#wvpin').hidden = true; $('#wvm').textContent = 'Opening…';
  const { data, error } = await sb.storage.from('private').createSignedUrl(wPath('card', id), 60).then(r => r, x => ({ error: x })); if (WP.view !== id) return;
  if (error || !data) { $('#wvm').textContent = 'Could not open the photo. Check your signal.'; return; } $('#wvm').textContent = ''; $('#wvimg').src = data.signedUrl; $('#wvimg').alt = 'Bank card photo'; $('#wvimg').hidden = false; }
$('#wvpin').onsubmit = async e => { e.preventDefault(); const f = e.target, c = store.get(vKey(), {});
  if (await pinHash(f.pin.value, c.salt) === c.hash) { c.bad = 0; store.set(vKey(), c); f.reset(); WP.unl = Date.now() + 2 * 60e3; wImg(); return; }
  c.bad = (c.bad || 0) + 1; f.reset(); if (c.bad >= 5) { store.set(vKey(), {}); await sb.auth.signOut(); store.set('wasIn', false); location.reload(); return; }
  store.set(vKey(), c); $('#wvm').textContent = `Wrong PIN. ${5 - c.bad} tries left.`; };
$('#wvx').onclick = wClose;
document.addEventListener('visibilitychange', () => { if (document.hidden) { WP.unl = 0; if (!$('#wvimg').hidden) wClose(); } });

/* ---------- photo clock-in (clock.sql) ---------- */
// CK: the clock-in page, for whoever Dave or Betsie allows. Works without signal: entries wait on the phone.
const CK = { can: false, list: store.get('ck_list', []), q: store.get('ck_q', []), pick: null, busy: false };
const ckSave = () => store.set('ck_q', CK.q);
const ckT = at => new Date(at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });
const ckDay = at => wIso(new Date(at));
async function checkClock() { if (!user) return; const key = 'ck_can_' + user.email.toLowerCase(); let ok = store.get(key, false);
  if (navigator.onLine) { try { const { data, error } = await sb.rpc('can_clock'); if (!error) { ok = data === true; store.set(key, ok); } else if (/PGRST202|schema cache/.test((error.code || '') + error.message)) ok = false; } catch (e) { } }
  CK.can = ok; $('#ctab').hidden = !ok; if (!ok) { CK.list = []; store.set('ck_list', []); if ($('#clock').classList.contains('on')) show('map'); } else if (location.hash === '#clock' && !$('#clock').classList.contains('on')) show('clock'); flushClock(); }
async function loadClock() { if (!CK.can || !navigator.onLine) return; loadConsents(); const f = new Date(); f.setHours(0, 0, 0, 0);
  const { data, error } = await sb.rpc('clock_list', { p_from: f.toISOString() }).then(r => r, e => ({ error: e })); if (error) return; CK.list = data || []; store.set('ck_list', CK.list); drawClock(); }
const ckEv = w => { const m = new Map((w.ev || []).filter(e => ckDay(e.at) === today()).map(e => [e.id, e])); CK.q.filter(q => q.worker === w.id && ckDay(q.at) === today()).forEach(q => m.set(q.id, { ...q, wait: true })); return [...m.values()].sort((a, b) => new Date(a.at) - new Date(b.at)); };
function drawClock() { const ho = CK.list.filter(w => w.wk === false && !ckEv(w).length).length; $('#ckall').hidden = !ho; $('#ckall').textContent = CK.all ? 'Show only the weekly list' : `Show the other ${ho} names`; $('#ckday').textContent = new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#cklist').innerHTML = CK.list.length ? CK.list.filter(w => $('#ckfind').value.trim() ? nHit($('#ckfind').value, w.name) : CK.all || w.wk !== false || ckEv(w).length).map(w => { const ev = ckEv(w), last = ev[ev.length - 1], isIn = last && last.kind === 'in';
    return `<div class="ckrow ${isIn ? 'isin' : ''}"><div style="flex:1"><b>${esc(w.name)}</b><div class="small">${ev.length ? ev.map(e => `${e.kind === 'in' ? 'In' : 'Out'} ${ckT(e.at)}${e.wait ? ' (waiting for signal)' : ''}`).join(' · ') : '<span class="muted">Not clocked in today</span>'}</div>${CS.ok && !csOf(w.id) ? `<button class="tlink small" data-sign="${esc(w.id)}">Not signed yet: sign now</button>` : ''}</div><button class="btn ${isIn ? 'out' : last ? 'alt' : 'go'}" data-ck="${esc(w.id)}" data-kind="${isIn ? 'out' : 'in'}">${isIn ? 'Clock out' : last ? 'In again' : 'Clock in'}</button></div>`; }).join('') : '<p class="muted">No workers on the list yet. Dave or Betsie adds them under Wages.</p>'; }
const ckPos = () => new Promise(res => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => res(p.coords), () => res(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }) : res(null));
$('#ckall').onclick = () => { CK.all = !CK.all; drawClock(); };
$('#cklist').addEventListener('click', e => { const g = e.target.closest('[data-sign]'); if (g) { csOpen(g.dataset.sign, (CK.list.find(w => w.id === g.dataset.sign) || {}).name); return; }
  const b = e.target.closest('[data-ck]'); if (!b) return; const p = { worker: b.dataset.ck, kind: b.dataset.kind, name: (CK.list.find(w => w.id === b.dataset.ck) || {}).name }, c = csOf(p.worker);
  if (CS.ok && !c) { csOpen(p.worker, p.name, p); return; }
  if (CS.ok && !c.photo) { CK.pos = ckPos(); ckRecord(p, null); return; }
  CK.pick = p; CK.pos = ckPos(); const i = $('#ckcam'); i.value = ''; i.click(); });
$('#ckcam').onchange = e => { const file = e.target.files[0]; if (file && CK.pick) ckRecord(CK.pick, file); };
async function ckRecord(p, file) { const m = $('#ckm'); if (CK.busy) return; CK.busy = true; const at = new Date().toISOString(), id = uuid(); m.className = ''; m.textContent = `Saving ${p.name}…`;
  try { const [blob, pos] = await Promise.all([file ? shrink(file) : null, CK.pos]); if (blob && blob.type !== 'image/jpeg') { m.textContent = 'That photo could not be read. Please take it again.'; return; }
    if (blob) await idb.put('clock:' + id, blob);
    CK.q.push({ id, worker: p.worker, kind: p.kind, at, lat: pos ? pos.latitude : null, lon: pos ? pos.longitude : null, acc: pos ? pos.accuracy : null }); ckSave();
    m.className = 'ok'; m.textContent = `✓ ${p.name} clocked ${p.kind} at ${ckT(at)}${blob ? '' : ', without a photo'}.${pos ? '' : ' The place was not saved: turn on location for this app.'}`; drawClock(); flushClock();
  } catch (x) { m.className = 'warn'; m.textContent = 'Not saved. Please try again.'; } finally { CK.busy = false; } }
let ckFl = false;
async function flushClock() { if (ckFl || !CK.q.length || !navigator.onLine || !user) return; ckFl = true;
  try { while (CK.q.length) { const q = CK.q[0], blob = await idb.get('clock:' + q.id), path = blob ? `${ckDay(q.at)}/${q.id}.jpg` : null;
    if (blob) { const { error } = await sb.storage.from('clock').upload(path, blob, { contentType: 'image/jpeg' }); if (error && !/exists|duplicate/i.test(error.message + (error.error || ''))) throw error; }
    const { error } = await sb.rpc('clock_add', { p_id: q.id, p_worker: q.worker, p_kind: q.kind, p_at: q.at, p_lat: q.lat, p_lon: q.lon, p_acc: q.acc, p_path: path }); if (error) throw error;
    const w = CK.list.find(x => x.id === q.worker); if (w) { (w.ev = w.ev || []).push({ id: q.id, kind: q.kind, at: q.at }); store.set('ck_list', CK.list); }
    CK.q.shift(); ckSave(); await idb.del('clock:' + q.id); }
  } catch (e) { console.warn('clock-in waiting', e); }
  ckFl = false; drawClock(); if ($('#wages').classList.contains('on')) loadClockWeek(); }
addEventListener('online', flushClock); setInterval(flushClock, 30000);
/* ---------- POPIA sign-off (consent.sql). Each signing is kept; the latest one counts. ---------- */
const CS = { ok: store.get('cs_ok', false), setup: false, map: store.get('cs_map', {}), q: store.get('cs_q', []), cur: null, lang: 'en', ink: 0 };
const csOf = id => { const w = CS.q.filter(q => q.worker === id).pop(); return w ? { ...w, wait: true } : CS.map[id] || null; };
const CSV = '2026-12-27';
const CST = {
  en: { t: 'Your information', y: 'Yes', n: 'No', clear: 'Clear signature', save: 'Save', skip: 'Not now: clock without a photo',
    p: [['Who we are', 'Draken Farming (Pty) Ltd, PO Box 614, Midstream, 1692. If you have questions, ask Dave or Betsie Bennett.'],
      ['What we keep', 'Your name, phone number, bank account details, the days and times you work, where you were when you clocked in or out, and what you are paid.'],
      ['Why', 'To pay you correctly and to keep the wage records the law requires (Basic Conditions of Employment Act). Without your name, work times and bank details we cannot record your work or pay into your bank account.'],
      ['Photos', 'You choose below. You may say no. If you say no, you still get your work and your pay. You can change your mind at any time.'],
      ['Who sees it', 'Dave and Betsie. The person who clocks you in sees only your name, your times and the photo they take. The information is kept by an online storage company, and its computers may be outside South Africa. We do not sell your information.'],
      ['How long', 'Wage records are kept for 3 years after the last entry. Your photos are deleted when you leave or when you say no.'],
      ['Your rights', 'You may ask to see your information, ask us to correct or delete it, and object to how we use it. You may complain to the Information Regulator: 0800 017 160, enquiries@inforegulator.org.za.']],
    q1: 'May we take your photo when you clock in and out, and keep one photo of you?', q2: 'May we keep a photo of the front of your bank card? If no, you can give us your account number instead.',
    s: 'I have read this, or it was read to me, and I understand it. I sign here with my finger:', need: 'Please sign in the box first.' },
  zu: { t: 'Ulwazi lwakho', y: 'Yebo', n: 'Cha', clear: 'Sula isiginesha', save: 'Gcina', skip: 'Hhayi manje: ngena ngaphandle kwesithombe',
    p: [['Singobani', 'I-Draken Farming (Pty) Ltd, PO Box 614, Midstream, 1692. Uma unemibuzo, buza uDave noma uBetsie Bennett.'],
      ['Esikugcinayo', 'Igama lakho, inombolo yocingo, imininingwane ye-akhawunti yasebhange, izinsuku nezikhathi osebenza ngazo, indawo obukuyo uma ungena noma uphuma emsebenzini, nemali okhokhelwa yona.'],
      ['Kungani', 'Ukuze sikukhokhele kahle futhi sigcine amarekhodi amaholo afunwa ngumthetho (Basic Conditions of Employment Act). Ngaphandle kwegama lakho, izikhathi zomsebenzi nemininingwane yasebhange, asikwazi ukubhala umsebenzi wakho noma ukukhokhela ebhange lakho.'],
      ['Izithombe', 'Uyazikhethela ngezansi. Ungathi cha. Uma uthi cha, usazothola umsebenzi wakho nemali yakho. Ungashintsha umqondo noma nini.'],
      ['Obani abakubonayo', 'UDave noBetsie. Umuntu okubhalisayo uma ungena ubona igama lakho, izikhathi zakho nesithombe asithathayo kuphela. Ulwazi lugcinwa yinkampani yokugcina ulwazi ku-inthanethi, futhi amakhompyutha ayo angaba ngaphandle kweNingizimu Afrika. Asiluthengisi ulwazi lwakho.'],
      ['Isikhathi eside kangakanani', 'Amarekhodi amaholo agcinwa iminyaka emithathu ngemva kokubhalwa kokugcina. Izithombe zakho ziyasuswa uma uhamba noma uma uthi cha.'],
      ['Amalungelo akho', 'Ungacela ukubona ulwazi lwakho, ucele silulungise noma silususe, futhi ungaphikisa indlela esilusebenzisa ngayo. Ungakhalaza ku-Information Regulator: 0800 017 160, enquiries@inforegulator.org.za.']],
    q1: 'Singakuthatha isithombe uma ungena futhi uphuma emsebenzini, sigcine nesithombe sakho esisodwa?', q2: 'Singasigcina isithombe sangaphambili sekhadi lakho lasebhange? Uma uthi cha, ungasinika inombolo ye-akhawunti yakho.',
    s: 'Ngikufundile lokhu, noma ngifundelwe khona, futhi ngiyakuqonda. Ngisayina lapha ngomunwe wami:', need: 'Sicela usayine ebhokisini kuqala.' } };
async function loadConsents() { if (!navigator.onLine || !(CK.can || V.member)) return; const { data, error } = await sb.rpc('consent_list').then(r => r, e => ({ error: e }));
  if (error) { if (/PGRST202|schema cache/.test((error.code || '') + ' ' + error.message)) { CS.ok = false; CS.setup = true; store.set('cs_ok', false); if (V.member && !WCK.setup) drawClockWeek(); } return; }
  CS.ok = true; CS.setup = false; store.set('cs_ok', true); CS.map = Object.fromEntries((data || []).map(c => [c.worker, c])); store.set('cs_map', CS.map); drawClock(); drawWages(); flushConsent(); if (V.member) csPurge(); }
/* A "no" means the photos go: Dave's or Betsie's phone deletes them */
let csPg = false;
async function csPurge() { if (csPg) return; csPg = true; try { for (const c of Object.values(CS.map)) { if (csOf(c.worker) !== CS.map[c.worker]) continue; const key = 'cs_pg_' + c.id; if (store.get(key, false)) continue; let ok = true;
    if (!c.photo) ok = await wDelPhoto('face', c.worker) && await wPurgeClock(c.worker); if (!c.card) ok = await wDelPhoto('card', c.worker) && ok; if (ok) store.set(key, true); } } finally { csPg = false; } }
function csText() { const L = CST[CS.lang]; $('#cst').textContent = `${CS.cur.name}: ${L.t}`; $('#cstext').innerHTML = L.p.map(([h, b]) => `<p><b>${esc(h)}.</b> ${esc(b)}</p>`).join('');
  $('#csq1').textContent = L.q1; $('#csq2').textContent = L.q2; $$('.csy').forEach(x => x.textContent = L.y); $$('.csn').forEach(x => x.textContent = L.n); $('#csstm').textContent = L.s; $('#csclear').textContent = L.clear; $('#cssave').textContent = L.save; $('#csskip').textContent = L.skip; $('#csm').textContent = '';
  $$('#cslang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === CS.lang)); }
function csClear() { const c = $('#cspad'), r = c.getBoundingClientRect(), k = 2; c.width = Math.max(1, Math.round(r.width * k)); c.height = Math.round(r.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.strokeStyle = '#0f1f4d'; x.lineWidth = 5; x.lineCap = x.lineJoin = 'round'; CS.ink = 0; }
function csOpen(id, name, clock = null) { CS.cur = { id, name: name || '', clock }; $('#csf').reset(); $('#csskip').hidden = !clock; $('#csv').hidden = false; csText(); csClear(); $('#csv .wvbox').scrollTop = 0; }
function csClose() { $('#csv').hidden = true; CS.cur = null; }
$('#csx').onclick = csClose; $('#csclear').onclick = csClear;
$('#cslang').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { CS.lang = b.dataset.l; csText(); } });
$('#csskip').onclick = () => { const p = CS.cur.clock; csClose(); CK.pos = ckPos(); ckRecord(p, null); };
{ const c = $('#cspad'); let last = null; const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.addEventListener('pointerdown', e => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (x) { } last = at(e); });
  c.addEventListener('pointermove', e => { if (!last) return; const p = at(e), x = c.getContext('2d'); x.beginPath(); x.moveTo(...last); x.lineTo(...p); x.stroke(); CS.ink += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; });
  for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { last = null; }); }
$('#csf').onsubmit = e => { e.preventDefault(); const f = e.target, L = CST[CS.lang], u = CS.cur; if (CS.ink < 60) { $('#csm').textContent = L.need; return; }
  const photo = f.photo.value === '1', card = f.card.value === '1', notice = [...L.p.map(([h, b]) => `${h}. ${b}`), `${L.q1} ${photo ? L.y : L.n}`, `${L.q2} ${card ? L.y : L.n}`, L.s].join('\n\n');
  const q = [...CS.q, { id: uuid(), worker: u.id, lang: CS.lang, photo, card, notice, sig: $('#cspad').toDataURL('image/png'), at: new Date().toISOString() }];
  try { localStorage.setItem('cs_q', JSON.stringify(q)); } catch (x) { $('#csm').textContent = 'Not saved: this phone is full.'; return; }
  CS.q = q; csClose(); drawClock(); drawWages(); flushConsent(); const t = `✓ ${u.name} has signed.${u.clock ? ' Now tap Clock ' + u.clock.kind + '.' : ''}`; if (u.clock) { $('#ckm').className = 'ok'; $('#ckm').textContent = t; } toast(t); };
let csFl = false;
async function flushConsent() { if (csFl || !CS.q.length || !navigator.onLine || !user) return; csFl = true;
  try { while (CS.q.length) { const q = CS.q[0]; const { error } = await sb.rpc('consent_add', { p_id: q.id, p_worker: q.worker, p_lang: q.lang, p_version: CSV, p_photo: q.photo, p_card: q.card, p_notice: q.notice, p_sig: q.sig, p_at: q.at }); if (error) throw error;
    CS.map[q.worker] = { id: q.id, worker: q.worker, photo: q.photo, card: q.card, at: q.at }; store.set('cs_map', CS.map); CS.q.shift(); store.set('cs_q', CS.q); } if (V.member) csPurge(); } catch (e) { console.warn('sign-off waiting', e); }
  csFl = false; drawClock(); drawWages(); }
addEventListener('online', flushConsent); setInterval(flushConsent, 30000);
async function csView(id) { const c = csOf(id); if (!c) return; WP.view = c.id; $('#wvt').textContent = 'POPIA sign-off'; $('#wvpin').hidden = true; $('#wvimg').hidden = true; $('#wvm').textContent = 'Opening…'; $('#wview').hidden = false;
  const { data, error } = await sb.from('wage_consents').select('*').eq('id', c.id).maybeSingle().then(r => r, x => ({ error: x })); if (WP.view !== c.id) return; if (error || !data) { $('#wvm').textContent = 'Could not open it. Check your signal.'; return; }
  $('#wvt').textContent = `POPIA sign-off: ${data.name}`; $('#wvm').classList.add('pre'); $('#wvm').textContent = `${data.notice}\n\n${new Date(data.at).toLocaleString('en-ZA', { dateStyle: 'long', timeStyle: 'short' })}. Signed on the phone of ${data.witness}.`;
  if (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.sig)) { $('#wvimg').src = data.sig; $('#wvimg').alt = 'Signature'; $('#wvimg').hidden = false; } }
/* What Dave and Betsie see under Wages */
const WCK = { ev: [], on: new Set(), setup: false };
async function loadClockWeek() { if (!V.member || !navigator.onLine) return; const s = WG.start, a = new Date(s + 'T00:00'), b = new Date(wAdd(s, 7) + 'T00:00');
  const { data, error } = await sb.from('clock_events').select('*').gte('at', a.toISOString()).lt('at', b.toISOString()).order('at').then(r => r, e => ({ error: e })); if (s !== WG.start) return;
  WCK.setup = !!error && /PGRST205|schema cache|does not exist|42P01/.test((error.code || '') + ' ' + error.message); if (error && !WCK.setup) return;
  WCK.ev = data || []; WCK.on = new Set(WCK.ev.filter(e => e.kind === 'in').map(e => e.worker + ckDay(e.at))); drawWages(); drawClockWeek(); }
function drawClockWeek() { const el = $('#ckweek'); $('#ckstaff').hidden = WCK.setup;
  if (WCK.setup || CS.setup || (WG.ok && !WG.col)) { el.innerHTML = '<div class="panel"><b>Photo clock-in and POPIA sign-off are not switched on yet</b><p class="small">1. Tap Copy setup text. 2. Tap Open Supabase, hold your finger in the big empty box and tap Paste. 3. Tap Run. 4. Close this app and open it again.</p><div class="links"><button class="btn" data-copysql>Copy setup text</button><a class="btn alt" style="text-decoration:none" href="https://supabase.com/dashboard/project/avjaktfhboedogehztux/sql/new" target="_blank" rel="noopener">Open Supabase</a></div><p class="small" id="sqlm" role="status"></p></div>'; if (WCK.setup) return; el.innerHTML += '<div></div>'; }
  else el.innerHTML = '';
  const nm = id => (rows.wage_workers.find(w => w.id === id) || { name: 'Unknown' }).name, open = new Set($$('#ckweek details[open]').map(d => d.dataset.d)), days = [...new Set(WCK.ev.map(e => ckDay(e.at)))].sort().reverse();
  const far = e => e.lat == null ? 'no location' : dist(e.lat, e.lon, -28.6332, 29.0027) <= 5000 ? 'on the farm' : 'away from the farm';
  el.innerHTML += days.length ? days.map((d, i) => { const E = WCK.ev.filter(e => ckDay(e.at) === d), W = [...new Set(E.map(e => e.worker))].sort((a, b) => nm(a).localeCompare(nm(b)));
    return `<details class="panel" data-d="${d}" ${open.has(d) || (!open.size && !i) ? 'open' : ''}><summary><b>${wFmt(d, { weekday: 'long', day: 'numeric', month: 'short' })}</b> · ${W.length} worker${W.length === 1 ? '' : 's'}</summary>${W.map(w => `<div class="ckw"><b>${esc(nm(w))}</b>${E.filter(e => e.worker === w).map(e => `<div class="cke"><span>${e.kind === 'in' ? 'In' : 'Out'} <b>${ckT(e.at)}</b> <span class="small ${far(e) === 'on the farm' ? 'muted' : 'warn'}">${far(e)}</span>${new Date(e.received_at) - new Date(e.at) > 15 * 60e3 ? ` <span class="small muted">sent ${ckT(e.received_at)}</span>` : ''}</span><span>${e.path ? `<button class="btn alt sm" data-cp="${esc(e.id)}">Photo</button> ` : ''}<button class="x" data-cx="${esc(e.id)}" aria-label="Delete this clock-in">×</button></span></div>`).join('')}</div>`).join('')}</details>`; }).join('') : '<p class="muted small">No clock-ins this week.</p>'; }
$('#ckweek').addEventListener('click', async e => { if (e.target.closest('[data-copysql]')) { try { const t = await Promise.all(['clock', 'consent'].map(f => fetch(`supabase/${f}.sql`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw 0; return r.text(); }))); await navigator.clipboard.writeText(t.join('\n')); $('#sqlm').textContent = '✓ Copied. Now tap Open Supabase and paste it.'; } catch (x) { $('#sqlm').textContent = 'Could not copy. Check your signal and tap it again.'; } return; }
  const p = e.target.closest('[data-cp]'), x = e.target.closest('[data-cx]'); const ev = WCK.ev.find(q => q.id === (p ? p.dataset.cp : x ? x.dataset.cx : '')); if (!ev) return;
  if (p) { const w = rows.wage_workers.find(q => q.id === ev.worker); WP.view = null; $('#wvt').textContent = `${w ? w.name : ''}, ${ev.kind} ${ckT(ev.at)}`; $('#wvpin').hidden = true; $('#wvimg').hidden = true; $('#wvm').textContent = 'Opening…'; $('#wview').hidden = false; WP.view = ev.id;
    const { data, error } = await sb.storage.from('clock').createSignedUrl(ev.path, 60).then(r => r, q => ({ error: q })); if (WP.view !== ev.id) return; if (error || !data) { $('#wvm').textContent = 'Could not open the photo. Check your signal.'; return; }
    $('#wvm').textContent = ''; $('#wvimg').src = data.signedUrl; $('#wvimg').alt = 'Clock-in photo'; $('#wvimg').hidden = false; return; }
  if (!confirmOnce(x, '?')) return; if (ev.path) await sb.storage.from('clock').remove([ev.path]).catch(() => { }); await sb.from('clock_events').delete().eq('id', ev.id); loadClockWeek(); });
async function loadStaff() { if (!V.member || !navigator.onLine) return; const { data, error } = await sb.from('clock_staff').select('*').order('email').then(r => r, e => ({ error: e })); if (error) return;
  $('#ckstl').innerHTML = data.map(r => `<div class="cke"><span>${esc(r.email)}</span><button class="btn alt sm" data-sx="${esc(r.email)}">Remove</button></div>`).join(''); }
$('#ckstl').addEventListener('click', async e => { const b = e.target.closest('[data-sx]'); if (!b || !confirmOnce(b, 'Tap again')) return; const { error } = await sb.from('clock_staff').delete().eq('email', b.dataset.sx); $('#ckstm').textContent = error ? 'Not removed. Check your signal.' : 'Removed.'; loadStaff(); });
$('#ckstf').onsubmit = async e => { e.preventDefault(); const f = e.target, em = f.email.value.trim().toLowerCase(); const { error } = await sb.from('clock_staff').insert({ email: em }).then(r => r, x => ({ error: x }));
  $('#ckstm').textContent = !error ? `${em} can clock workers in. They must close and reopen the app.` : error.code === '23505' ? 'That person is already allowed.' : 'Not saved. Check your signal.'; if (!error) f.reset(); loadStaff(); };

/* ---------- redraw ---------- */
function redraw(t) { if (t === 'cattle_treat') { drawCattle(); return; } if (t === 'obs') drawOTrend(); if (t === 'wage_workers' || t === 'wage_days') { drawWages(); return; } if (t === 'obs') { drawObs(); drawIssues(); panel(); } else if (t === 'apps') { drawFeed(); panel(); } else if (t === 'rain') drawRain(); else if (t === 'notes') panel(); else if (t === 'docs') drawDocs(); else if (t === 'plans' || t === 'plan_items') { drawPlans(); fillPick(); } if (t === 'apps') drawJobs(); }
function redrawAll() { drawObs(); drawIssues(); drawFeed(); drawRain(); drawDocs(); fillPick(); drawJobs(); panel(); }
drawFeed(); drawRain(); drawDocs();

/* ---------- routing ---------- */
function route() { const h = location.hash.slice(1); const m = h.match(/^t-(P[12]-R\d\d-T\d\d)$/i);
  if (m) { const t = byId.get(m[1].toUpperCase()); if (t) { show('map'); pick(t, true); return; } }
  if ($$('.view').some(v => v.id === h)) show(h); }
addEventListener('hashchange', route);

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => { });
  let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded || outbox.length) return; reloaded = true; location.reload(); }); }

syncLabel(); startAuth();
})();
