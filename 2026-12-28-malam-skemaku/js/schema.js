/*
 * SkemaKu — inti analisis skema relasi & normalisasi basis data.
 * Murni (tanpa DOM) supaya bisa diuji dengan node --test dan dipakai browser.
 *
 * Konsep yang diimplementasikan dari nol:
 *  - closure atribut X+ terhadap himpunan dependensi fungsional (FD)
 *  - superkey / candidate key (enumerasi subset terurut ukuran, dipangkas
 *    atribut wajib-ada dan superset kunci yang sudah ditemukan)
 *  - atribut prima vs non-prima
 *  - minimal cover (pecah RHS, buang atribut LHS berlebih, buang FD redundan)
 *  - analisis bentuk normal 2NF (dependensi parsial via closure semua subset
 *    sejati candidate key), 3NF, BCNF beserta saksi pelanggarannya
 *  - sintesis 3NF dari minimal cover (+ relasi kunci bila perlu)
 *  - dekomposisi BCNF rekursif memakai FD terproyeksi hasil enumerasi subset
 *  - uji lossless-join dengan algoritma chase (tableau)
 *  - uji dependency preservation (algoritma closure terproyeksi per FD)
 */
(function (global) {
  'use strict';

  var MAX_ATTRS = 16; // enumerasi subset 2^16 masih ringan

  // ---------- util himpunan (array string, urutan mengikuti daftar atribut) ----------
  function uniq(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (x) {
      var v = String(x).trim();
      if (v && !seen[v]) { seen[v] = true; out.push(v); }
    });
    return out;
  }
  function sortByOrder(list, order) {
    var idx = {};
    (order || []).forEach(function (a, i) { idx[a] = i; });
    return uniq(list).slice().sort(function (a, b) {
      var ia = idx[a] === undefined ? 999 : idx[a];
      var ib = idx[b] === undefined ? 999 : idx[b];
      return ia - ib || (a < b ? -1 : a > b ? 1 : 0);
    });
  }
  function isSubset(a, b) {
    var set = {};
    b.forEach(function (x) { set[x] = true; });
    return a.every(function (x) { return set[x]; });
  }
  function setEq(a, b) { return a.length === b.length && isSubset(a, b); }
  function diff(a, b) {
    var set = {};
    b.forEach(function (x) { set[x] = true; });
    return a.filter(function (x) { return !set[x]; });
  }
  function intersect(a, b) {
    var set = {};
    b.forEach(function (x) { set[x] = true; });
    return a.filter(function (x) { return set[x]; });
  }
  function keyOf(list) { return list.slice().sort().join('\u0001'); }

  function subsetsBySize(items) {
    // Semua subset, terurut dari ukuran terkecil (untuk kunci minimal).
    var out = [];
    var n = items.length;
    for (var mask = 0; mask < (1 << n); mask++) {
      var s = [];
      for (var i = 0; i < n; i++) if (mask & (1 << i)) s.push(items[i]);
      out.push(s);
    }
    out.sort(function (a, b) { return a.length - b.length; });
    return out;
  }

  // ---------- parsing & validasi ----------
  function parseAttrs(text) {
    return uniq(String(text || '').split(/[\s,;]+/));
  }

  // Satu FD per baris: "nim, kode_mk -> nilai" (panah ->, =>, atau →).
  function parseFDs(text, attrs) {
    var fds = [], errors = [];
    String(text || '').split(/\r?\n/).forEach(function (raw, i) {
      var line = raw.trim();
      if (!line || line[0] === '#') return;
      var parts = line.split(/->|=>|→/);
      if (parts.length !== 2) {
        errors.push('Baris ' + (i + 1) + ': format harus "kiri -> kanan" — "' + line + '"');
        return;
      }
      var lhs = parseAttrs(parts[0]), rhs = parseAttrs(parts[1]);
      if (!lhs.length || !rhs.length) {
        errors.push('Baris ' + (i + 1) + ': sisi kiri/kanan tidak boleh kosong — "' + line + '"');
        return;
      }
      if (attrs && attrs.length) {
        var unknown = diff(lhs.concat(rhs), attrs);
        if (unknown.length) {
          errors.push('Baris ' + (i + 1) + ': atribut tidak dikenal: ' + unknown.join(', '));
          return;
        }
      }
      fds.push({ lhs: sortByOrder(lhs, attrs), rhs: sortByOrder(rhs, attrs) });
    });
    return { fds: dedupeFDs(fds, attrs), errors: errors };
  }

  function dedupeFDs(fds, attrs) {
    var seen = {}, out = [];
    (fds || []).forEach(function (fd) {
      var lhs = sortByOrder(fd.lhs || [], attrs);
      var rhs = sortByOrder(diff(fd.rhs || [], lhs), attrs); // buang bagian trivial
      if (!lhs.length || !rhs.length) return;
      var k = keyOf(lhs) + '->' + keyOf(rhs);
      if (!seen[k]) { seen[k] = true; out.push({ lhs: lhs, rhs: rhs }); }
    });
    return out;
  }

  function validateSchema(attrs, fds) {
    var errors = [];
    if (!attrs || attrs.length < 2) errors.push('Skema butuh minimal 2 atribut.');
    if (attrs && attrs.length > MAX_ATTRS) {
      errors.push('Maksimal ' + MAX_ATTRS + ' atribut (enumerasi subset candidate key).');
    }
    (fds || []).forEach(function (fd, i) {
      var unknown = diff((fd.lhs || []).concat(fd.rhs || []), attrs || []);
      if (unknown.length) errors.push('FD #' + (i + 1) + ' memakai atribut asing: ' + unknown.join(', '));
      if (!fd.lhs || !fd.lhs.length) errors.push('FD #' + (i + 1) + ' sisi kirinya kosong.');
    });
    return errors;
  }

  function formatFD(fd) { return fd.lhs.join(', ') + ' -> ' + fd.rhs.join(', '); }
  function formatSet(list) { return '{' + list.join(', ') + '}'; }

  // ---------- closure ----------
  function closure(seed, fds) {
    var result = uniq(seed);
    var changed = true;
    while (changed) {
      changed = false;
      (fds || []).forEach(function (fd) {
        if (isSubset(fd.lhs, result)) {
          fd.rhs.forEach(function (a) {
            if (result.indexOf(a) === -1) { result.push(a); changed = true; }
          });
        }
      });
    }
    return result;
  }

  // Langkah closure untuk penjelasan: FD mana yang menembak, urut.
  function closureSteps(seed, fds, attrs) {
    var result = uniq(seed), steps = [];
    var changed = true;
    while (changed) {
      changed = false;
      (fds || []).forEach(function (fd) {
        if (isSubset(fd.lhs, result)) {
          var added = diff(fd.rhs, result);
          if (added.length) {
            added.forEach(function (a) { result.push(a); });
            steps.push({ fd: fd, added: sortByOrder(added, attrs), now: sortByOrder(result, attrs) });
            changed = true;
          }
        }
      });
    }
    return { closure: sortByOrder(result, attrs), steps: steps };
  }

  function isSuperkey(attrs, fds, set) {
    return isSubset(attrs, closure(set, fds));
  }

  // ---------- candidate key ----------
  function candidateKeys(attrs, fds) {
    fds = dedupeFDs(fds, attrs);
    var onRhs = {};
    fds.forEach(function (fd) { fd.rhs.forEach(function (a) { onRhs[a] = true; }); });
    // Atribut yang tidak pernah di RHS tidak bisa diturunkan: wajib di semua kunci.
    var must = attrs.filter(function (a) { return !onRhs[a]; });
    var rest = attrs.filter(function (a) { return onRhs[a]; });
    var keys = [];
    var subsets = subsetsBySize(rest);
    for (var i = 0; i < subsets.length; i++) {
      var cand = sortByOrder(must.concat(subsets[i]), attrs);
      if (keys.some(function (k) { return isSubset(k, cand); })) continue; // bukan minimal
      if (isSuperkey(attrs, fds, cand)) keys.push(cand);
    }
    keys.sort(function (a, b) { return a.length - b.length || (keyOf(a) < keyOf(b) ? -1 : 1); });
    return keys;
  }

  function primeAttributes(keys, attrs) {
    var set = {};
    keys.forEach(function (k) { k.forEach(function (a) { set[a] = true; }); });
    return sortByOrder(Object.keys(set), attrs);
  }

  // ---------- minimal cover ----------
  function minimalCover(attrs, fds) {
    // 1) RHS tunggal, buang trivial & duplikat.
    var work = [];
    dedupeFDs(fds, attrs).forEach(function (fd) {
      fd.rhs.forEach(function (a) { work.push({ lhs: fd.lhs.slice(), rhs: [a] }); });
    });
    work = dedupeFDs(work, attrs);
    // 2) Buang atribut LHS berlebih: a berlebih di X->A bila A ∈ (X-a)+.
    work.forEach(function (fd) {
      var i = 0;
      while (i < fd.lhs.length) {
        if (fd.lhs.length > 1) {
          var trial = fd.lhs.filter(function (_, j) { return j !== i; });
          if (closure(trial, work).indexOf(fd.rhs[0]) !== -1) { fd.lhs = trial; continue; }
        }
        i++;
      }
    });
    work = dedupeFDs(work, attrs);
    // 3) Buang FD redundan: X->A redundan bila A ∈ X+ tanpa FD itu.
    var i = 0;
    while (i < work.length) {
      var others = work.filter(function (_, j) { return j !== i; });
      if (closure(work[i].lhs, others).indexOf(work[i].rhs[0]) !== -1) work = others;
      else i++;
    }
    // 4) Gabungkan LHS yang sama.
    var byLhs = {}, order = [];
    work.forEach(function (fd) {
      var k = keyOf(fd.lhs);
      if (!byLhs[k]) { byLhs[k] = { lhs: fd.lhs.slice(), rhs: [] }; order.push(k); }
      byLhs[k].rhs.push(fd.rhs[0]);
    });
    return order.map(function (k) {
      return { lhs: byLhs[k].lhs, rhs: sortByOrder(byLhs[k].rhs, attrs) };
    }).sort(function (a, b) { return keyOf(a.lhs) < keyOf(b.lhs) ? -1 : 1; });
  }

  // FD singleton dari sebuah himpunan FD (untuk pemeriksaan NF).
  function singletonFDs(fds) {
    var out = [];
    (fds || []).forEach(function (fd) {
      fd.rhs.forEach(function (a) {
        if (fd.lhs.indexOf(a) === -1) out.push({ lhs: fd.lhs.slice(), rhs: [a] });
      });
    });
    return out;
  }

  // ---------- analisis bentuk normal ----------
  function analyzeNormalForms(attrs, fds) {
    fds = dedupeFDs(fds, attrs);
    var keys = candidateKeys(attrs, fds);
    var prime = primeAttributes(keys, attrs);
    var nonPrime = diff(attrs, prime);
    var cover = minimalCover(attrs, fds);
    var singles = singletonFDs(cover);

    // 2NF: ada subset sejati tak-kosong dari candidate key yang menentukan
    // atribut non-prima (dependensi parsial). Dicek lewat closure semua
    // subset sejati, jadi dependensi parsial tersirat pun tertangkap.
    var v2 = [];
    keys.forEach(function (key) {
      if (key.length < 2) return;
      subsetsBySize(key).forEach(function (sub) {
        if (!sub.length || sub.length >= key.length) return;
        var reached = intersect(closure(sub, fds), nonPrime);
        reached.forEach(function (a) {
          v2.push({ key: key, determinant: sub, dependent: a,
            message: formatSet(sub) + ' (bagian dari kunci ' + formatSet(key) + ') menentukan ' +
              a + ' yang non-prima — dependensi parsial.' });
        });
      });
    });
    // Saring saksi 2NF: simpan determinan terkecil per atribut dependen.
    var best2 = {};
    v2.forEach(function (v) {
      if (!best2[v.dependent] || v.determinant.length < best2[v.dependent].determinant.length) {
        best2[v.dependent] = v;
      }
    });
    v2 = Object.keys(best2).map(function (a) { return best2[a]; })
      .sort(function (a, b) { return a.dependent < b.dependent ? -1 : 1; });

    var v3 = [], vB = [];
    singles.forEach(function (fd) {
      if (isSuperkey(attrs, fds, fd.lhs)) return;
      var a = fd.rhs[0];
      vB.push({ fd: fd, message: formatFD(fd) + ': determinan ' + formatSet(fd.lhs) +
        ' bukan superkey.' });
      if (nonPrime.indexOf(a) !== -1) {
        v3.push({ fd: fd, message: formatFD(fd) + ': ' + formatSet(fd.lhs) +
          ' bukan superkey dan ' + a + ' non-prima — dependensi transitif.' });
      }
    });

    var highest = '1NF';
    if (!v2.length) highest = '2NF';
    if (!v2.length && !v3.length) highest = '3NF';
    if (!vB.length) highest = 'BCNF'; // BCNF mengimplikasikan 3NF & 2NF

    return {
      keys: keys, prime: prime, nonPrime: nonPrime, minimalCover: cover,
      highest: highest,
      forms: {
        '2NF': { ok: !v2.length, violations: v2 },
        '3NF': { ok: !v3.length, violations: v3 },
        'BCNF': { ok: !vB.length, violations: vB }
      }
    };
  }

  // ---------- kunci & FD terproyeksi untuk sub-relasi ----------
  function relationKeys(relation, fds, attrs) {
    var keys = [];
    subsetsBySize(relation).forEach(function (sub) {
      if (!sub.length) return;
      if (keys.some(function (k) { return isSubset(k, sub); })) return;
      if (isSubset(relation, closure(sub, fds))) keys.push(sortByOrder(sub, attrs));
    });
    return keys;
  }

  function projectedFDs(relation, cover) {
    return (cover || []).filter(function (fd) {
      return isSubset(fd.lhs, relation) && isSubset(fd.rhs, relation);
    }).map(function (fd) { return { lhs: fd.lhs.slice(), rhs: fd.rhs.slice() }; });
  }

  function describeRelation(name, relation, fds, cover, attrs) {
    return {
      name: name,
      attrs: sortByOrder(relation, attrs),
      keys: relationKeys(relation, fds, attrs),
      fds: projectedFDs(relation, cover)
    };
  }

  // ---------- sintesis 3NF ----------
  function synthesize3NF(attrs, fds) {
    var analysis = analyzeNormalForms(attrs, fds);
    var relations = analysis.minimalCover.map(function (fd) {
      return sortByOrder(fd.lhs.concat(fd.rhs), attrs);
    });
    // Buang relasi yang termuat di relasi lain.
    relations = relations.filter(function (r, i) {
      return !relations.some(function (o, j) { return j !== i && isSubset(r, o) && (r.length < o.length || j < i); });
    });
    // Pastikan ada relasi yang memuat candidate key (syarat lossless).
    var hasKey = relations.some(function (r) {
      return analysis.keys.some(function (k) { return isSubset(k, r); });
    });
    if (!hasKey && analysis.keys.length) relations.push(analysis.keys[0].slice());
    if (!relations.length) relations.push(attrs.slice());
    return relations.map(function (r, i) {
      return describeRelation('R' + (i + 1), r, fds, analysis.minimalCover, attrs);
    });
  }

  // ---------- dekomposisi BCNF ----------
  // Cari pelanggaran BCNF di sub-relasi S lewat FD terproyeksi: subset X dari S
  // dengan X+ ∩ S strictly di antara X dan S. Determinan terkecil dipilih.
  function findBCNFViolation(relation, fds, attrs) {
    var subs = subsetsBySize(relation).filter(function (s) { return s.length; });
    for (var i = 0; i < subs.length; i++) {
      var x = subs[i];
      var reached = intersect(closure(x, fds), relation);
      if (reached.length > x.length && reached.length < relation.length) {
        return { determinant: sortByOrder(x, attrs), closureInRelation: sortByOrder(reached, attrs) };
      }
    }
    return null;
  }

  function decomposeBCNF(attrs, fds) {
    var analysis = analyzeNormalForms(attrs, fds);
    var steps = [];
    function split(relation) {
      var v = findBCNFViolation(relation, fds, attrs);
      if (!v) return [relation];
      var r1 = v.closureInRelation;
      var r2 = sortByOrder(diff(relation, diff(v.closureInRelation, v.determinant)), attrs);
      steps.push({ from: sortByOrder(relation, attrs), determinant: v.determinant,
        into: [r1, r2],
        message: formatSet(v.determinant) + ' menentukan ' +
          formatSet(diff(v.closureInRelation, v.determinant)) + ' di dalam ' +
          formatSet(sortByOrder(relation, attrs)) + ' tetapi bukan superkey-nya.' });
      return split(r1).concat(split(r2));
    }
    var relations = split(attrs.slice());
    // Dedupe relasi identik.
    var seen = {};
    relations = relations.filter(function (r) {
      var k = keyOf(r);
      if (seen[k]) return false;
      seen[k] = true; return true;
    });
    return {
      steps: steps,
      relations: relations.map(function (r, i) {
        return describeRelation('R' + (i + 1), r, fds, analysis.minimalCover, attrs);
      })
    };
  }

  // ---------- chase: lossless-join ----------
  function chase(attrs, fds, decomposition) {
    // decomposition: array array-atribut (atau objek {attrs}).
    var rels = decomposition.map(function (r) { return Array.isArray(r) ? r : r.attrs; });
    var col = {};
    attrs.forEach(function (a, i) { col[a] = i; });
    // Simbol: 'a:<attr>' distinguished, 'b:<row>:<attr>' nondistinguished.
    var table = rels.map(function (rel, i) {
      return attrs.map(function (a) {
        return rel.indexOf(a) !== -1 ? 'a:' + a : 'b:' + i + ':' + a;
      });
    });
    function equate(x, y) {
      // Samakan semua kemunculan y menjadi x (x dipilih yang distinguished).
      var from = y, to = x;
      if (x.indexOf('a:') !== 0 && y.indexOf('a:') === 0) { from = x; to = y; }
      var changed = false;
      table.forEach(function (row) {
        row.forEach(function (cell, j) {
          if (cell === from) { row[j] = to; changed = true; }
        });
      });
      return changed;
    }
    var rounds = 0, changed = true;
    var singles = singletonFDs(dedupeFDs(fds, attrs));
    while (changed && rounds < 100) {
      changed = false; rounds++;
      singles.forEach(function (fd) {
        for (var i = 0; i < table.length; i++) {
          for (var j = i + 1; j < table.length; j++) {
            var agree = fd.lhs.every(function (a) { return table[i][col[a]] === table[j][col[a]]; });
            if (agree) {
              var c = col[fd.rhs[0]];
              if (table[i][c] !== table[j][c] && equate(table[i][c], table[j][c])) changed = true;
            }
          }
        }
      });
    }
    var lossless = table.some(function (row) {
      return row.every(function (cell) { return cell.indexOf('a:') === 0; });
    });
    return {
      lossless: lossless,
      rounds: rounds,
      tableau: table.map(function (row) {
        return row.map(function (cell) {
          return cell.indexOf('a:') === 0 ? cell.slice(2) : cell.replace(/^b:\d+:/, 'b·');
        });
      })
    };
  }

  // ---------- dependency preservation ----------
  function dependencyPreservation(attrs, fds, decomposition) {
    var rels = decomposition.map(function (r) { return Array.isArray(r) ? r : r.attrs; });
    return singletonFDs(dedupeFDs(fds, attrs)).map(function (fd) {
      var result = fd.lhs.slice();
      var changed = true;
      while (changed) {
        changed = false;
        rels.forEach(function (rel) {
          var gained = intersect(closure(intersect(result, rel), fds), rel);
          gained.forEach(function (a) {
            if (result.indexOf(a) === -1) { result.push(a); changed = true; }
          });
        });
      }
      return { fd: fd, preserved: result.indexOf(fd.rhs[0]) !== -1,
        reached: sortByOrder(result, attrs) };
    });
  }

  // ---------- analisis lengkap + insight + skor ----------
  function analyze(attrs, fds) {
    attrs = uniq(attrs);
    fds = dedupeFDs(fds, attrs);
    var nf = analyzeNormalForms(attrs, fds);
    var synth = synthesize3NF(attrs, fds);
    var bcnf = decomposeBCNF(attrs, fds);
    var synthChase = chase(attrs, fds, synth);
    var bcnfChase = chase(attrs, fds, bcnf.relations);
    var synthPres = dependencyPreservation(attrs, fds, synth);
    var bcnfPres = dependencyPreservation(attrs, fds, bcnf.relations);

    var insights = [];
    if (nf.highest === 'BCNF') {
      insights.push('Skema sudah BCNF: setiap determinan adalah superkey, redundansi akibat FD sudah minimal.');
    } else {
      insights.push('Bentuk normal tertinggi saat ini ' + nf.highest + '. ' +
        'Pelanggaran BCNF: ' + nf.forms.BCNF.violations.length +
        ', 3NF: ' + nf.forms['3NF'].violations.length +
        ', dependensi parsial (2NF): ' + nf.forms['2NF'].violations.length + '.');
    }
    if (nf.keys.length > 1) {
      insights.push('Ada ' + nf.keys.length + ' candidate key — pilih primary key yang paling stabil dan pendek.');
    }
    if (nf.nonPrime.length && nf.keys.length && nf.keys[0].length > 1) {
      insights.push('Kunci komposit ' + formatSet(nf.keys[0]) + ' rawan dependensi parsial: cek atribut non-prima yang hanya bergantung pada sebagian kunci.');
    }
    var lost = bcnfPres.filter(function (p) { return !p.preserved; });
    if (lost.length) {
      insights.push('Dekomposisi BCNF kehilangan ' + lost.length + ' FD (' +
        lost.map(function (p) { return formatFD(p.fd); }).join('; ') +
        ') — pertimbangkan berhenti di 3NF bila FD itu harus ditegakkan tanpa join.');
    } else if (nf.highest !== 'BCNF') {
      insights.push('Dekomposisi BCNF di sini lossless dan tetap menjaga semua FD — aman diambil.');
    }
    insights.push('Sintesis 3NF selalu lossless-join dan dependency-preserving; hasil chase: ' +
      (synthChase.lossless ? 'lossless ✓' : 'TIDAK lossless ✗') + '.');

    var penalty = Math.min(36, nf.forms['2NF'].violations.length * 12) +
      Math.min(28, nf.forms['3NF'].violations.length * 10) +
      Math.min(20, nf.forms.BCNF.violations.length * 6);
    var score = Math.max(5, Math.min(100, 100 - penalty));

    return {
      attrs: attrs, fds: fds, keys: nf.keys, prime: nf.prime, nonPrime: nf.nonPrime,
      minimalCover: nf.minimalCover, highest: nf.highest, forms: nf.forms,
      synthesis3NF: { relations: synth, chase: synthChase, preservation: synthPres },
      bcnf: { relations: bcnf.relations, steps: bcnf.steps, chase: bcnfChase, preservation: bcnfPres },
      insights: insights, score: score
    };
  }

  // ---------- laporan Markdown ----------
  function relationLine(rel) {
    var keyTxt = rel.keys.length ? rel.keys.map(formatSet).join(' / ') : '(tidak ada)';
    var fdTxt = rel.fds.length ? rel.fds.map(formatFD).join('; ') : '—';
    return '- **' + rel.name + '**(' + rel.attrs.join(', ') + ') — kunci: ' + keyTxt + ' — FD: ' + fdTxt;
  }

  function reportMarkdown(name, attrs, fds) {
    var a = analyze(attrs, fds);
    var lines = [];
    lines.push('# Laporan Normalisasi — ' + (name || 'Skema'));
    lines.push('');
    lines.push('- Atribut: ' + a.attrs.join(', '));
    lines.push('- Candidate key: ' + (a.keys.map(formatSet).join(' · ') || '(tidak ada)'));
    lines.push('- Atribut prima: ' + (a.prime.join(', ') || '—') +
      ' · non-prima: ' + (a.nonPrime.join(', ') || '—'));
    lines.push('- Bentuk normal tertinggi: **' + a.highest + '** (skor kesehatan ' + a.score + '/100)');
    lines.push('');
    lines.push('## Dependensi fungsional');
    a.fds.forEach(function (fd) { lines.push('- ' + formatFD(fd)); });
    lines.push('');
    lines.push('## Minimal cover');
    a.minimalCover.forEach(function (fd) { lines.push('- ' + formatFD(fd)); });
    lines.push('');
    lines.push('## Pelanggaran');
    ['2NF', '3NF', 'BCNF'].forEach(function (f) {
      var form = a.forms[f];
      lines.push('### ' + f + (form.ok ? ' ✓' : ' ✗'));
      if (form.ok) lines.push('- Tidak ada pelanggaran.');
      form.violations.forEach(function (v) { lines.push('- ' + v.message); });
    });
    lines.push('');
    lines.push('## Sintesis 3NF (lossless: ' + (a.synthesis3NF.chase.lossless ? 'ya' : 'tidak') + ')');
    a.synthesis3NF.relations.forEach(function (r) { lines.push(relationLine(r)); });
    lines.push('');
    lines.push('## Dekomposisi BCNF (lossless: ' + (a.bcnf.chase.lossless ? 'ya' : 'tidak') + ')');
    a.bcnf.relations.forEach(function (r) { lines.push(relationLine(r)); });
    var lost = a.bcnf.preservation.filter(function (p) { return !p.preserved; });
    lines.push('');
    lines.push('FD yang hilang di BCNF: ' +
      (lost.length ? lost.map(function (p) { return formatFD(p.fd); }).join('; ') : 'tidak ada'));
    lines.push('');
    lines.push('## Insight');
    a.insights.forEach(function (s) { lines.push('- ' + s); });
    lines.push('');
    lines.push('_Dibuat dengan SkemaKu._');
    return lines.join('\n');
  }

  // ---------- preset ----------
  var PRESETS = [
    {
      id: 'nilai-kuliah', name: 'Nilai Kuliah (contoh klasik 2NF→BCNF)',
      attrs: ['nim', 'nama_mhs', 'kode_mk', 'nama_mk', 'dosen', 'nilai'],
      fds: [
        { lhs: ['nim'], rhs: ['nama_mhs'] },
        { lhs: ['kode_mk'], rhs: ['nama_mk', 'dosen'] },
        { lhs: ['nim', 'kode_mk'], rhs: ['nilai'] }
      ]
    },
    {
      id: 'perpustakaan', name: 'Peminjaman Perpustakaan',
      attrs: ['id_pinjam', 'nim', 'nama_mhs', 'isbn', 'judul', 'pengarang', 'tgl_pinjam', 'tgl_kembali'],
      fds: [
        { lhs: ['id_pinjam'], rhs: ['nim', 'isbn', 'tgl_pinjam', 'tgl_kembali'] },
        { lhs: ['nim'], rhs: ['nama_mhs'] },
        { lhs: ['isbn'], rhs: ['judul', 'pengarang'] }
      ]
    },
    {
      id: 'penjualan', name: 'Detail Penjualan Toko',
      attrs: ['no_nota', 'tgl', 'id_pelanggan', 'nama_pelanggan', 'kode_barang', 'nama_barang', 'harga', 'qty'],
      fds: [
        { lhs: ['no_nota'], rhs: ['tgl', 'id_pelanggan'] },
        { lhs: ['id_pelanggan'], rhs: ['nama_pelanggan'] },
        { lhs: ['kode_barang'], rhs: ['nama_barang', 'harga'] },
        { lhs: ['no_nota', 'kode_barang'], rhs: ['qty'] }
      ]
    },
    {
      id: 'bcnf-vs-3nf', name: 'Kasus BCNF vs 3NF (FD hilang)',
      attrs: ['mahasiswa', 'mata_kuliah', 'dosen'],
      fds: [
        { lhs: ['mahasiswa', 'mata_kuliah'], rhs: ['dosen'] },
        { lhs: ['dosen'], rhs: ['mata_kuliah'] }
      ]
    },
    {
      id: 'sudah-bcnf', name: 'Sudah BCNF (rapi)',
      attrs: ['id_produk', 'nama', 'kategori', 'harga'],
      fds: [{ lhs: ['id_produk'], rhs: ['nama', 'kategori', 'harga'] }]
    },
    {
      id: 'karyawan', name: 'Karyawan & Departemen',
      attrs: ['nip', 'nama', 'kode_dept', 'nama_dept', 'gedung', 'gaji'],
      fds: [
        { lhs: ['nip'], rhs: ['nama', 'kode_dept', 'gaji'] },
        { lhs: ['kode_dept'], rhs: ['nama_dept', 'gedung'] }
      ]
    }
  ];

  // ---------- impor/ekspor ----------
  function exportSchema(name, attrs, fds) {
    return { app: 'skemaku', version: 1, name: name || 'Skema', attrs: uniq(attrs), fds: dedupeFDs(fds, attrs) };
  }
  function importSchema(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('File bukan objek JSON skema.');
    var attrs = uniq(obj.attrs || []);
    if (attrs.length < 2) throw new Error('Skema impor butuh minimal 2 atribut.');
    if (attrs.length > MAX_ATTRS) throw new Error('Atribut melebihi batas ' + MAX_ATTRS + '.');
    var fds = (obj.fds || []).map(function (fd) {
      return { lhs: uniq(fd.lhs || []), rhs: uniq(fd.rhs || []) };
    });
    var errors = validateSchema(attrs, fds);
    if (errors.length) throw new Error(errors.join(' '));
    return { name: String(obj.name || 'Skema impor'), attrs: attrs, fds: dedupeFDs(fds, attrs) };
  }

  var api = {
    MAX_ATTRS: MAX_ATTRS, PRESETS: PRESETS,
    parseAttrs: parseAttrs, parseFDs: parseFDs, dedupeFDs: dedupeFDs,
    validateSchema: validateSchema, formatFD: formatFD, formatSet: formatSet,
    closure: closure, closureSteps: closureSteps, isSuperkey: isSuperkey,
    candidateKeys: candidateKeys, primeAttributes: primeAttributes,
    minimalCover: minimalCover, analyzeNormalForms: analyzeNormalForms,
    relationKeys: relationKeys, synthesize3NF: synthesize3NF,
    decomposeBCNF: decomposeBCNF, findBCNFViolation: findBCNFViolation,
    chase: chase, dependencyPreservation: dependencyPreservation,
    analyze: analyze, reportMarkdown: reportMarkdown,
    exportSchema: exportSchema, importSchema: importSchema,
    _internals: { isSubset: isSubset, diff: diff, intersect: intersect, setEq: setEq }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SkemaKu = api;
})(typeof window !== 'undefined' ? window : globalThis);
