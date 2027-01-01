/* Reads a Shortlands leaf sap workbook (sheet per land: "Land: 1" = P1, "Land: 2" = P2). Loaded only when importing. */
(function () {
  const iso = v => { if (v == null || v === '') return null;
    if (v instanceof Date) return new Date(v.getTime() - v.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null; }
    const s = String(v).trim(); let m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : null; };
  const txt = v => v == null ? '' : String(v).trim();
  window.parseShortlands = function (buf) {
    const wb = XLSX.read(buf, { type: 'array', cellDates: true }); const out = {};
    wb.SheetNames.forEach(sn => { const R = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null });
      const land = R.find(r => /^land:?$/i.test(txt(r[0]))); if (!land) return; const n = parseInt(txt(land[1])); if (n !== 1 && n !== 2) return; const orch = 'P' + n;
      const di = R.findIndex(r => txt(r[0]) === 'Date' && /std/i.test(txt(r[1]) + txt(r[2]))); if (di < 0) return;
      const cols = []; R[di].forEach((v, c) => { if (c >= 2) { const d = iso(v); if (d) cols.push([c, d]); } });
      const vals = [], recs = [];
      for (let i = di + 1; i < R.length; i++) { const r = R[i]; if (/^recommendation/i.test(txt(r[0]))) break; const sym = txt(r[1]); if (!sym) continue; const std = txt(r[2]);
        cols.forEach(([c, d]) => { const v = r[c]; if (v == null || txt(v) === '') return; vals.push({ orch, sample_date: d, sym, val: txt(v), std }); }); }
      const ri = R.findIndex(r => /^recommendation/i.test(txt(r[0])));
      if (ri >= 0) { const dr = R.slice(ri, ri + 4).find(r => txt(r[0]) === 'Date'); const rdi = R.indexOf(dr); let sec = 'G', grp = 0;
        for (let i = rdi + 1; i < R.length; i++) { const r = R[i], a = txt(r[0]); if (txt(r[1]) === 'Al' || /^Al\b/.test(a)) break; if (/^foliar/i.test(a)) { sec = 'F'; grp = 0; continue; } if (!a) { if (sec === 'F') grp++; continue; } if (/^fertili[sz]er/i.test(a)) continue;
          cols.forEach(([c]) => { const v = r[c], rd = dr ? iso(dr[c]) : null; const num = typeof v === 'number' ? v : parseFloat(txt(v)); if (rd && isFinite(num) && num > 0) recs.push({ orch, rec_date: rd, sec, product: a, rate: String(num), ...(sec === 'F' ? { grp } : {}) }); }); } }
      /* a workbook can hold old copies of a land sheet (e.g. "1 oud"): keep the copy with the newest sample */
      const last = x => x.dates.slice().sort().pop() || '', cand = { vals, recs, dates: cols.map(c => c[1]) };
      if (!out[orch] || last(cand) > last(out[orch]) || (last(cand) === last(out[orch]) && /\b(oud|old|copy)\b/i.test(out[orch].sheet || ''))) out[orch] = Object.assign(cand, { sheet: sn }); });
    return out; };
})();
