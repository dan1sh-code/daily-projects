'use strict';
/* QueryLab — utilitas CSV (parse/serialize) & inferensi tipe untuk impor tabel. */
(function (root) {
  /* Parser CSV RFC-4180-ish: kutip ganda, koma & newline di dalam kutip, CRLF. */
  function parseCsv(text) {
    const rows = [];
    let row = []; let field = ''; let inQuotes = false;
    const s = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQuotes) {
        if (c === '"') {
          if (s[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') {
        if (field === '') inQuotes = true;
        else field += c;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += c;
    }
    if (inQuotes) throw new Error('CSV tidak valid: tanda kutip tidak ditutup');
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
  }

  function csvEscape(v) {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(columns, rows) {
    const lines = [columns.map(csvEscape).join(',')];
    for (const r of rows) lines.push(columns.map((c) => csvEscape(r[c])).join(','));
    return lines.join('\n') + '\n';
  }

  /* Ubah teks CSV (baris pertama = header) menjadi tabel QueryLab.
     Tipe kolom ditebak dari isi: semua bilangan bulat -> INT, semua angka -> REAL,
     selain itu TEXT. Sel kosong -> NULL. Nama kolom dibersihkan jadi identifier. */
  function tableFromCsv(text) {
    const parsed = parseCsv(text);
    if (parsed.length < 1) throw new Error('CSV kosong');
    const used = new Set();
    const headers = parsed[0].map((h, i) => {
      let name = String(h).trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
      if (!name || /^[0-9]/.test(name)) name = 'kolom_' + (i + 1);
      let candidate = name; let k = 2;
      while (used.has(candidate.toLowerCase())) candidate = name + '_' + (k++);
      used.add(candidate.toLowerCase());
      return candidate;
    });
    const body = parsed.slice(1);
    const columns = headers.map((name, i) => {
      let allInt = body.length > 0; let allNum = body.length > 0; let seen = false;
      for (const r of body) {
        const v = (r[i] == null ? '' : String(r[i])).trim();
        if (v === '') continue;
        seen = true;
        if (!/^-?\d+$/.test(v)) allInt = false;
        if (!Number.isFinite(Number(v))) allNum = false;
      }
      const type = !seen ? 'TEXT' : allInt ? 'INT' : allNum ? 'REAL' : 'TEXT';
      return { name, type };
    });
    const rows = body.map((r) => {
      const row = {};
      columns.forEach((col, i) => {
        const raw = r[i] == null ? '' : String(r[i]).trim();
        row[col.name] = raw === '' ? null
          : col.type === 'TEXT' ? String(r[i])
          : Number(raw);
      });
      return row;
    });
    return { columns, rows };
  }

  function formatValue(v) {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') {
      if (Number.isInteger(v)) return String(v);
      return String(Math.round(v * 10000) / 10000);
    }
    return String(v);
  }

  const api = { parseCsv, toCsv, tableFromCsv, formatValue };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.QueryLabUtil = api;
})(typeof window !== 'undefined' ? window : globalThis);
