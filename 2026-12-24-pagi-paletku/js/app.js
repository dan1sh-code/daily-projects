/*
 * PaletKu — app.js
 * Lapisan UI: generator harmony, CRUD koleksi (localStorage), analisis
 * palet terpilih (skor, roda hue, mock UI, matriks kontras, simulasi
 * buta warna, perbaiki kontras, ekspor/impor). Semua perhitungan warna
 * didelegasikan ke PaletKuCore (js/core.js) — file ini hanya DOM & state.
 */
(function () {
  'use strict';

  var core = window.PaletKuCore;
  var STORAGE_KEY = 'paletku.palettes.v1';
  var SELECTED_KEY = 'paletku.selectedId.v1';

  var state = {
    palettes: [],
    selectedId: null,
    generated: [],
    editingId: null,
    exportFormat: null,
    lastFix: null
  };

  /* ------------------------------------------------------------ */
  /* Utilitas DOM                                                  */
  /* ------------------------------------------------------------ */

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var toastTimer = null;
  function toast(message) {
    var el = $('toast');
    el.textContent = message;
    el.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.hidden = true; }, 2600);
  }

  function copyText(text, successMessage) {
    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
        toast(successMessage);
      } catch (error) {
        toast('Gagal menyalin — salin manual ya.');
      }
      document.body.removeChild(area);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast(successMessage);
      }, fallback);
    } else {
      fallback();
    }
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }

  function selectedPalette() {
    return state.palettes.find(function (p) { return p.id === state.selectedId; }) || null;
  }

  /* ------------------------------------------------------------ */
  /* Persistensi                                                   */
  /* ------------------------------------------------------------ */

  function loadPalettes() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          var valid = parsed
            .map(function (item) { return core.validatePalette(item); })
            .filter(function (r) { return r.valid; })
            .map(function (r) { return r.palette; });
          if (valid.length) {
            state.palettes = valid;
            state.selectedId = window.localStorage.getItem(SELECTED_KEY);
            if (!selectedPalette()) state.selectedId = valid[0].id;
            return;
          }
        }
      }
    } catch (error) {
      /* localStorage rusak/tidak tersedia: jatuh ke data contoh. */
    }
    state.palettes = core.samplePalettes();
    state.selectedId = state.palettes[0].id;
    savePalettes();
  }

  function savePalettes() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.palettes));
      window.localStorage.setItem(SELECTED_KEY, state.selectedId || '');
    } catch (error) {
      toast('Penyimpanan lokal tidak tersedia — perubahan hanya di sesi ini.');
    }
  }

  /* ------------------------------------------------------------ */
  /* Statistik hero                                                */
  /* ------------------------------------------------------------ */

  function renderStats() {
    $('statPalettes').textContent = String(state.palettes.length);
    if (!state.palettes.length) {
      $('statAvgScore').textContent = '–';
      $('statBest').textContent = '–';
      return;
    }
    var scores = state.palettes.map(function (p) {
      return core.scorePalette(p.colors).score;
    });
    var avg = scores.reduce(function (a, b) { return a + b; }, 0) / scores.length;
    $('statAvgScore').textContent = String(Math.round(avg));
    $('statBest').textContent = String(Math.max.apply(null, scores));
  }

  /* ------------------------------------------------------------ */
  /* Generator harmony                                             */
  /* ------------------------------------------------------------ */

  function swatchHtml(hex, index) {
    var textColor = core.bestTextColor(hex);
    var hsl = core.hexToHsl(hex);
    return '<button type="button" class="swatch" data-copy="' + hex + '" ' +
      'style="background:' + hex + ';color:' + textColor + '" ' +
      'title="Klik untuk menyalin ' + hex + '">' +
      '<span class="sw-meta">#' + (index + 1) + ' · hsl(' + Math.round(hsl.h) +
      ', ' + Math.round(hsl.s) + '%, ' + Math.round(hsl.l) + '%)</span>' +
      '<span class="sw-hex">' + hex + '</span>' +
      '</button>';
  }

  function renderGenerator() {
    var base = core.normalizeHex($('baseHex').value) || '#E63946';
    var type = $('harmonySelect').value;
    state.generated = core.generateHarmony(base, type) || [];
    $('harmonyDesc').textContent = core.HARMONY_DEFS[type].description;
    $('generatedSwatches').innerHTML = state.generated.map(swatchHtml).join('');
    bindCopySwatches($('generatedSwatches'));
  }

  function bindCopySwatches(container) {
    container.querySelectorAll('[data-copy]').forEach(function (el) {
      el.addEventListener('click', function () {
        copyText(el.getAttribute('data-copy'),
          el.getAttribute('data-copy') + ' disalin 📋');
      });
    });
  }

  function setBaseColor(hex) {
    var normalized = core.normalizeHex(hex);
    if (!normalized) return false;
    $('baseColor').value = normalized;
    $('baseHex').value = normalized;
    renderGenerator();
    return true;
  }

  function initGenerator() {
    var select = $('harmonySelect');
    select.innerHTML = core.HARMONY_TYPES.map(function (type) {
      return '<option value="' + type + '">' +
        escapeHtml(core.HARMONY_DEFS[type].label) + '</option>';
    }).join('');

    $('baseColor').addEventListener('input', function (event) {
      $('baseHex').value = event.target.value.toUpperCase();
      renderGenerator();
    });
    $('baseHex').addEventListener('change', function (event) {
      if (!setBaseColor(event.target.value)) {
        toast('Hex tidak valid — contoh format: #E63946');
        event.target.value = $('baseColor').value.toUpperCase();
      }
    });
    select.addEventListener('change', renderGenerator);

    $('randomBaseBtn').addEventListener('click', function () {
      var hue = Math.floor(Math.random() * 360);
      var saturation = 55 + Math.floor(Math.random() * 40);
      var lightness = 42 + Math.floor(Math.random() * 22);
      setBaseColor(core.hslToHex(hue, saturation, lightness));
    });

    $('saveGeneratedBtn').addEventListener('click', function () {
      var name = $('genName').value.trim() ||
        ('Palet ' + core.HARMONY_DEFS[select.value].label + ' ' + $('baseHex').value);
      var result = core.validatePalette({
        name: name,
        colors: state.generated,
        tags: $('genTags').value
      });
      if (!result.valid) {
        toast(result.errors[0]);
        return;
      }
      state.palettes.unshift(result.palette);
      state.selectedId = result.palette.id;
      $('genName').value = '';
      $('genTags').value = '';
      savePalettes();
      renderAll();
      toast('Palet "' + result.palette.name + '" tersimpan ✅');
      $('detailSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    renderGenerator();
  }

  /* ------------------------------------------------------------ */
  /* Koleksi: daftar, cari, filter, urut                           */
  /* ------------------------------------------------------------ */

  function scoreChip(score) {
    var cls = score >= 70 ? 'good' : score >= 45 ? 'mid' : 'bad';
    return '<span class="score-chip ' + cls + '">Skor ' + score + '</span>';
  }

  function renderTagFilter() {
    var select = $('tagFilter');
    var current = select.value;
    var tags = core.collectTags(state.palettes);
    select.innerHTML = '<option value="">Semua tag</option>' + tags.map(function (tag) {
      return '<option value="' + escapeHtml(tag) + '">' + escapeHtml(tag) + '</option>';
    }).join('');
    select.value = tags.indexOf(current) !== -1 ? current : '';
  }

  function renderCollection() {
    renderTagFilter();
    var filtered = core.searchPalettes(state.palettes, {
      query: $('searchInput').value,
      tag: $('tagFilter').value
    });
    var sorted = core.sortPalettes(filtered, $('sortSelect').value);

    $('emptyState').hidden = sorted.length > 0;
    $('paletteGrid').innerHTML = sorted.map(function (palette) {
      var score = core.scorePalette(palette.colors).score;
      var strip = palette.colors.map(function (hex) {
        return '<span style="background:' + hex + '" title="' + hex + '"></span>';
      }).join('');
      var tags = palette.tags.map(function (tag) {
        return '<span class="tag">' + escapeHtml(tag) + '</span>';
      }).join('');
      return '<article class="palette-card' +
        (palette.id === state.selectedId ? ' selected' : '') +
        '" data-select="' + palette.id + '" tabindex="0" role="button" ' +
        'aria-label="Pilih palet ' + escapeHtml(palette.name) + '">' +
        '<div class="palette-strip">' + strip + '</div>' +
        '<h3>' + escapeHtml(palette.name) + '</h3>' +
        '<p class="card-sub">' + palette.colors.length + ' warna · ' +
        palette.colors.join(' ') + '</p>' +
        '<div class="tag-row">' + tags + scoreChip(score) + '</div>' +
        '<div class="card-actions">' +
        '<button type="button" class="btn btn-ghost btn-small" data-edit="' +
        palette.id + '">✏️ Edit</button>' +
        '<button type="button" class="btn btn-ghost btn-small btn-danger" data-delete="' +
        palette.id + '">🗑 Hapus</button>' +
        '</div></article>';
    }).join('');

    $('paletteGrid').querySelectorAll('[data-select]').forEach(function (card) {
      card.addEventListener('click', function () {
        state.selectedId = card.getAttribute('data-select');
        state.lastFix = null;
        savePalettes();
        renderCollection();
        renderDetail();
      });
      card.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          card.click();
        }
      });
    });
    $('paletteGrid').querySelectorAll('[data-edit]').forEach(function (btn) {
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        openForm(btn.getAttribute('data-edit'));
      });
    });
    $('paletteGrid').querySelectorAll('[data-delete]').forEach(function (btn) {
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        deletePalette(btn.getAttribute('data-delete'));
      });
    });
  }

  function deletePalette(id) {
    var palette = state.palettes.find(function (p) { return p.id === id; });
    if (!palette) return;
    var confirmed = window.confirm(
      'Hapus palet "' + palette.name + '"? Tindakan ini tidak bisa dibatalkan.'
    );
    if (!confirmed) return;
    state.palettes = state.palettes.filter(function (p) { return p.id !== id; });
    if (state.selectedId === id) {
      state.selectedId = state.palettes.length ? state.palettes[0].id : null;
    }
    if (state.editingId === id) closeForm();
    savePalettes();
    renderAll();
    toast('Palet "' + palette.name + '" dihapus.');
  }

  /* ------------------------------------------------------------ */
  /* Form tambah / edit                                            */
  /* ------------------------------------------------------------ */

  function colorRowHtml(hex) {
    var normalized = core.normalizeHex(hex) || '#888888';
    return '<div class="color-row">' +
      '<input type="color" class="row-color" value="' + normalized + '">' +
      '<input type="text" class="hex-input" value="' + normalized + '" spellcheck="false">' +
      '<span class="row-preview" style="background:' + normalized + '"></span>' +
      '<button type="button" class="btn btn-ghost btn-small btn-danger row-remove" ' +
      'title="Hapus warna ini">✕</button>' +
      '</div>';
  }

  function bindColorRows() {
    $('colorRows').querySelectorAll('.color-row').forEach(function (row) {
      var picker = row.querySelector('.row-color');
      var hexInput = row.querySelector('.hex-input');
      var preview = row.querySelector('.row-preview');
      picker.addEventListener('input', function () {
        hexInput.value = picker.value.toUpperCase();
        preview.style.background = picker.value;
      });
      hexInput.addEventListener('input', function () {
        var normalized = core.normalizeHex(hexInput.value);
        if (normalized) {
          picker.value = normalized;
          preview.style.background = normalized;
        }
      });
      row.querySelector('.row-remove').addEventListener('click', function () {
        if ($('colorRows').querySelectorAll('.color-row').length <= 2) {
          toast('Palet butuh minimal 2 warna.');
          return;
        }
        row.remove();
      });
    });
  }

  function openForm(editingId) {
    state.editingId = editingId || null;
    var palette = editingId
      ? state.palettes.find(function (p) { return p.id === editingId; })
      : null;
    $('formTitle').textContent = palette ? 'Edit palet' : 'Palet baru';
    $('paletteName').value = palette ? palette.name : '';
    $('paletteTags').value = palette ? palette.tags.join(', ') : '';
    var colors = palette ? palette.colors : ['#1D3557', '#E63946', '#F1FAEE'];
    $('colorRows').innerHTML = colors.map(colorRowHtml).join('');
    bindColorRows();
    $('formError').hidden = true;
    $('paletteForm').hidden = false;
    $('paletteForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('paletteName').focus();
  }

  function closeForm() {
    state.editingId = null;
    $('paletteForm').hidden = true;
  }

  function initForm() {
    $('newPaletteBtn').addEventListener('click', function () { openForm(null); });
    $('cancelFormBtn').addEventListener('click', closeForm);
    $('addColorBtn').addEventListener('click', function () {
      var rows = $('colorRows').querySelectorAll('.color-row');
      if (rows.length >= 8) {
        toast('Palet maksimal 8 warna.');
        return;
      }
      var hue = Math.floor(Math.random() * 360);
      $('colorRows').insertAdjacentHTML(
        'beforeend', colorRowHtml(core.hslToHex(hue, 65, 55))
      );
      bindColorRows();
    });

    $('paletteForm').addEventListener('submit', function (event) {
      event.preventDefault();
      var colors = Array.prototype.map.call(
        $('colorRows').querySelectorAll('.hex-input'),
        function (input) { return input.value; }
      );
      var existing = state.editingId
        ? state.palettes.find(function (p) { return p.id === state.editingId; })
        : null;
      var result = core.validatePalette({
        id: existing ? existing.id : undefined,
        name: $('paletteName').value,
        colors: colors,
        tags: $('paletteTags').value,
        createdAt: existing ? existing.createdAt : undefined,
        updatedAt: new Date().toISOString()
      });
      if (!result.valid) {
        var errorEl = $('formError');
        errorEl.textContent = result.errors.join(' ');
        errorEl.hidden = false;
        return;
      }
      if (existing) {
        state.palettes = state.palettes.map(function (p) {
          return p.id === existing.id ? result.palette : p;
        });
        toast('Palet "' + result.palette.name + '" diperbarui ✅');
      } else {
        state.palettes.unshift(result.palette);
        toast('Palet "' + result.palette.name + '" ditambahkan ✅');
      }
      state.selectedId = result.palette.id;
      closeForm();
      savePalettes();
      renderAll();
    });
  }

  /* ------------------------------------------------------------ */
  /* Impor & contoh                                                */
  /* ------------------------------------------------------------ */

  function initImport() {
    $('importFile').addEventListener('change', function (event) {
      var file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var result = core.importJson(String(reader.result || ''));
        if (!result.valid) {
          toast('Impor ditolak: ' + result.errors[0]);
          return;
        }
        var existingIds = {};
        state.palettes.forEach(function (p) { existingIds[p.id] = true; });
        var added = result.palettes.map(function (palette) {
          if (existingIds[palette.id]) {
            palette = Object.assign({}, palette, {
              id: palette.id + '-' + Math.random().toString(36).slice(2, 7)
            });
          }
          return palette;
        });
        state.palettes = added.concat(state.palettes);
        state.selectedId = added[0].id;
        savePalettes();
        renderAll();
        toast(added.length + ' palet berhasil diimpor ✅');
      };
      reader.onerror = function () { toast('Gagal membaca berkas.'); };
      reader.readAsText(file);
    });

    $('resetSamplesBtn').addEventListener('click', function () {
      var confirmed = window.confirm(
        'Ganti seluruh koleksi dengan 6 palet contoh? Palet buatanmu akan hilang.'
      );
      if (!confirmed) return;
      state.palettes = core.samplePalettes();
      state.selectedId = state.palettes[0].id;
      closeForm();
      savePalettes();
      renderAll();
      toast('Data contoh dimuat ulang.');
    });
  }

  /* ------------------------------------------------------------ */
  /* Analisis palet terpilih                                       */
  /* ------------------------------------------------------------ */

  function renderScore(palette) {
    var result = core.scorePalette(palette.colors);
    $('scoreValue').textContent = String(result.score);
    $('scoreGrade').textContent = result.grade +
      ' · ' + result.aaPassPairs + '/' + result.totalPairs + ' pasangan AA';
    var bars = [
      ['Kontras AA (maks 50)', result.components.contrast, 50],
      ['Keterbedakan ΔE (maks 30)', result.components.distinctness, 30],
      ['Variasi lightness (maks 20)', result.components.lightness, 20]
    ];
    $('scoreBars').innerHTML = bars.map(function (bar) {
      var pct = Math.round(bar[1] / bar[2] * 100);
      return '<div class="score-bar">' +
        '<div class="bar-label"><span>' + bar[0] + '</span><span>' +
        bar[1] + ' poin</span></div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
        '</div>';
    }).join('');
    $('insightList').innerHTML = result.insights.map(function (insight) {
      return '<li>' + escapeHtml(insight) + '</li>';
    }).join('');
  }

  function drawHueWheel(palette) {
    var canvas = $('hueCanvas');
    var ctx = canvas.getContext('2d');
    var size = canvas.width;
    var center = size / 2;
    var radius = center - 14;
    ctx.clearRect(0, 0, size, size);

    for (var angle = 0; angle < 360; angle += 2) {
      var start = (angle - 90) * Math.PI / 180;
      var end = (angle - 88) * Math.PI / 180;
      ctx.beginPath();
      ctx.moveTo(center, center);
      ctx.arc(center, center, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = 'hsl(' + angle + ', 72%, 55%)';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(center, center, radius * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#151a22';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();

    palette.colors.forEach(function (hex, index) {
      var hsl = core.hexToHsl(hex);
      var theta = (hsl.h - 90) * Math.PI / 180;
      var dist = radius * (0.40 + 0.52 * (hsl.s / 100));
      var x = center + Math.cos(theta) * dist;
      var y = center + Math.sin(theta) * dist;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = hex;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = core.bestTextColor(hex);
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(index + 1), x, y);
    });
  }

  function renderMock(palette) {
    var colors = palette.colors;
    function pick(i) { return colors[i % colors.length]; }
    var sorted = colors.slice().sort(function (a, b) {
      return core.hexToHsl(a).l - core.hexToHsl(b).l;
    });
    var darkest = sorted[0];
    var lightest = sorted[sorted.length - 1];
    var accent = pick(1);
    $('mockPreview').innerHTML =
      '<div class="mock">' +
      '<div class="mock-nav" style="background:' + darkest + ';color:' +
      core.bestTextColor(darkest) + '"><span>● ' + escapeHtml(palette.name) +
      '</span><span class="mock-badge" style="background:' + accent + ';color:' +
      core.bestTextColor(accent) + '">Baru</span></div>' +
      '<div class="mock-body" style="background:' + lightest + ';color:' +
      core.bestTextColor(lightest) + '">' +
      '<h4>Judul yang terbaca jelas</h4>' +
      '<p>Teks isi memakai warna paling terang sebagai latar dan pasangan ' +
      'berkontras tertinggi sebagai tinta, persis seperti UI sungguhan.</p>' +
      '<button type="button" class="mock-btn" style="background:' + accent +
      ';color:' + core.bestTextColor(accent) + '">Tombol utama</button>' +
      '<button type="button" class="mock-btn" style="background:' + pick(2) +
      ';color:' + core.bestTextColor(pick(2)) + '">Kedua</button>' +
      '</div></div>';
  }

  function badgeHtml(grade) {
    var cls = grade.label === 'AAA' ? 'badge-aaa'
      : grade.label === 'AA' ? 'badge-aa'
      : grade.label === 'AA Besar' ? 'badge-large'
      : 'badge-fail';
    return '<span class="badge ' + cls + '">' + grade.label + '</span>';
  }

  function renderMatrix(palette) {
    var head = '<tr><th>Teks \\ Latar</th>' + palette.colors.map(function (hex) {
      return '<th><span class="cell-chip" style="background:' + hex + '"></span>' +
        hex + '</th>';
    }).join('') + '</tr>';
    var rows = palette.colors.map(function (fg) {
      var cells = palette.colors.map(function (bg) {
        var ratio = core.contrastRatio(fg, bg);
        var grade = core.contrastGrade(ratio);
        return '<td style="background:' + bg + ';color:' + fg + '">' +
          '<span class="ratio">' + ratio.toFixed(2) + '</span><br>' +
          badgeHtml(grade) + '</td>';
      }).join('');
      return '<tr><th><span class="cell-chip" style="background:' + fg +
        '"></span>' + fg + '</th>' + cells + '</tr>';
    }).join('');
    $('contrastMatrix').innerHTML =
      '<table class="matrix"><thead>' + head + '</thead><tbody>' + rows +
      '</tbody></table>';
  }

  function renderBlind(palette) {
    var rows = [{
      label: 'Penglihatan normal',
      note: 'Warna asli palet.',
      colors: palette.colors
    }].concat(core.COLOR_BLIND_TYPES.map(function (type) {
      return {
        label: type.label,
        note: type.note,
        colors: core.simulatePalette(palette.colors, type.id)
      };
    }));
    $('blindPreview').innerHTML = rows.map(function (row) {
      var strip = row.colors.map(function (hex) {
        return '<span style="background:' + hex + ';color:' +
          core.bestTextColor(hex) + '">' + hex + '</span>';
      }).join('');
      return '<div class="blind-row">' +
        '<div class="blind-label"><strong>' + escapeHtml(row.label) +
        '</strong><span>' + escapeHtml(row.note) + '</span></div>' +
        '<div class="blind-strip">' + strip + '</div></div>';
    }).join('');
  }

  function fillFixSelects(palette) {
    var options = palette.colors.map(function (hex, index) {
      return '<option value="' + index + '">#' + (index + 1) + ' ' + hex + '</option>';
    }).join('');
    var fgValue = $('fixFgSelect').value;
    var bgValue = $('fixBgSelect').value;
    $('fixFgSelect').innerHTML = options;
    $('fixBgSelect').innerHTML = options;
    $('fixFgSelect').value =
      Number(fgValue) < palette.colors.length && fgValue !== '' ? fgValue : '0';
    $('fixBgSelect').value =
      Number(bgValue) < palette.colors.length && bgValue !== ''
        ? bgValue
        : String(palette.colors.length - 1);
  }

  function renderFixResult(palette) {
    var container = $('fixResult');
    if (!state.lastFix) {
      container.innerHTML = '';
      return;
    }
    var fix = state.lastFix;
    if (!fix.result) {
      container.innerHTML = '<div class="fix-impossible">' +
        'Target ' + fix.target + ':1 <strong>mustahil</strong> dicapai dari ' +
        'hue/saturasi ' + fix.fg + ' di atas ' + fix.bg +
        ' — bahkan hitam/putih pun tidak sampai. Ganti warna latar atau ' +
        'turunkan target.</div>';
      return;
    }
    var result = fix.result;
    container.innerHTML =
      '<div class="fix-result">' +
      '<div class="fix-swatch" style="background:' + fix.fg + ';color:' +
      core.bestTextColor(fix.fg) + '">' + fix.fg + '</div>' +
      '<span class="fix-arrow">→</span>' +
      '<div class="fix-swatch" style="background:' + result.hex + ';color:' +
      core.bestTextColor(result.hex) + '">' + result.hex + '</div>' +
      '<div class="fix-text">' +
      (result.changed
        ? 'Geser lightness ke <strong>' + result.lightness + '%</strong> ' +
          '(hue &amp; saturasi tetap) untuk rasio <strong>' + result.ratio +
          ':1</strong> di atas ' + fix.bg + '.'
        : '<strong>Sudah lolos!</strong> Rasio saat ini ' + result.ratio +
          ':1 di atas ' + fix.bg + ', tidak perlu diubah.') +
      '</div>' +
      (result.changed
        ? '<button type="button" class="btn btn-primary" id="applyFixBtn">' +
          'Terapkan ke palet</button>'
        : '') +
      '</div>';
    var applyBtn = $('applyFixBtn');
    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        var colors = palette.colors.slice();
        if (colors.indexOf(result.hex) !== -1) {
          toast('Warna hasil sudah ada di palet (duplikat).');
          return;
        }
        colors[fix.fgIndex] = result.hex;
        var updated = core.validatePalette({
          id: palette.id,
          name: palette.name,
          colors: colors,
          tags: palette.tags,
          createdAt: palette.createdAt,
          updatedAt: new Date().toISOString()
        });
        if (!updated.valid) {
          toast(updated.errors[0]);
          return;
        }
        state.palettes = state.palettes.map(function (p) {
          return p.id === palette.id ? updated.palette : p;
        });
        state.lastFix = null;
        savePalettes();
        renderAll();
        toast('Warna #' + (fix.fgIndex + 1) + ' diganti jadi ' + result.hex + ' ✅');
      });
    }
  }

  function initFix() {
    $('fixBtn').addEventListener('click', function () {
      var palette = selectedPalette();
      if (!palette) return;
      var fgIndex = Number($('fixFgSelect').value);
      var bgIndex = Number($('fixBgSelect').value);
      var target = Number($('fixTargetSelect').value);
      state.lastFix = {
        fgIndex: fgIndex,
        fg: palette.colors[fgIndex],
        bg: palette.colors[bgIndex],
        target: target,
        result: core.fixContrast(
          palette.colors[fgIndex], palette.colors[bgIndex], target
        )
      };
      renderFixResult(palette);
    });
  }

  /* ------------------------------------------------------------ */
  /* Ekspor                                                        */
  /* ------------------------------------------------------------ */

  var EXPORT_DEFS = {
    css: {
      filename: function (p) { return core.slugify(p.name) + '.css'; },
      mime: 'text/css;charset=utf-8',
      build: function (p) { return core.exportCssVariables(p); }
    },
    tailwind: {
      filename: function (p) { return core.slugify(p.name) + '.tailwind.js'; },
      mime: 'text/javascript;charset=utf-8',
      build: function (p) { return core.exportTailwind(p); }
    },
    json: {
      filename: function (p) { return core.slugify(p.name) + '.json'; },
      mime: 'application/json;charset=utf-8',
      build: function (p) { return core.exportJson(p); }
    },
    csv: {
      filename: function (p) { return core.slugify(p.name) + '.csv'; },
      mime: 'text/csv;charset=utf-8',
      build: function (p) { return core.exportCsv(p); }
    }
  };

  function renderExport() {
    var palette = selectedPalette();
    document.querySelectorAll('[data-export]').forEach(function (btn) {
      btn.setAttribute('aria-pressed',
        String(btn.getAttribute('data-export') === state.exportFormat));
    });
    if (!palette || !state.exportFormat) {
      $('exportOutput').value = '';
      return;
    }
    $('exportOutput').value = EXPORT_DEFS[state.exportFormat].build(palette) || '';
  }

  function initExport() {
    document.querySelectorAll('[data-export]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.exportFormat = btn.getAttribute('data-export');
        renderExport();
      });
    });
    $('copyExportBtn').addEventListener('click', function () {
      var text = $('exportOutput').value;
      if (!text) {
        toast('Pilih format ekspor dulu.');
        return;
      }
      copyText(text, 'Hasil ekspor disalin 📋');
    });
    $('downloadExportBtn').addEventListener('click', function () {
      var palette = selectedPalette();
      var text = $('exportOutput').value;
      if (!palette || !state.exportFormat || !text) {
        toast('Pilih format ekspor dulu.');
        return;
      }
      var def = EXPORT_DEFS[state.exportFormat];
      download(def.filename(palette), text, def.mime);
      toast('Berkas ' + def.filename(palette) + ' diunduh ⬇');
    });
  }

  /* ------------------------------------------------------------ */
  /* Render keseluruhan & inisialisasi                             */
  /* ------------------------------------------------------------ */

  function renderDetail() {
    var palette = selectedPalette();
    $('detailEmpty').hidden = Boolean(palette);
    $('detailBody').hidden = !palette;
    $('detailTitle').textContent = palette
      ? '3 · Analisis: ' + palette.name
      : '3 · Analisis Palet';
    $('detailMeta').textContent = palette
      ? palette.colors.length + ' warna · tag: ' +
        (palette.tags.join(', ') || '—')
      : '';
    if (!palette) return;
    $('detailSwatches').innerHTML = palette.colors.map(swatchHtml).join('');
    bindCopySwatches($('detailSwatches'));
    renderScore(palette);
    drawHueWheel(palette);
    renderMock(palette);
    renderMatrix(palette);
    renderBlind(palette);
    fillFixSelects(palette);
    renderFixResult(palette);
    renderExport();
  }

  function renderAll() {
    renderStats();
    renderCollection();
    renderDetail();
  }

  function init() {
    loadPalettes();
    initGenerator();
    initForm();
    initImport();
    initFix();
    initExport();
    $('searchInput').addEventListener('input', renderCollection);
    $('tagFilter').addEventListener('change', renderCollection);
    $('sortSelect').addEventListener('change', renderCollection);
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
