/* SitasiKu — logika inti: parser BibTeX, deduplikasi fuzzy, format sitasi
   (APA / IEEE / Chicago / MLA), skor kelengkapan, analitik pustaka,
   graf ko-penulis, impor/ekspor BibTeX-JSON-CSV.
   Berjalan di browser (window.SitasiCore) dan Node (module.exports). */
(function (global) {
  'use strict';

  const TYPES = ['article', 'inproceedings', 'book', 'incollection', 'phdthesis',
    'mastersthesis', 'techreport', 'misc', 'online'];

  const TYPE_LABEL = {
    article: 'Artikel Jurnal', inproceedings: 'Prosiding Konferensi', book: 'Buku',
    incollection: 'Bab Buku', phdthesis: 'Disertasi', mastersthesis: 'Tesis',
    techreport: 'Laporan Teknis', misc: 'Lainnya', online: 'Sumber Online',
  };

  /* Field yang diharapkan per tipe untuk skor kelengkapan. */
  const EXPECTED = {
    article: ['title', 'authors', 'year', 'venue', 'volume', 'pages', 'doi'],
    inproceedings: ['title', 'authors', 'year', 'venue', 'pages', 'doi'],
    book: ['title', 'authors', 'year', 'publisher'],
    incollection: ['title', 'authors', 'year', 'venue', 'publisher', 'pages'],
    phdthesis: ['title', 'authors', 'year', 'publisher'],
    mastersthesis: ['title', 'authors', 'year', 'publisher'],
    techreport: ['title', 'authors', 'year', 'publisher'],
    misc: ['title', 'authors', 'year'],
    online: ['title', 'authors', 'year', 'url'],
  };

  let seq = 0;
  function uid() { return 'ref-' + Date.now().toString(36) + '-' + (++seq).toString(36); }

  function clean(s) {
    return String(s == null ? '' : s).replace(/[{}]/g, '').replace(/\\&/g, '&')
      .replace(/\\_/g, '_').replace(/\s+/g, ' ').trim();
  }

  /* "Ramadhan, Fadhlan" -> "Fadhlan Ramadhan"; nama tanpa koma dibiarkan. */
  function normalizeAuthor(name) {
    const n = clean(name);
    if (!n) return '';
    const i = n.indexOf(',');
    if (i > 0) {
      const last = n.slice(0, i).trim();
      const first = n.slice(i + 1).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
      return (first + ' ' + last).trim();
    }
    return n;
  }

  function splitAuthors(raw) {
    if (Array.isArray(raw)) return raw.map(normalizeAuthor).filter(Boolean);
    return String(raw || '').split(/\s+and\s+/i).map(normalizeAuthor).filter(Boolean);
  }

  function lastName(author) {
    const parts = clean(author).split(' ').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : '';
  }
  function firstNames(author) {
    const parts = clean(author).split(' ').filter(Boolean);
    return parts.slice(0, -1).join(' ');
  }
  function initials(author, dots) {
    return firstNames(author).split(/[\s-]+/).filter(Boolean)
      .map((w) => w[0].toUpperCase() + (dots === false ? '' : '.')).join(' ');
  }

  function normalizeEntry(raw) {
    const e = raw || {};
    const type = TYPES.includes(String(e.type || '').toLowerCase())
      ? String(e.type).toLowerCase() : 'misc';
    const year = parseInt(e.year, 10);
    return {
      id: e.id || uid(),
      key: clean(e.key || ''),
      type,
      title: clean(e.title || ''),
      authors: splitAuthors(e.authors != null ? e.authors : e.author),
      year: Number.isFinite(year) ? year : null,
      venue: clean(e.venue || e.journal || e.booktitle || ''),
      publisher: clean(e.publisher || e.school || e.institution || ''),
      volume: clean(e.volume || ''),
      number: clean(e.number || ''),
      pages: clean(e.pages || '').replace(/--/g, '–'),
      doi: clean(e.doi || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''),
      url: clean(e.url || ''),
      tags: Array.isArray(e.tags) ? e.tags.map(clean).filter(Boolean)
        : String(e.tags || e.keywords || '').split(/[,;]/).map(clean).filter(Boolean),
      note: clean(e.note || ''),
    };
  }

  /* ---------- Parser BibTeX ---------- */
  /* Memindai entri @type{key, field = {nilai bersarang} / "nilai" / angka, ...}
     dengan pelacakan kedalaman kurung kurawal, jadi judul seperti
     {Deep {L}earning untuk {NLP}} tidak memotong entri di tengah. */
  function parseBibTeX(text) {
    const src = String(text || '');
    const entries = [];
    const errors = [];
    let i = 0;
    while (i < src.length) {
      const at = src.indexOf('@', i);
      if (at < 0) break;
      const head = /^@\s*([A-Za-z]+)\s*([{(])/.exec(src.slice(at));
      if (!head) { i = at + 1; continue; }
      const type = head[1].toLowerCase();
      const open = head[2];
      const close = open === '{' ? '}' : ')';
      let j = at + head[0].length;
      let depth = 1;
      const start = j;
      while (j < src.length && depth > 0) {
        if (src[j] === open) depth++;
        else if (src[j] === close) depth--;
        j++;
      }
      if (depth > 0) { errors.push('Entri @' + type + ' tidak tertutup.'); break; }
      const body = src.slice(start, j - 1);
      i = j;
      if (['comment', 'preamble', 'string'].includes(type)) continue;
      const comma = body.indexOf(',');
      if (comma < 0) { errors.push('Entri @' + type + ' tanpa key/field.'); continue; }
      const key = body.slice(0, comma).trim();
      const fields = {};
      let k = comma + 1;
      while (k < body.length) {
        while (k < body.length && /[\s,]/.test(body[k])) k++;
        const fm = /^([A-Za-z][A-Za-z0-9_-]*)\s*=\s*/.exec(body.slice(k));
        if (!fm) break;
        const fname = fm[1].toLowerCase();
        k += fm[0].length;
        let value = '';
        if (body[k] === '{') {
          let d = 0; const vs = k;
          while (k < body.length) {
            if (body[k] === '{') d++;
            else if (body[k] === '}') { d--; if (d === 0) { k++; break; } }
            k++;
          }
          value = body.slice(vs + 1, k - 1);
        } else if (body[k] === '"') {
          k++; const vs = k;
          while (k < body.length && body[k] !== '"') k++;
          value = body.slice(vs, k); k++;
        } else {
          const vs = k;
          while (k < body.length && body[k] !== ',') k++;
          value = body.slice(vs, k).trim();
        }
        fields[fname] = value;
        /* Abaikan konkatenasi " # " sederhana: ambil bagian pertama saja. */
        const hash = /^\s*#\s*("[^"]*"|\{[^}]*\}|[A-Za-z0-9_]+)/.exec(body.slice(k));
        if (hash) k += hash[0].length;
      }
      entries.push(normalizeEntry(Object.assign({ type, key }, fields)));
    }
    return { entries, errors };
  }

  function bibField(name, value) {
    return value ? '  ' + name + ' = {' + String(value).replace(/&/g, '\\&') + '}' : null;
  }
  function toBibTeX(entry) {
    const e = normalizeEntry(entry);
    const lines = [
      bibField('title', e.title),
      bibField('author', e.authors.map((a) => {
        const ln = lastName(a), fn = firstNames(a);
        return fn ? ln + ', ' + fn : ln;
      }).join(' and ')),
      bibField('year', e.year),
      e.type === 'article' ? bibField('journal', e.venue) : bibField('booktitle', e.venue),
      bibField('publisher', e.publisher),
      bibField('volume', e.volume),
      bibField('number', e.number),
      bibField('pages', e.pages.replace(/–/g, '--')),
      bibField('doi', e.doi),
      bibField('url', e.url),
      bibField('keywords', e.tags.join(', ')),
    ].filter(Boolean);
    return '@' + e.type + '{' + (e.key || generateKey(e, [])) + ',\n' +
      lines.join(',\n') + '\n}';
  }
  function exportBibTeX(list) { return list.map(toBibTeX).join('\n\n') + '\n'; }

  /* Key gaya penulisTahunKataPertama, unik terhadap daftar yang ada. */
  function generateKey(entry, existing) {
    const e = normalizeEntry(entry);
    const author = e.authors.length ? lastName(e.authors[0]).toLowerCase().replace(/[^a-z]/g, '') : 'anon';
    const word = (normalizeTitle(e.title).split(' ')
      .find((w) => w.length > 3 && !['yang', 'untuk', 'dengan', 'pada', 'dari', 'the', 'and', 'for'].includes(w)) || 'ref');
    let base = author + (e.year || '') + word;
    const taken = new Set((existing || []).map((x) => x.key));
    if (!taken.has(base)) return base;
    let suffix = 'a';
    while (taken.has(base + suffix)) suffix = String.fromCharCode(suffix.charCodeAt(0) + 1);
    return base + suffix;
  }

  /* ---------- Kemiripan & deduplikasi ---------- */
  function normalizeTitle(t) {
    return clean(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i2 = 1; i2 <= m; i2++) {
      const cur = [i2];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
          prev[j - 1] + (a[i2 - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  function titleSimilarity(a, b) {
    const na = normalizeTitle(a), nb = normalizeTitle(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    const ta = new Set(na.split(' ')), tb = new Set(nb.split(' '));
    let inter = 0; ta.forEach((w) => { if (tb.has(w)) inter++; });
    const jaccard = inter / (ta.size + tb.size - inter);
    const lev = 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
    return Math.round((0.55 * jaccard + 0.45 * lev) * 1000) / 1000;
  }

  function findDuplicates(list, threshold) {
    const th = threshold == null ? 0.82 : threshold;
    const pairs = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        let reason = null, score = 0;
        if (a.doi && b.doi && a.doi.toLowerCase() === b.doi.toLowerCase()) {
          reason = 'DOI sama'; score = 1;
        } else {
          score = titleSimilarity(a.title, b.title);
          if (score >= th) reason = 'Judul sangat mirip';
        }
        if (reason) pairs.push({ aId: a.id, bId: b.id, score, reason });
      }
    }
    return pairs.sort((x, y) => y.score - x.score);
  }

  /* Gabung dua entri: field kosong diisi dari pasangannya, tag digabung. */
  function mergeEntries(primary, secondary) {
    const a = normalizeEntry(primary), b = normalizeEntry(secondary);
    const out = Object.assign({}, a);
    ['key', 'title', 'year', 'venue', 'publisher', 'volume', 'number', 'pages', 'doi', 'url', 'note']
      .forEach((f) => { if (!out[f] && b[f]) out[f] = b[f]; });
    if (!out.authors.length) out.authors = b.authors;
    out.tags = Array.from(new Set([].concat(a.tags, b.tags)));
    out.id = a.id;
    return out;
  }

  /* ---------- Kelengkapan & validasi ---------- */
  function completeness(entry) {
    const e = normalizeEntry(entry);
    const expected = EXPECTED[e.type] || EXPECTED.misc;
    const missing = expected.filter((f) =>
      f === 'authors' ? !e.authors.length : !e[f]);
    const score = Math.round((1 - missing.length / expected.length) * 100);
    return { score, missing };
  }
  function validateEntry(entry) {
    const e = normalizeEntry(entry);
    const problems = [];
    if (!e.title) problems.push('Judul wajib diisi.');
    if (!e.authors.length) problems.push('Minimal satu penulis.');
    if (e.year != null && (e.year < 1000 || e.year > new Date().getFullYear() + 1)) {
      problems.push('Tahun tidak wajar: ' + e.year + '.');
    }
    if (e.doi && !/^10\.\d{4,9}\/\S+$/.test(e.doi)) problems.push('Format DOI tidak valid.');
    if (e.url && !/^https?:\/\//i.test(e.url)) problems.push('URL harus diawali http:// atau https://');
    return problems;
  }

  /* ---------- Format sitasi ---------- */
  function apaAuthors(authors) {
    const fmt = authors.map((a) => lastName(a) + (initials(a) ? ', ' + initials(a) : ''));
    if (fmt.length <= 1) return fmt.join('');
    if (fmt.length === 2) return fmt[0] + ', & ' + fmt[1];
    if (fmt.length > 20) return fmt.slice(0, 19).join(', ') + ', … ' + fmt[fmt.length - 1];
    return fmt.slice(0, -1).join(', ') + ', & ' + fmt[fmt.length - 1];
  }
  function ieeeAuthors(authors) {
    const fmt = authors.map((a) => (initials(a) ? initials(a) + ' ' : '') + lastName(a));
    if (fmt.length > 6) return fmt[0] + ' et al.';
    if (fmt.length <= 2) return fmt.join(' and ');
    return fmt.slice(0, -1).join(', ') + ', and ' + fmt[fmt.length - 1];
  }
  function sentenceCase(t) {
    const s = clean(t);
    return s ? s[0].toUpperCase() + s.slice(1) : s;
  }

  function formatCitation(entry, style, index) {
    const e = normalizeEntry(entry);
    const year = e.year || 'n.d.';
    const doiPart = e.doi ? 'https://doi.org/' + e.doi : (e.url || '');
    if (style === 'ieee') {
      const bits = [(index != null ? '[' + index + '] ' : '') + ieeeAuthors(e.authors) + ','];
      bits.push('“' + sentenceCase(e.title) + ',”');
      if (e.venue) bits.push(e.venue + ',');
      if (e.volume) bits.push('vol. ' + e.volume + ',');
      if (e.number) bits.push('no. ' + e.number + ',');
      if (e.pages) bits.push('pp. ' + e.pages + ',');
      if (e.publisher && !e.venue) bits.push(e.publisher + ',');
      bits.push(year + '.');
      if (doiPart) bits.push('doi: ' + (e.doi || doiPart) + '.');
      return bits.join(' ').replace(/\s+/g, ' ');
    }
    if (style === 'chicago') {
      const first = e.authors[0]
        ? lastName(e.authors[0]) + (firstNames(e.authors[0]) ? ', ' + firstNames(e.authors[0]) : '') : '';
      const rest = e.authors.slice(1).join(', ');
      const auth = first + (rest ? ', ' + rest : '');
      const bits = [auth + '.', String(year) + '.', '“' + sentenceCase(e.title) + '.”'];
      if (e.venue) bits.push(e.venue + (e.volume ? ' ' + e.volume : '') +
        (e.number ? ' (' + e.number + ')' : '') + (e.pages ? ': ' + e.pages : '') + '.');
      else if (e.publisher) bits.push(e.publisher + '.');
      if (doiPart) bits.push(doiPart + '.');
      return bits.join(' ').replace(/\s+/g, ' ');
    }
    if (style === 'mla') {
      let auth = '';
      if (e.authors.length === 1) {
        auth = lastName(e.authors[0]) + (firstNames(e.authors[0]) ? ', ' + firstNames(e.authors[0]) : '');
      } else if (e.authors.length === 2) {
        auth = lastName(e.authors[0]) + ', ' + firstNames(e.authors[0]) + ', and ' + e.authors[1];
      } else if (e.authors.length > 2) {
        auth = lastName(e.authors[0]) + ', ' + firstNames(e.authors[0]) + ', et al.';
      }
      const bits = [auth.replace(/\.$/, '') + '.', '“' + sentenceCase(e.title) + '.”'];
      if (e.venue) bits.push(e.venue + ',');
      if (e.volume) bits.push('vol. ' + e.volume + ',');
      if (e.number) bits.push('no. ' + e.number + ',');
      bits.push(year + (e.pages ? ', pp. ' + e.pages : '') + '.');
      if (doiPart) bits.push(doiPart + '.');
      return bits.join(' ').replace(/\s+/g, ' ');
    }
    /* APA 7 (default) */
    const bits = [apaAuthors(e.authors) + ' (' + year + ').', sentenceCase(e.title) + '.'];
    if (e.venue) {
      let v = e.venue;
      if (e.volume) v += ', ' + e.volume + (e.number ? '(' + e.number + ')' : '');
      if (e.pages) v += ', ' + e.pages;
      bits.push(v + '.');
    } else if (e.publisher) bits.push(e.publisher + '.');
    if (doiPart) bits.push(doiPart);
    return bits.join(' ').replace(/\s+/g, ' ');
  }

  function inTextCitation(entry, style, index) {
    const e = normalizeEntry(entry);
    const year = e.year || 'n.d.';
    if (style === 'ieee') return '[' + (index == null ? 1 : index) + ']';
    if (!e.authors.length) return '(' + year + ')';
    if (e.authors.length === 1) return '(' + lastName(e.authors[0]) + ', ' + year + ')';
    if (e.authors.length === 2) {
      return '(' + lastName(e.authors[0]) + ' & ' + lastName(e.authors[1]) + ', ' + year + ')';
    }
    return '(' + lastName(e.authors[0]) + ' et al., ' + year + ')';
  }

  function bibliography(list, style) {
    const sorted = style === 'ieee' ? list.slice()
      : list.slice().sort((a, b) =>
        (lastName(a.authors[0] || '')).localeCompare(lastName(b.authors[0] || '')));
    return sorted.map((e, i) => formatCitation(e, style, i + 1)).join('\n\n');
  }

  /* ---------- Cari / filter / urut ---------- */
  function searchEntries(list, opts) {
    const o = opts || {};
    const tokens = normalizeTitle(o.query || '').split(' ').filter(Boolean);
    let out = list.filter((e) => {
      if (o.type && o.type !== 'all' && e.type !== o.type) return false;
      if (o.tag && !e.tags.some((t) => t.toLowerCase() === String(o.tag).toLowerCase())) return false;
      if (o.yearFrom != null && (e.year == null || e.year < o.yearFrom)) return false;
      if (o.yearTo != null && (e.year == null || e.year > o.yearTo)) return false;
      if (o.minScore != null && completeness(e).score < o.minScore) return false;
      if (tokens.length) {
        const hay = normalizeTitle([e.title, e.authors.join(' '), e.venue,
          e.publisher, e.tags.join(' '), e.key, e.doi].join(' '));
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    const by = o.sort || 'year-desc';
    out = out.slice().sort((a, b) => {
      if (by === 'year-asc') return (a.year || 0) - (b.year || 0);
      if (by === 'title') return a.title.localeCompare(b.title);
      if (by === 'author') return lastName(a.authors[0] || '').localeCompare(lastName(b.authors[0] || ''));
      if (by === 'score') return completeness(b).score - completeness(a).score;
      return (b.year || 0) - (a.year || 0);
    });
    return out;
  }

  /* ---------- Analitik ---------- */
  function countBy(list, fn) {
    const map = new Map();
    list.forEach((e) => {
      const keys = fn(e);
      (Array.isArray(keys) ? keys : [keys]).forEach((k) => {
        if (k != null && k !== '') map.set(k, (map.get(k) || 0) + 1);
      });
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name)));
  }
  function stats(list, currentYear) {
    const now = currentYear || new Date().getFullYear();
    const years = list.map((e) => e.year).filter(Boolean);
    const scores = list.map((e) => completeness(e).score);
    return {
      total: list.length,
      byType: countBy(list, (e) => e.type),
      byYear: countBy(list, (e) => e.year)
        .sort((a, b) => a.name - b.name),
      topAuthors: countBy(list, (e) => e.authors).slice(0, 8),
      topVenues: countBy(list, (e) => e.venue || e.publisher).slice(0, 8),
      topTags: countBy(list, (e) => e.tags).slice(0, 12),
      avgScore: scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : 0,
      complete: scores.filter((s) => s === 100).length,
      doiCoverage: list.length
        ? Math.round(list.filter((e) => e.doi).length / list.length * 100) : 0,
      recentShare: list.length
        ? Math.round(years.filter((y) => y > now - 5).length / list.length * 100) : 0,
      oldest: years.length ? Math.min.apply(null, years) : null,
      newest: years.length ? Math.max.apply(null, years) : null,
      medianYear: years.length
        ? years.slice().sort((a, b) => a - b)[Math.floor(years.length / 2)] : null,
      duplicatePairs: findDuplicates(list).length,
    };
  }

  /* Graf ko-penulis: simpul = penulis, sisi = jumlah karya bersama. */
  function coauthorGraph(list) {
    const nodes = new Map(), edges = new Map();
    list.forEach((e) => {
      e.authors.forEach((a) => nodes.set(a, (nodes.get(a) || 0) + 1));
      for (let i = 0; i < e.authors.length; i++) {
        for (let j = i + 1; j < e.authors.length; j++) {
          const key = [e.authors[i], e.authors[j]].sort().join('||');
          edges.set(key, (edges.get(key) || 0) + 1);
        }
      }
    });
    return {
      nodes: Array.from(nodes.entries()).map(([name, works]) => ({ name, works }))
        .sort((a, b) => b.works - a.works),
      edges: Array.from(edges.entries()).map(([key, weight]) => {
        const parts = key.split('||');
        return { a: parts[0], b: parts[1], weight };
      }).sort((x, y) => y.weight - x.weight),
    };
  }

  /* ---------- CSV & JSON ---------- */
  const CSV_COLS = ['key', 'type', 'title', 'authors', 'year', 'venue', 'publisher',
    'volume', 'number', 'pages', 'doi', 'url', 'tags'];
  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(list) {
    const rows = [CSV_COLS.join(',')];
    list.forEach((e) => rows.push(CSV_COLS.map((c) =>
      csvCell(c === 'authors' ? e.authors.join('; ')
        : c === 'tags' ? e.tags.join('; ') : e[c])).join(',')));
    return rows.join('\n') + '\n';
  }
  function parseCSV(text) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    const src = String(text || '');
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && src[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some((c) => c.trim())) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
    if (!rows.length) return { entries: [], errors: ['CSV kosong.'] };
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const entries = rows.slice(1).map((r) => {
      const obj = {};
      header.forEach((h, idx) => { obj[h] = r[idx] || ''; });
      obj.authors = String(obj.authors || '').split(';').map((s) => s.trim()).filter(Boolean);
      obj.tags = String(obj.tags || '').split(';').map((s) => s.trim()).filter(Boolean);
      return normalizeEntry(obj);
    });
    return { entries, errors: [] };
  }
  function exportJSON(list) { return JSON.stringify(list, null, 2); }
  function parseJSON(text) {
    try {
      const data = JSON.parse(text);
      const arr = Array.isArray(data) ? data : data.entries;
      if (!Array.isArray(arr)) return { entries: [], errors: ['JSON harus berupa array entri.'] };
      return { entries: arr.map(normalizeEntry), errors: [] };
    } catch (err) {
      return { entries: [], errors: ['JSON tidak valid: ' + err.message] };
    }
  }
  /* Deteksi format impor dari isi berkas. */
  function parseAny(text) {
    const t = String(text || '').trim();
    if (!t) return { entries: [], errors: ['Tidak ada isi untuk diimpor.'], format: null };
    if (t[0] === '[' || t[0] === '{') return Object.assign(parseJSON(t), { format: 'json' });
    if (t.includes('@') && /\@\w+\s*[{(]/.test(t)) return Object.assign(parseBibTeX(t), { format: 'bibtex' });
    return Object.assign(parseCSV(t), { format: 'csv' });
  }

  function sampleData() {
    return [
      { key: 'vaswani2017attention', type: 'inproceedings', title: 'Attention Is All You Need',
        authors: ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar', 'Jakob Uszkoreit'],
        year: 2017, venue: 'Advances in Neural Information Processing Systems',
        pages: '5998–6008', tags: ['transformer', 'deep learning'] },
      { key: 'lecun2015deep', type: 'article', title: 'Deep Learning',
        authors: ['Yann LeCun', 'Yoshua Bengio', 'Geoffrey Hinton'], year: 2015,
        venue: 'Nature', volume: '521', number: '7553', pages: '436–444',
        doi: '10.1038/nature14539', tags: ['deep learning', 'tinjauan'] },
      { key: 'goodfellow2016deep', type: 'book', title: 'Deep Learning: Adaptive Computation and Machine Learning',
        authors: ['Ian Goodfellow', 'Yoshua Bengio', 'Aaron Courville'], year: 2016,
        publisher: 'MIT Press', tags: ['deep learning', 'buku teks'] },
      { key: 'devlin2019bert', type: 'inproceedings',
        title: 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding',
        authors: ['Jacob Devlin', 'Ming-Wei Chang', 'Kenton Lee', 'Kristina Toutanova'],
        year: 2019, venue: 'Proceedings of NAACL-HLT', pages: '4171–4186',
        doi: '10.18653/v1/N19-1423', tags: ['nlp', 'transformer'] },
      { key: 'he2016deep', type: 'inproceedings', title: 'Deep Residual Learning for Image Recognition',
        authors: ['Kaiming He', 'Xiangyu Zhang', 'Shaoqing Ren', 'Jian Sun'], year: 2016,
        venue: 'Proceedings of CVPR', pages: '770–778', doi: '10.1109/CVPR.2016.90',
        tags: ['computer vision', 'cnn'] },
      { key: 'krizhevsky2012imagenet', type: 'inproceedings',
        title: 'ImageNet Classification with Deep Convolutional Neural Networks',
        authors: ['Alex Krizhevsky', 'Ilya Sutskever', 'Geoffrey Hinton'], year: 2012,
        venue: 'Advances in Neural Information Processing Systems', pages: '1097–1105',
        tags: ['computer vision', 'cnn'] },
      { key: 'mikolov2013efficient', type: 'inproceedings',
        title: 'Efficient Estimation of Word Representations in Vector Space',
        authors: ['Tomas Mikolov', 'Kai Chen', 'Greg Corrado', 'Jeffrey Dean'], year: 2013,
        venue: 'arXiv', doi: '10.48550/arXiv.1301.3781', tags: ['nlp', 'word embedding'] },
      { key: 'shannon1948mathematical', type: 'article',
        title: 'A Mathematical Theory of Communication', authors: ['Claude Shannon'],
        year: 1948, venue: 'Bell System Technical Journal', volume: '27', number: '3',
        pages: '379–423', doi: '10.1002/j.1538-7305.1948.tb01338.x', tags: ['teori informasi'] },
      { key: 'sutton2018reinforcement', type: 'book', title: 'Reinforcement Learning: An Introduction',
        authors: ['Richard Sutton', 'Andrew Barto'], year: 2018, publisher: 'MIT Press',
        tags: ['reinforcement learning', 'buku teks'] },
      { key: 'lecun1998gradient', type: 'article',
        title: 'Gradient-Based Learning Applied to Document Recognition',
        authors: ['Yann LeCun', 'Leon Bottou', 'Yoshua Bengio', 'Patrick Haffner'], year: 1998,
        venue: 'Proceedings of the IEEE', volume: '86', number: '11', pages: '2278–2324',
        doi: '10.1109/5.726791', tags: ['cnn', 'computer vision'] },
    ].map(normalizeEntry);
  }

  const api = {
    TYPES, TYPE_LABEL, EXPECTED, uid, clean, normalizeAuthor, splitAuthors,
    lastName, firstNames, initials, normalizeEntry, parseBibTeX, toBibTeX,
    exportBibTeX, generateKey, normalizeTitle, levenshtein, titleSimilarity,
    findDuplicates, mergeEntries, completeness, validateEntry, formatCitation,
    inTextCitation, bibliography, searchEntries, stats, coauthorGraph,
    toCSV, parseCSV, exportJSON, parseJSON, parseAny, sampleData,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SitasiCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
