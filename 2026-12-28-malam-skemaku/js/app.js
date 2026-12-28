/* SkemaKu — lapisan UI. Semua perhitungan di js/schema.js (SkemaKu). */
(function () {
  'use strict';
  var S = window.SkemaKu;
  var LS_KEY = 'skemaku.v1';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  // ---------- state ----------
  var state = {
    name: '', attrs: [], fds: [],
    saved: [], editingFd: -1, closureSeed: [], chaseView: 'synth'
  };

  function persist() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        current: { name: state.name, attrs: state.attrs, fds: state.fds },
        saved: state.saved
      }));
    } catch (e) { /* localStorage penuh/diblokir: aplikasi tetap jalan */ }
  }
  function restore() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return false;
      var data = JSON.parse(raw);
      if (data.current && data.current.attrs && data.current.attrs.length >= 2) {
        state.name = data.current.name || '';
        state.attrs = data.current.attrs;
        state.fds = data.current.fds || [];
      }
      if (Array.isArray(data.saved)) state.saved = data.saved;
      return state.attrs.length >= 2;
    } catch (e) { return false; }
  }

  function loadSchema(schema, announce) {
    state.name = schema.name || '';
    state.attrs = S.parseAttrs(schema.attrs.join(', '));
    state.fds = S.dedupeFDs(schema.fds || [], state.attrs);
    state.editingFd = -1;
    state.closureSeed = state.closureSeed.filter(function (a) {
      return state.attrs.indexOf(a) !== -1;
    });
    syncEditor();
    render();
    if (announce) toast(announce);
  }

  function syncEditor() {
    $('inp-name').value = state.name;
    $('inp-attrs').value = state.attrs.join(', ');
    $('fd-bulk').value = state.fds.map(S.formatFD).join('\n');
    resetFdForm();
  }

  // ---------- render ----------
  var lastAnalysis = null;

  function chipsHtml(list, cls) {
    if (!list.length) return '<span class="chip">—</span>';
    return list.map(function (a) {
      return '<span class="chip ' + cls + '">' + esc(a) + '</span>';
    }).join('');
  }

  function render() {
    persist();
    renderAttrChips();
    renderFdList();
    renderSaved();

    var errors = S.validateSchema(state.attrs, state.fds);
    var fatal = $('fatal');
    if (errors.length) {
      fatal.hidden = false;
      fatal.innerHTML = '<h2>Skema belum valid</h2>' +
        errors.map(function (e) { return '<p>' + esc(e) + '</p>'; }).join('');
      lastAnalysis = null;
      return;
    }
    fatal.hidden = true;

    var a = S.analyze(state.attrs, state.fds);
    lastAnalysis = a;
    renderAttrChips(); // sekarang warna prima/non-prima sudah akurat

    $('st-nf').textContent = a.highest;
    $('st-score').textContent = a.score;
    $('st-keys').textContent = a.keys.length;
    $('st-fds').textContent = a.fds.length + ' (' + a.minimalCover.length + ')';

    $('keys-box').innerHTML = a.keys.length
      ? a.keys.map(function (k, i) {
          return '<p class="keys-line">Candidate key ' + (i + 1) + ': <b>' +
            esc(S.formatSet(k)) + '</b>' +
            (a.keys.length > 1 && i === 0 ? ' <span class="hint">(terpendek — kandidat primary key)</span>' : '') +
            '</p>';
        }).join('')
      : '<p class="empty">Tidak ada candidate key (seharusnya tidak terjadi — semua atribut selalu superkey).</p>';
    $('prime-chips').innerHTML = chipsHtml(a.prime, 'prime');
    $('nonprime-chips').innerHTML = chipsHtml(a.nonPrime, 'nonprime');
    $('cover-list').innerHTML = a.minimalCover.length
      ? a.minimalCover.map(function (fd) { return '<li>' + esc(S.formatFD(fd)) + '</li>'; }).join('')
      : '<li>Tidak ada FD.</li>';

    renderGraph(a);
    renderClosurePicker(a);
    renderNf(a);
    $('insight-list').innerHTML = a.insights.map(function (s) {
      return '<li>' + esc(s) + '</li>';
    }).join('');

    renderRelations($('synth-relations'), a.synthesis3NF.relations);
    $('synth-verdict').className = 'verdict ' + (a.synthesis3NF.chase.lossless ? 'good' : 'warn');
    $('synth-verdict').textContent = 'Chase: ' +
      (a.synthesis3NF.chase.lossless ? 'lossless-join ✓' : 'TIDAK lossless ✗') +
      ' · dependency preservation: ' +
      a.synthesis3NF.preservation.filter(function (p) { return p.preserved; }).length +
      '/' + a.synthesis3NF.preservation.length + ' FD terjaga.';

    $('bcnf-steps').innerHTML = a.bcnf.steps.map(function (s) {
      return '<li>' + esc(s.message) + ' Pecah menjadi ' +
        s.into.map(function (r) { return esc(S.formatSet(r)); }).join(' dan ') + '.</li>';
    }).join('');
    renderRelations($('bcnf-relations'), a.bcnf.relations);
    var lost = a.bcnf.preservation.filter(function (p) { return !p.preserved; });
    $('bcnf-verdict').className = 'verdict ' + (lost.length ? 'warn' : 'good');
    $('bcnf-verdict').textContent = 'Chase: ' +
      (a.bcnf.chase.lossless ? 'lossless-join ✓' : 'TIDAK lossless ✗') +
      (lost.length
        ? ' · tetapi ' + lost.length + ' FD hilang (harus dicek lewat join): ' +
          lost.map(function (p) { return S.formatFD(p.fd); }).join('; ')
        : ' · semua FD tetap terjaga.');
    $('bcnf-preservation').innerHTML = a.bcnf.preservation.length
      ? a.bcnf.preservation.map(function (p) {
          return '<li class="' + (p.preserved ? 'kept' : 'lost') + '">' +
            (p.preserved ? '✓ ' : '✗ ') + esc(S.formatFD(p.fd)) +
            (p.preserved ? '' : ' — closure terproyeksi hanya mencapai ' + esc(S.formatSet(p.reached))) +
            '</li>';
        }).join('')
      : '<li>Tidak ada FD.</li>';

    renderChase(a);
  }

  function renderAttrChips() {
    var prime = lastAnalysis ? lastAnalysis.prime : [];
    $('attr-chips').innerHTML = state.attrs.map(function (a) {
      var cls = prime.indexOf(a) !== -1 ? 'prime' : 'nonprime';
      return '<span class="chip ' + cls + '">' + esc(a) + '</span>';
    }).join('') || '<span class="hint">Belum ada atribut.</span>';
  }

  function renderFdList() {
    var list = $('fd-list');
    $('fd-empty').hidden = state.fds.length > 0;
    list.innerHTML = state.fds.map(function (fd, i) {
      return '<li><span class="fd-text">' + esc(S.formatFD(fd)) + '</span>' +
        '<span class="item-actions">' +
        '<button type="button" data-fd-edit="' + i + '">Ubah</button>' +
        '<button type="button" data-fd-del="' + i + '">Hapus</button></span></li>';
    }).join('');
  }

  function renderSaved() {
    var q = ($('saved-search').value || '').toLowerCase();
    var items = state.saved
      .map(function (s, i) { return { s: s, i: i }; })
      .filter(function (x) {
        return !q || x.s.name.toLowerCase().indexOf(q) !== -1 ||
          x.s.attrs.join(' ').toLowerCase().indexOf(q) !== -1;
      });
    $('saved-empty').hidden = state.saved.length > 0;
    $('saved-list').innerHTML = items.map(function (x) {
      return '<li><span><strong>' + esc(x.s.name) + '</strong>' +
        '<span class="meta">' + x.s.attrs.length + ' atribut · ' + x.s.fds.length +
        ' FD · ' + esc(x.s.attrs.join(', ')) + '</span></span>' +
        '<span class="item-actions">' +
        '<button type="button" data-saved-load="' + x.i + '">Muat</button>' +
        '<button type="button" data-saved-dup="' + x.i + '">Duplikat</button>' +
        '<button type="button" data-saved-del="' + x.i + '">Hapus</button></span></li>';
    }).join('') || (state.saved.length ? '<li class="empty">Tidak ada yang cocok dengan pencarian.</li>' : '');
  }

  function renderRelations(box, relations) {
    box.innerHTML = relations.map(function (rel) {
      return '<div class="rel-card"><h3>' + esc(rel.name) + '</h3>' +
        '<div class="rel-attrs">(' + rel.attrs.map(esc).join(', ') + ')</div>' +
        '<p>Kunci: <b>' + (rel.keys.length ? rel.keys.map(function (k) {
          return esc(S.formatSet(k));
        }).join(' / ') : '—') + '</b></p>' +
        '<p>FD di dalamnya: <b>' + (rel.fds.length ? rel.fds.map(function (fd) {
          return esc(S.formatFD(fd));
        }).join('; ') : '—') + '</b></p></div>';
    }).join('');
  }

  function renderNf(a) {
    var order = ['2NF', '3NF', 'BCNF'];
    var desc = {
      '2NF': 'Tidak ada atribut non-prima yang bergantung pada sebagian candidate key.',
      '3NF': 'Setiap FD X→A: X superkey atau A prima.',
      'BCNF': 'Setiap determinan adalah superkey.'
    };
    $('nf-cards').innerHTML = order.map(function (f) {
      var form = a.forms[f];
      var body = form.ok
        ? '<p>' + esc(desc[f]) + '</p>'
        : '<ul>' + form.violations.map(function (v) {
            return '<li>' + esc(v.message) + '</li>';
          }).join('') + '</ul>';
      return '<div class="nf-card ' + (form.ok ? 'ok' : 'bad') + '"><h3>' + f +
        ' <span class="badge ' + (form.ok ? 'ok' : 'bad') + '">' +
        (form.ok ? 'LOLOS' : form.violations.length + ' pelanggaran') +
        '</span></h3>' + body + '</div>';
    }).join('');
  }

  // Graf dependensi: node melingkar, panah determinan -> dependen (minimal cover).
  function renderGraph(a) {
    var attrs = a.attrs, n = attrs.length;
    var size = Math.max(320, Math.min(560, 90 + n * 46));
    var cx = size / 2, cy = size / 2, r = size / 2 - 58;
    var pos = {};
    attrs.forEach(function (attr, i) {
      var ang = (2 * Math.PI * i) / n - Math.PI / 2;
      pos[attr] = { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
    });
    var edges = [];
    a.minimalCover.forEach(function (fd) {
      fd.lhs.forEach(function (from) {
        fd.rhs.forEach(function (to) {
          if (from === to) return;
          var p = pos[from], q = pos[to];
          var dx = q.x - p.x, dy = q.y - p.y;
          var len = Math.hypot(dx, dy) || 1;
          var ux = dx / len, uy = dy / len;
          // lengkungkan sedikit supaya panah bolak-balik tidak bertumpuk
          var mx = (p.x + q.x) / 2 - uy * 16, my = (p.y + q.y) / 2 + ux * 16;
          var ex = q.x - ux * 24, ey = q.y - uy * 24;
          edges.push('<path d="M' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) +
            ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' +
            ex.toFixed(1) + ' ' + ey.toFixed(1) +
            '" fill="none" stroke="#2dd4bf" stroke-opacity="0.55" stroke-width="1.6" marker-end="url(#arr)"/>');
        });
      });
    });
    var nodes = attrs.map(function (attr) {
      var p = pos[attr];
      var prime = a.prime.indexOf(attr) !== -1;
      var label = attr.length > 12 ? attr.slice(0, 11) + '…' : attr;
      return '<g><circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="21" fill="' +
        (prime ? '#0f766e' : '#3a2c07') + '" stroke="' + (prime ? '#2dd4bf' : '#fbbf24') +
        '" stroke-width="1.6"/><text x="' + p.x.toFixed(1) + '" y="' + (p.y + 34).toFixed(1) +
        '" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-family="ui-monospace,monospace">' +
        esc(label) + '</text></g>';
    }).join('');
    $('graph-box').innerHTML =
      '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" role="img" ' +
      'aria-label="Graf dependensi fungsional">' +
      '<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" ' +
      'orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#2dd4bf"/></marker></defs>' +
      edges.join('') + nodes + '</svg>' +
      (a.minimalCover.length ? '' : '<p class="hint" style="text-align:center">Belum ada FD — belum ada panah.</p>');
  }

  function renderClosurePicker(a) {
    state.closureSeed = state.closureSeed.filter(function (x) {
      return a.attrs.indexOf(x) !== -1;
    });
    $('closure-picker').innerHTML = a.attrs.map(function (attr) {
      var on = state.closureSeed.indexOf(attr) !== -1;
      return '<button type="button" class="chip" data-closure="' + esc(attr) +
        '" aria-pressed="' + on + '">' + esc(attr) + '</button>';
    }).join('');
    var box = $('closure-result');
    if (!state.closureSeed.length) {
      box.innerHTML = '<p class="hint">Pilih minimal satu atribut untuk menghitung closure-nya.</p>';
      return;
    }
    var res = S.closureSteps(state.closureSeed, a.fds, a.attrs);
    var isKey = a.keys.some(function (k) {
      return k.length === state.closureSeed.length &&
        k.every(function (x) { return state.closureSeed.indexOf(x) !== -1; });
    });
    var verdict = res.closure.length === a.attrs.length
      ? (isKey ? ' — ini candidate key ✓' : ' — superkey (menentukan semua atribut)')
      : ' — belum menentukan: ' + a.attrs.filter(function (x) {
          return res.closure.indexOf(x) === -1;
        }).join(', ');
    box.innerHTML = '<div class="closure-out">' +
      esc(S.formatSet(state.closureSeed)) + '<sup>+</sup> = <b>' + esc(S.formatSet(res.closure)) +
      '</b>' + esc(verdict) +
      (res.steps.length
        ? '<ol>' + res.steps.map(function (s) {
            return '<li>' + esc(S.formatFD(s.fd)) + ' menambah <span class="added">' +
              esc(s.added.join(', ')) + '</span> → ' + esc(S.formatSet(s.now)) + '</li>';
          }).join('') + '</ol>'
        : '<p class="hint">Tidak ada FD yang menembak dari himpunan ini.</p>') +
      '</div>';
  }

  function renderChase(a) {
    var which = state.chaseView === 'synth' ? a.synthesis3NF : a.bcnf;
    var rels = which.relations;
    var head = '<tr><th>Relasi</th>' + a.attrs.map(function (x) {
      return '<th>' + esc(x) + '</th>';
    }).join('') + '</tr>';
    var rows = which.chase.tableau.map(function (row, i) {
      var full = row.every(function (c) { return c.indexOf('b·') !== 0; });
      return '<tr' + (full ? ' class="full"' : '') + '><td>' + esc(rels[i].name) + '</td>' +
        row.map(function (cell) {
          var dist = cell.indexOf('b·') !== 0;
          return '<td class="' + (dist ? 'dist' : 'nondist') + '">' + esc(cell) + '</td>';
        }).join('') + '</tr>';
    }).join('');
    $('chase-box').innerHTML = '<table class="chase">' + head + rows + '</table>';
    $('chase-synth').classList.toggle('active', state.chaseView === 'synth');
    $('chase-bcnf').classList.toggle('active', state.chaseView === 'bcnf');
    var v = $('chase-verdict');
    v.className = 'verdict ' + (which.chase.lossless ? 'good' : 'warn');
    v.textContent = which.chase.lossless
      ? 'Ada baris distinguished penuh → dekomposisi lossless-join ✓ (chase selesai dalam ' +
        which.chase.rounds + ' putaran).'
      : 'Tidak ada baris distinguished penuh → dekomposisi TIDAK lossless ✗ (join bisa memunculkan tuple palsu).';
  }

  // ---------- editor events ----------
  function resetFdForm() {
    state.editingFd = -1;
    $('fd-lhs').value = '';
    $('fd-rhs').value = '';
    $('fd-submit').textContent = 'Tambah';
    $('fd-cancel').hidden = true;
  }
  function showFdErrors(errors) {
    $('fd-errors').innerHTML = errors.map(function (e) {
      return '<p>' + esc(e) + '</p>';
    }).join('');
  }

  $('inp-name').addEventListener('input', function () {
    state.name = this.value;
    persist();
  });
  $('inp-attrs').addEventListener('input', function () {
    var attrs = S.parseAttrs(this.value);
    // FD yang menyebut atribut yang dihapus ikut dibuang supaya tidak yatim.
    var before = state.fds.length;
    state.attrs = attrs;
    state.fds = state.fds.filter(function (fd) {
      return fd.lhs.concat(fd.rhs).every(function (x) { return attrs.indexOf(x) !== -1; });
    });
    if (state.fds.length !== before) {
      toast('Sebagian FD dibuang karena atributnya dihapus dari skema.');
      $('fd-bulk').value = state.fds.map(S.formatFD).join('\n');
    }
    render();
  });

  $('fd-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var lhs = S.parseAttrs($('fd-lhs').value);
    var rhs = S.parseAttrs($('fd-rhs').value);
    var unknown = lhs.concat(rhs).filter(function (x) {
      return state.attrs.indexOf(x) === -1;
    });
    if (!lhs.length || !rhs.length) { showFdErrors(['Sisi kiri dan kanan FD tidak boleh kosong.']); return; }
    if (unknown.length) { showFdErrors(['Atribut tidak dikenal: ' + unknown.join(', ') + '. Tambahkan dulu ke daftar atribut.']); return; }
    showFdErrors([]);
    if (state.editingFd >= 0) state.fds[state.editingFd] = { lhs: lhs, rhs: rhs };
    else state.fds.push({ lhs: lhs, rhs: rhs });
    state.fds = S.dedupeFDs(state.fds, state.attrs);
    $('fd-bulk').value = state.fds.map(S.formatFD).join('\n');
    resetFdForm();
    render();
  });
  $('fd-cancel').addEventListener('click', resetFdForm);

  function applyBulk(replace) {
    var parsed = S.parseFDs($('fd-bulk').value, state.attrs);
    showFdErrors(parsed.errors);
    if (parsed.errors.length && !parsed.fds.length) return;
    state.fds = S.dedupeFDs(replace ? parsed.fds : state.fds.concat(parsed.fds), state.attrs);
    $('fd-bulk').value = state.fds.map(S.formatFD).join('\n');
    resetFdForm();
    render();
    toast(parsed.fds.length + ' FD diterapkan' +
      (parsed.errors.length ? ' (' + parsed.errors.length + ' baris bermasalah dilewati)' : '') + '.');
  }
  $('btn-bulk-replace').addEventListener('click', function () { applyBulk(true); });
  $('btn-bulk-add').addEventListener('click', function () { applyBulk(false); });

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('button');
    if (!t) return;
    if (t.dataset.fdEdit !== undefined) {
      var fd = state.fds[Number(t.dataset.fdEdit)];
      state.editingFd = Number(t.dataset.fdEdit);
      $('fd-lhs').value = fd.lhs.join(', ');
      $('fd-rhs').value = fd.rhs.join(', ');
      $('fd-submit').textContent = 'Simpan FD';
      $('fd-cancel').hidden = false;
      $('fd-lhs').focus();
    } else if (t.dataset.fdDel !== undefined) {
      state.fds.splice(Number(t.dataset.fdDel), 1);
      $('fd-bulk').value = state.fds.map(S.formatFD).join('\n');
      resetFdForm();
      render();
    } else if (t.dataset.closure !== undefined) {
      var attr = t.dataset.closure;
      var i = state.closureSeed.indexOf(attr);
      if (i === -1) state.closureSeed.push(attr); else state.closureSeed.splice(i, 1);
      if (lastAnalysis) renderClosurePicker(lastAnalysis);
    } else if (t.dataset.savedLoad !== undefined) {
      var s = state.saved[Number(t.dataset.savedLoad)];
      loadSchema(JSON.parse(JSON.stringify(s)), 'Skema "' + s.name + '" dimuat.');
    } else if (t.dataset.savedDup !== undefined) {
      var src = state.saved[Number(t.dataset.savedDup)];
      var copy = JSON.parse(JSON.stringify(src));
      copy.name = src.name + ' (salinan)';
      state.saved.unshift(copy);
      renderSaved(); persist();
      toast('Skema diduplikat.');
    } else if (t.dataset.savedDel !== undefined) {
      var gone = state.saved.splice(Number(t.dataset.savedDel), 1)[0];
      renderSaved(); persist();
      toast('Skema "' + (gone ? gone.name : '') + '" dihapus dari koleksi.');
    }
  });

  // ---------- preset, simpan, ekspor/impor ----------
  $('preset-list').innerHTML = S.PRESETS.map(function (p, i) {
    return '<button type="button" data-preset="' + i + '">' + esc(p.name) + '</button>';
  }).join('');
  $('preset-list').addEventListener('click', function (ev) {
    var t = ev.target.closest('button[data-preset]');
    if (!t) return;
    var p = S.PRESETS[Number(t.dataset.preset)];
    loadSchema(JSON.parse(JSON.stringify(p)), 'Preset "' + p.name + '" dimuat.');
  });

  $('btn-save').addEventListener('click', function () {
    var errors = S.validateSchema(state.attrs, state.fds);
    if (errors.length) { toast(errors[0]); return; }
    var name = state.name.trim() || 'Skema tanpa nama';
    var existing = state.saved.findIndex(function (s) { return s.name === name; });
    var entry = { name: name, attrs: state.attrs.slice(), fds: JSON.parse(JSON.stringify(state.fds)) };
    if (existing >= 0) state.saved[existing] = entry; else state.saved.unshift(entry);
    renderSaved(); persist();
    toast(existing >= 0 ? 'Skema "' + name + '" diperbarui di koleksi.'
      : 'Skema "' + name + '" disimpan ke koleksi.');
  });
  $('saved-search').addEventListener('input', renderSaved);

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }
  function slugName() {
    return (state.name || 'skema').toLowerCase().replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'skema';
  }
  $('btn-export-json').addEventListener('click', function () {
    download('skemaku-' + slugName() + '.json',
      JSON.stringify(S.exportSchema(state.name, state.attrs, state.fds), null, 2),
      'application/json');
    toast('JSON skema diunduh.');
  });
  $('btn-export-md').addEventListener('click', function () {
    var errors = S.validateSchema(state.attrs, state.fds);
    if (errors.length) { toast(errors[0]); return; }
    download('laporan-' + slugName() + '.md',
      S.reportMarkdown(state.name, state.attrs, state.fds), 'text/markdown');
    toast('Laporan Markdown diunduh.');
  });
  $('file-import').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    file.text().then(function (text) {
      try {
        var schema = S.importSchema(JSON.parse(text));
        loadSchema(schema, 'Skema "' + schema.name + '" diimpor.');
      } catch (e) {
        toast('Impor gagal: ' + e.message);
      }
    }).catch(function () { toast('File tidak bisa dibaca.'); });
  });

  $('chase-synth').addEventListener('click', function () {
    state.chaseView = 'synth';
    if (lastAnalysis) renderChase(lastAnalysis);
  });
  $('chase-bcnf').addEventListener('click', function () {
    state.chaseView = 'bcnf';
    if (lastAnalysis) renderChase(lastAnalysis);
  });

  // ---------- mulai ----------
  if (!restore()) {
    var p = S.PRESETS[0];
    state.name = p.name;
    state.attrs = p.attrs.slice();
    state.fds = JSON.parse(JSON.stringify(p.fds));
    state.closureSeed = ['nim'];
  }
  syncEditor();
  render();
})();
