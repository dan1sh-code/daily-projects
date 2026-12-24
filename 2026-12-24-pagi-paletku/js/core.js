/*
 * PaletKu — core.js
 * Logika murni lab palet warna & aksesibilitas. Tanpa dependensi, tanpa DOM,
 * tanpa jaringan. Bisa dipakai di browser (window.PaletKuCore) dan di Node
 * (module.exports) sehingga seluruh rumus dapat diuji dengan node --test.
 *
 * Standar yang dipakai:
 * - WCAG 2.x untuk luminansi relatif & rasio kontras (sRGB, gamma piecewise).
 * - CIE XYZ -> CIELAB dengan white point D65 (Xn=95.047, Yn=100, Zn=108.883).
 * - Delta E CIE76 (jarak Euclidean di Lab) dan CIEDE2000 (Sharma et al.).
 * - Simulasi buta warna: matriks Machado, Oliveira & Fernandes (2009)
 *   severity 1.0 untuk protanopia/deuteranopia/tritanopia; achromatopsia
 *   memakai bobot luminansi Rec.601 (0.299, 0.587, 0.114).
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Utilitas dasar                                                      */
  /* ------------------------------------------------------------------ */

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round(value, digits) {
    var factor = Math.pow(10, digits || 0);
    return Math.round(value * factor) / factor;
  }

  function normalizeHue(hue) {
    var h = Number(hue) % 360;
    return h < 0 ? h + 360 : h;
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'palet';
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  /* ------------------------------------------------------------------ */
  /* Konversi warna: hex <-> RGB <-> HSL                                 */
  /* ------------------------------------------------------------------ */

  var HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

  function isValidHex(value) {
    return typeof value === 'string' && HEX_RE.test(value.trim());
  }

  /** '#rgb' / 'rrggbb' / '#RRGGBB' -> {r,g,b} 0-255, atau null. */
  function hexToRgb(hex) {
    if (!isValidHex(hex)) return null;
    var body = hex.trim().replace(/^#/, '');
    if (body.length === 3) {
      body = body.split('').map(function (ch) { return ch + ch; }).join('');
    }
    return {
      r: parseInt(body.slice(0, 2), 16),
      g: parseInt(body.slice(2, 4), 16),
      b: parseInt(body.slice(4, 6), 16)
    };
  }

  function channelToHex(value) {
    var n = clamp(Math.round(Number(value) || 0), 0, 255);
    return n.toString(16).padStart(2, '0').toUpperCase();
  }

  /** rgbToHex(255,0,0) atau rgbToHex({r,g,b}) -> '#FF0000'. */
  function rgbToHex(r, g, b) {
    var rgb = isPlainObject(r) ? r : { r: r, g: g, b: b };
    return '#' + channelToHex(rgb.r) + channelToHex(rgb.g) + channelToHex(rgb.b);
  }

  /** Normalisasi hex apa pun yang valid menjadi '#RRGGBB', selain itu null. */
  function normalizeHex(hex) {
    var rgb = hexToRgb(hex);
    return rgb ? rgbToHex(rgb) : null;
  }

  /** {r,g,b} 0-255 -> {h:0-360, s:0-100, l:0-100}. */
  function rgbToHsl(r, g, b) {
    var rgb = isPlainObject(r) ? r : { r: r, g: g, b: b };
    var rn = clamp(rgb.r, 0, 255) / 255;
    var gn = clamp(rgb.g, 0, 255) / 255;
    var bn = clamp(rgb.b, 0, 255) / 255;
    var max = Math.max(rn, gn, bn);
    var min = Math.min(rn, gn, bn);
    var lightness = (max + min) / 2;
    var hue = 0;
    var saturation = 0;
    if (max !== min) {
      var delta = max - min;
      saturation = lightness > 0.5
        ? delta / (2 - max - min)
        : delta / (max + min);
      if (max === rn) hue = ((gn - bn) / delta) % 6;
      else if (max === gn) hue = (bn - rn) / delta + 2;
      else hue = (rn - gn) / delta + 4;
      hue *= 60;
    }
    return {
      h: round(normalizeHue(hue), 2),
      s: round(saturation * 100, 2),
      l: round(lightness * 100, 2)
    };
  }

  function hueToChannel(p, q, t) {
    var tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  }

  /** hslToRgb(h,s,l) atau hslToRgb({h,s,l}); s & l dalam persen 0-100. */
  function hslToRgb(h, s, l) {
    var hsl = isPlainObject(h) ? h : { h: h, s: s, l: l };
    var hn = normalizeHue(hsl.h) / 360;
    var sn = clamp(Number(hsl.s) || 0, 0, 100) / 100;
    var ln = clamp(Number(hsl.l) || 0, 0, 100) / 100;
    if (sn === 0) {
      var gray = Math.round(ln * 255);
      return { r: gray, g: gray, b: gray };
    }
    var q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    var p = 2 * ln - q;
    return {
      r: Math.round(hueToChannel(p, q, hn + 1 / 3) * 255),
      g: Math.round(hueToChannel(p, q, hn) * 255),
      b: Math.round(hueToChannel(p, q, hn - 1 / 3) * 255)
    };
  }

  function hslToHex(h, s, l) {
    return rgbToHex(hslToRgb(h, s, l));
  }

  function hexToHsl(hex) {
    var rgb = hexToRgb(hex);
    return rgb ? rgbToHsl(rgb) : null;
  }

  /* ------------------------------------------------------------------ */
  /* Format & parsing fleksibel                                          */
  /* ------------------------------------------------------------------ */

  function formatHex(color) {
    var parsed = parseColor(color);
    return parsed ? parsed.hex : null;
  }

  function formatRgb(color) {
    var parsed = parseColor(color);
    if (!parsed) return null;
    return 'rgb(' + parsed.r + ', ' + parsed.g + ', ' + parsed.b + ')';
  }

  function formatHsl(color) {
    var parsed = parseColor(color);
    if (!parsed) return null;
    var hsl = parsed.hsl;
    return 'hsl(' + Math.round(hsl.h) + ', ' + Math.round(hsl.s) + '%, ' +
      Math.round(hsl.l) + '%)';
  }

  /**
   * Terima '#rgb', '#rrggbb', 'rrggbb', 'rgb(r, g, b)', 'rgba(...)',
   * 'hsl(h, s%, l%)', {r,g,b} atau {h,s,l}.
   * Mengembalikan {r,g,b,hex,hsl} atau null bila tidak dikenali.
   */
  function parseColor(input) {
    var rgb = null;
    if (input === null || input === undefined) return null;

    if (isPlainObject(input)) {
      if ('r' in input && 'g' in input && 'b' in input) {
        rgb = {
          r: clamp(Math.round(Number(input.r)), 0, 255),
          g: clamp(Math.round(Number(input.g)), 0, 255),
          b: clamp(Math.round(Number(input.b)), 0, 255)
        };
        if ([rgb.r, rgb.g, rgb.b].some(function (v) { return Number.isNaN(v); })) {
          return null;
        }
      } else if ('h' in input && 's' in input && 'l' in input) {
        rgb = hslToRgb(input);
      } else {
        return null;
      }
    } else if (typeof input === 'string') {
      var text = input.trim().toLowerCase();
      if (isValidHex(text)) {
        rgb = hexToRgb(text);
      } else {
        var rgbMatch = text.match(
          /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/
        );
        var hslMatch = text.match(
          /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[, ]\s*(\d+(?:\.\d+)?)%\s*[, ]\s*(\d+(?:\.\d+)?)%(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/
        );
        if (rgbMatch) {
          var parts = rgbMatch.slice(1, 4).map(Number);
          if (parts.some(function (v) { return v > 255; })) return null;
          rgb = { r: parts[0], g: parts[1], b: parts[2] };
        } else if (hslMatch) {
          rgb = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
        } else {
          return null;
        }
      }
    } else {
      return null;
    }

    return {
      r: rgb.r,
      g: rgb.g,
      b: rgb.b,
      hex: rgbToHex(rgb),
      hsl: rgbToHsl(rgb)
    };
  }

  /* ------------------------------------------------------------------ */
  /* XYZ & CIELAB (D65)                                                  */
  /* ------------------------------------------------------------------ */

  function srgbToLinear(channel) {
    var c = clamp(channel, 0, 255) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  /** {r,g,b} sRGB -> CIE XYZ (skala 0-100, illuminant D65). */
  function rgbToXyz(r, g, b) {
    var rgb = isPlainObject(r) ? r : { r: r, g: g, b: b };
    var rn = srgbToLinear(rgb.r);
    var gn = srgbToLinear(rgb.g);
    var bn = srgbToLinear(rgb.b);
    return {
      x: round((rn * 0.4124 + gn * 0.3576 + bn * 0.1805) * 100, 4),
      y: round((rn * 0.2126 + gn * 0.7152 + bn * 0.0722) * 100, 4),
      z: round((rn * 0.0193 + gn * 0.1192 + bn * 0.9505) * 100, 4)
    };
  }

  var D65 = { x: 95.047, y: 100, z: 108.883 };

  function labPivot(t) {
    return t > Math.pow(6 / 29, 3)
      ? Math.cbrt(t)
      : t / (3 * Math.pow(6 / 29, 2)) + 4 / 29;
  }

  /** CIE XYZ (0-100) -> CIELAB {l:0-100, a, b}. */
  function xyzToLab(x, y, z) {
    var xyz = isPlainObject(x) ? x : { x: x, y: y, z: z };
    var fx = labPivot(xyz.x / D65.x);
    var fy = labPivot(xyz.y / D65.y);
    var fz = labPivot(xyz.z / D65.z);
    return {
      l: round(116 * fy - 16, 4),
      a: round(500 * (fx - fy), 4),
      b: round(200 * (fy - fz), 4)
    };
  }

  function rgbToLab(r, g, b) {
    return xyzToLab(rgbToXyz(r, g, b));
  }

  function hexToLab(hex) {
    var rgb = hexToRgb(hex);
    return rgb ? rgbToLab(rgb) : null;
  }

  function toLab(color) {
    if (isPlainObject(color) && 'l' in color && 'a' in color && 'b' in color &&
        !('r' in color)) {
      return { l: Number(color.l), a: Number(color.a), b: Number(color.b) };
    }
    var parsed = parseColor(color);
    return parsed ? rgbToLab(parsed) : null;
  }

  /* ------------------------------------------------------------------ */
  /* WCAG: luminansi relatif, rasio kontras, grade                       */
  /* ------------------------------------------------------------------ */

  /**
   * Luminansi relatif WCAG 2.x: linearisasi sRGB lalu
   * L = 0.2126*R + 0.7152*G + 0.0722*B. Hasil 0 (hitam) s.d. 1 (putih).
   */
  function relativeLuminance(color) {
    var parsed = parseColor(color);
    if (!parsed) return null;
    return 0.2126 * srgbToLinear(parsed.r) +
      0.7152 * srgbToLinear(parsed.g) +
      0.0722 * srgbToLinear(parsed.b);
  }

  /** Rasio kontras WCAG 1-21 antara dua warna (urutan tidak penting). */
  function contrastRatio(colorA, colorB) {
    var lumA = relativeLuminance(colorA);
    var lumB = relativeLuminance(colorB);
    if (lumA === null || lumB === null) return null;
    var lighter = Math.max(lumA, lumB);
    var darker = Math.min(lumA, lumB);
    return round((lighter + 0.05) / (darker + 0.05), 4);
  }

  /**
   * Grade WCAG dari sebuah rasio:
   * AA normal >= 4.5, AA besar >= 3, AAA normal >= 7, AAA besar >= 4.5.
   */
  function contrastGrade(ratio) {
    var value = Number(ratio);
    if (!Number.isFinite(value)) return null;
    var aaNormal = value >= 4.5;
    var aaLarge = value >= 3;
    var aaaNormal = value >= 7;
    var aaaLarge = value >= 4.5;
    var label = aaaNormal ? 'AAA' : aaNormal ? 'AA' : aaLarge ? 'AA Besar' : 'Gagal';
    return {
      ratio: round(value, 2),
      aaNormal: aaNormal,
      aaLarge: aaLarge,
      aaaNormal: aaaNormal,
      aaaLarge: aaaLarge,
      label: label
    };
  }

  /** Warna teks hitam/putih yang kontrasnya lebih tinggi di atas latar. */
  function bestTextColor(background) {
    var withBlack = contrastRatio('#000000', background);
    var withWhite = contrastRatio('#FFFFFF', background);
    if (withBlack === null) return null;
    return withBlack >= withWhite ? '#000000' : '#FFFFFF';
  }

  /* ------------------------------------------------------------------ */
  /* Delta E CIE76 & CIEDE2000                                           */
  /* ------------------------------------------------------------------ */

  /** Jarak Euclidean di ruang CIELAB. 0 = identik. */
  function deltaE76(colorA, colorB) {
    var labA = toLab(colorA);
    var labB = toLab(colorB);
    if (!labA || !labB) return null;
    return round(Math.sqrt(
      Math.pow(labA.l - labB.l, 2) +
      Math.pow(labA.a - labB.a, 2) +
      Math.pow(labA.b - labB.b, 2)
    ), 4);
  }

  /**
   * CIEDE2000 sesuai formulasi Sharma, Wu & Dalal (2005).
   * Lebih akurat secara perseptual daripada CIE76, terutama di biru.
   */
  function deltaE2000(colorA, colorB) {
    var lab1 = toLab(colorA);
    var lab2 = toLab(colorB);
    if (!lab1 || !lab2) return null;

    var avgL = (lab1.l + lab2.l) / 2;
    var c1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b);
    var c2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
    var avgC = (c1 + c2) / 2;
    var avgC7 = Math.pow(avgC, 7);
    var g = 0.5 * (1 - Math.sqrt(avgC7 / (avgC7 + Math.pow(25, 7))));

    var a1p = lab1.a * (1 + g);
    var a2p = lab2.a * (1 + g);
    var c1p = Math.sqrt(a1p * a1p + lab1.b * lab1.b);
    var c2p = Math.sqrt(a2p * a2p + lab2.b * lab2.b);

    function hueAngle(ap, b) {
      if (ap === 0 && b === 0) return 0;
      var angle = Math.atan2(b, ap) * 180 / Math.PI;
      return angle < 0 ? angle + 360 : angle;
    }
    var h1p = hueAngle(a1p, lab1.b);
    var h2p = hueAngle(a2p, lab2.b);

    var dLp = lab2.l - lab1.l;
    var dCp = c2p - c1p;
    var dhp;
    if (c1p * c2p === 0) dhp = 0;
    else if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
    else if (h2p - h1p > 180) dhp = h2p - h1p - 360;
    else dhp = h2p - h1p + 360;
    var dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin(dhp * Math.PI / 360);

    var avgLp = avgL;
    var avgCp = (c1p + c2p) / 2;
    var avgHp;
    if (c1p * c2p === 0) avgHp = h1p + h2p;
    else if (Math.abs(h1p - h2p) <= 180) avgHp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) avgHp = (h1p + h2p + 360) / 2;
    else avgHp = (h1p + h2p - 360) / 2;

    var t = 1
      - 0.17 * Math.cos((avgHp - 30) * Math.PI / 180)
      + 0.24 * Math.cos(2 * avgHp * Math.PI / 180)
      + 0.32 * Math.cos((3 * avgHp + 6) * Math.PI / 180)
      - 0.20 * Math.cos((4 * avgHp - 63) * Math.PI / 180);
    var dTheta = 30 * Math.exp(-Math.pow((avgHp - 275) / 25, 2));
    var avgCp7 = Math.pow(avgCp, 7);
    var rc = 2 * Math.sqrt(avgCp7 / (avgCp7 + Math.pow(25, 7)));
    var sl = 1 + (0.015 * Math.pow(avgLp - 50, 2)) /
      Math.sqrt(20 + Math.pow(avgLp - 50, 2));
    var sc = 1 + 0.045 * avgCp;
    var sh = 1 + 0.015 * avgCp * t;
    var rt = -Math.sin(2 * dTheta * Math.PI / 180) * rc;

    var termL = dLp / sl;
    var termC = dCp / sc;
    var termH = dHp / sh;
    return round(Math.sqrt(
      termL * termL + termC * termC + termH * termH + rt * termC * termH
    ), 4);
  }

  /* ------------------------------------------------------------------ */
  /* Harmony generator                                                   */
  /* ------------------------------------------------------------------ */

  /*
   * Setiap harmony menghasilkan tepat 5 warna. Entri berupa
   * [offsetHue, deltaLightness, deltaSaturation] relatif terhadap warna
   * dasar, kecuali monochromatic yang memakai lightness absolut agar
   * tangga terang-gelapnya selalu terbaca.
   */
  var HARMONY_DEFS = {
    complementary: {
      label: 'Komplementer',
      description: 'Warna dasar + lawan 180° di roda hue; kontras paling berani.',
      steps: [[0, 0, 0], [180, 0, 0], [0, 22, -8], [180, -16, 0], [0, -20, 6]]
    },
    analogous: {
      label: 'Analog',
      description: 'Hue bertetangga ±20-40°; harmonis dan tenang seperti alam.',
      steps: [[-40, 6, 0], [-20, 0, 0], [0, 0, 0], [20, -4, 0], [40, 10, -6]]
    },
    triadic: {
      label: 'Triadik',
      description: 'Tiga hue berjarak 120°; seimbang tapi tetap hidup.',
      steps: [[0, 0, 0], [120, 0, 0], [240, 0, 0], [0, 24, -10], [120, -16, 4]]
    },
    'split-complementary': {
      label: 'Split-Komplementer',
      description: 'Dasar + dua tetangga lawannya (150° & 210°); kontras lembut.',
      steps: [[0, 0, 0], [150, 0, 0], [210, 0, 0], [0, 24, -10], [150, -16, 4]]
    },
    tetradic: {
      label: 'Tetradik / Persegi',
      description: 'Empat hue berjarak 90° (persegi); kaya, perlu satu dominan.',
      steps: [[0, 0, 0], [90, 0, 0], [180, 0, 0], [270, 0, 0], [0, 26, -12]]
    },
    monochromatic: {
      label: 'Monokromatik',
      description: 'Satu hue, tangga lightness; elegan dan aman untuk UI.',
      steps: null,
      lightness: [88, 68, 50, 32, 16]
    }
  };

  var HARMONY_TYPES = Object.keys(HARMONY_DEFS);

  function generateHarmony(baseColor, type) {
    var parsed = parseColor(baseColor);
    var def = HARMONY_DEFS[type];
    if (!parsed || !def) return null;
    var base = parsed.hsl;
    if (type === 'monochromatic') {
      var sat = Math.max(base.s, 18);
      return def.lightness.map(function (lightness) {
        return hslToHex(base.h, sat, lightness);
      });
    }
    return def.steps.map(function (step) {
      return hslToHex(
        base.h + step[0],
        clamp(base.s + step[2], 4, 100),
        clamp(base.l + step[1], 6, 94)
      );
    });
  }

  function allHarmonies(baseColor) {
    var result = {};
    HARMONY_TYPES.forEach(function (type) {
      result[type] = generateHarmony(baseColor, type);
    });
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Simulasi buta warna (Machado et al. 2009, severity 1.0)             */
  /* ------------------------------------------------------------------ */

  var COLOR_BLIND_MATRICES = {
    protanopia: [
      [0.567, 0.433, 0],
      [0.558, 0.442, 0],
      [0, 0.242, 0.758]
    ],
    deuteranopia: [
      [0.625, 0.375, 0],
      [0.700, 0.300, 0],
      [0, 0.300, 0.700]
    ],
    tritanopia: [
      [0.950, 0.050, 0],
      [0, 0.433, 0.567],
      [0, 0.475, 0.525]
    ],
    achromatopsia: [
      [0.299, 0.587, 0.114],
      [0.299, 0.587, 0.114],
      [0.299, 0.587, 0.114]
    ]
  };

  var COLOR_BLIND_TYPES = [
    { id: 'protanopia', label: 'Protanopia', note: 'Tanpa kerucut L — merah tampak gelap kecoklatan.' },
    { id: 'deuteranopia', label: 'Deuteranopia', note: 'Tanpa kerucut M — merah & hijau sulit dibedakan.' },
    { id: 'tritanopia', label: 'Tritanopia', note: 'Tanpa kerucut S — biru & hijau tertukar.' },
    { id: 'achromatopsia', label: 'Achromatopsia', note: 'Buta warna total — hanya terang-gelap.' }
  ];

  function simulateColorBlindness(color, type) {
    var parsed = parseColor(color);
    var matrix = COLOR_BLIND_MATRICES[type];
    if (!parsed || !matrix) return null;
    function apply(row) {
      return clamp(Math.round(
        row[0] * parsed.r + row[1] * parsed.g + row[2] * parsed.b
      ), 0, 255);
    }
    return rgbToHex(apply(matrix[0]), apply(matrix[1]), apply(matrix[2]));
  }

  function simulatePalette(colors, type) {
    if (!Array.isArray(colors)) return null;
    return colors.map(function (color) {
      return simulateColorBlindness(color, type);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Perbaikan aksesibilitas                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Cari variasi lightness terdekat dari warna teks (hue & saturation
   * dipertahankan) yang mencapai target rasio kontras terhadap latar.
   * Mengembalikan {hex, ratio, lightness, changed} atau null bila target
   * mustahil dicapai dari hue/saturation tersebut (mis. target 7 di atas
   * abu-abu menengah — hitam & putih pun tidak sampai).
   */
  function fixContrast(foreground, background, target) {
    var fg = parseColor(foreground);
    var bg = parseColor(background);
    var goal = Number(target) || 4.5;
    if (!fg || !bg || goal <= 1) return null;

    var currentRatio = contrastRatio(fg.hex, bg.hex);
    if (currentRatio >= goal) {
      return {
        hex: fg.hex,
        ratio: round(currentRatio, 2),
        lightness: round(fg.hsl.l, 1),
        changed: false
      };
    }

    var best = null;
    for (var l = 0; l <= 100.001; l += 0.5) {
      var candidate = hslToHex(fg.hsl.h, fg.hsl.s, l);
      var ratio = contrastRatio(candidate, bg.hex);
      if (ratio >= goal) {
        var distance = Math.abs(l - fg.hsl.l);
        if (!best || distance < best.distance) {
          best = {
            hex: candidate,
            ratio: round(ratio, 2),
            lightness: round(l, 1),
            changed: candidate !== fg.hex,
            distance: distance
          };
        }
      }
    }
    if (!best) return null;
    delete best.distance;
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* Skor palet & insight                                                */
  /* ------------------------------------------------------------------ */

  function pairStats(colors) {
    var pairs = [];
    for (var i = 0; i < colors.length; i++) {
      for (var j = i + 1; j < colors.length; j++) {
        pairs.push({
          a: colors[i],
          b: colors[j],
          indexA: i,
          indexB: j,
          ratio: contrastRatio(colors[i], colors[j]),
          deltaE: deltaE2000(colors[i], colors[j])
        });
      }
    }
    return pairs;
  }

  /**
   * Skor 0-100 dari tiga komponen:
   * - 50 poin: proporsi pasangan warna yang lolos AA normal (>= 4.5).
   * - 30 poin: keterbedakan perseptual (Delta E CIEDE2000 minimum &
   *   rata-rata; min >= 25 dan rata-rata >= 40 dianggap penuh).
   * - 20 poin: variasi lightness (rentang >= 70 poin penuh) agar palet
   *   punya hierarki terang-gelap.
   */
  function scorePalette(colors) {
    var valid = (Array.isArray(colors) ? colors : [])
      .map(normalizeHex)
      .filter(Boolean);
    if (valid.length < 2) {
      return {
        score: 0,
        grade: 'Kurang',
        totalPairs: 0,
        aaPassPairs: 0,
        aaPassRatio: 0,
        minDeltaE: 0,
        avgDeltaE: 0,
        lightnessRange: 0,
        insights: ['Palet butuh minimal 2 warna valid untuk dinilai.']
      };
    }

    var pairs = pairStats(valid);
    var aaPass = pairs.filter(function (p) { return p.ratio >= 4.5; }).length;
    var aaRatio = aaPass / pairs.length;
    var deltaEs = pairs.map(function (p) { return p.deltaE; });
    var minDeltaE = Math.min.apply(null, deltaEs);
    var avgDeltaE = deltaEs.reduce(function (sum, v) { return sum + v; }, 0) /
      deltaEs.length;
    var lightnesses = valid.map(function (hex) { return hexToHsl(hex).l; });
    var lightnessRange = Math.max.apply(null, lightnesses) -
      Math.min.apply(null, lightnesses);

    var contrastPoints = 50 * aaRatio;
    var distinctPoints = 30 * (
      0.6 * clamp(minDeltaE / 25, 0, 1) + 0.4 * clamp(avgDeltaE / 40, 0, 1)
    );
    var lightnessPoints = 20 * clamp(lightnessRange / 70, 0, 1);
    var score = Math.round(contrastPoints + distinctPoints + lightnessPoints);

    var grade = score >= 85 ? 'Sangat Baik'
      : score >= 70 ? 'Baik'
      : score >= 50 ? 'Cukup'
      : score >= 30 ? 'Perlu Perbaikan'
      : 'Kurang';

    var insights = [];
    if (aaRatio >= 0.6) {
      insights.push(aaPass + ' dari ' + pairs.length +
        ' pasangan lolos AA normal — fleksibel untuk teks di atas warna lain.');
    } else if (aaPass > 0) {
      insights.push('Hanya ' + aaPass + ' dari ' + pairs.length +
        ' pasangan lolos AA normal; pakai pasangan terkuat untuk teks penting.');
    } else {
      insights.push('Tidak ada pasangan yang lolos AA normal (4.5:1) — ' +
        'tambahkan warna sangat terang atau sangat gelap untuk teks.');
    }
    if (minDeltaE < 8) {
      insights.push('Ada dua warna yang nyaris sama (ΔE minimum ' +
        round(minDeltaE, 1) + ') — pertimbangkan mengganti salah satunya.');
    } else if (minDeltaE >= 20) {
      insights.push('Semua warna mudah dibedakan (ΔE minimum ' +
        round(minDeltaE, 1) + '), termasuk untuk penanda status.');
    }
    if (lightnessRange < 30) {
      insights.push('Rentang terang-gelap sempit (' + Math.round(lightnessRange) +
        ') — hierarki visual akan terasa datar.');
    } else if (lightnessRange >= 65) {
      insights.push('Hierarki terang-gelap kuat (rentang lightness ' +
        Math.round(lightnessRange) + ') — enak untuk latar, permukaan, dan teks.');
    }
    var simulated = simulatePalette(valid, 'deuteranopia');
    var simPairs = pairStats(simulated);
    var simMin = Math.min.apply(null, simPairs.map(function (p) { return p.deltaE; }));
    if (simMin < 6) {
      insights.push('Di simulasi deuteranopia ada warna yang menyatu (ΔE ' +
        round(simMin, 1) + ') — jangan andalkan warna saja, tambah ikon/label.');
    }

    return {
      score: score,
      grade: grade,
      totalPairs: pairs.length,
      aaPassPairs: aaPass,
      aaPassRatio: round(aaRatio, 4),
      minDeltaE: round(minDeltaE, 2),
      avgDeltaE: round(avgDeltaE, 2),
      lightnessRange: round(lightnessRange, 1),
      components: {
        contrast: round(contrastPoints, 1),
        distinctness: round(distinctPoints, 1),
        lightness: round(lightnessPoints, 1)
      },
      insights: insights
    };
  }

  /* ------------------------------------------------------------------ */
  /* Model data palet: validasi, cari, urut                              */
  /* ------------------------------------------------------------------ */

  function normalizeTags(tags) {
    var list = [];
    if (typeof tags === 'string') list = tags.split(',');
    else if (Array.isArray(tags)) list = tags;
    var seen = {};
    var result = [];
    list.forEach(function (tag) {
      var clean = String(tag || '').trim().toLowerCase().replace(/\s+/g, '-');
      if (clean && !seen[clean] && result.length < 6) {
        seen[clean] = true;
        result.push(clean.slice(0, 24));
      }
    });
    return result;
  }

  /**
   * Validasi + normalisasi satu palet.
   * Mengembalikan {valid, errors:[...], palette|null}.
   * Aturan: nama 2-60 karakter, 2-8 warna hex valid (duplikat ditolak),
   * tag dinormalisasi (maks 6).
   */
  function validatePalette(input) {
    var errors = [];
    if (!isPlainObject(input)) {
      return { valid: false, errors: ['Data palet harus berupa objek.'], palette: null };
    }
    var name = String(input.name || '').trim().replace(/\s+/g, ' ');
    if (name.length < 2) errors.push('Nama palet minimal 2 karakter.');
    if (name.length > 60) errors.push('Nama palet maksimal 60 karakter.');

    var rawColors = Array.isArray(input.colors) ? input.colors : [];
    if (rawColors.length < 2) errors.push('Palet butuh minimal 2 warna.');
    if (rawColors.length > 8) errors.push('Palet maksimal 8 warna.');
    var colors = [];
    rawColors.forEach(function (color, index) {
      var normalized = normalizeHex(color);
      if (!normalized) {
        errors.push('Warna ke-' + (index + 1) + ' tidak valid: ' + String(color));
      } else if (colors.indexOf(normalized) !== -1) {
        errors.push('Warna duplikat: ' + normalized);
      } else {
        colors.push(normalized);
      }
    });

    if (errors.length) return { valid: false, errors: errors, palette: null };

    var createdAt = input.createdAt && !Number.isNaN(Date.parse(input.createdAt))
      ? new Date(input.createdAt).toISOString()
      : new Date().toISOString();
    var palette = {
      id: String(input.id || ('palet-' + slugify(name) + '-' +
        Math.random().toString(36).slice(2, 8))),
      name: name,
      colors: colors,
      tags: normalizeTags(input.tags),
      createdAt: createdAt,
      updatedAt: input.updatedAt && !Number.isNaN(Date.parse(input.updatedAt))
        ? new Date(input.updatedAt).toISOString()
        : createdAt
    };
    return { valid: true, errors: [], palette: palette };
  }

  function normalizePalette(input) {
    var result = validatePalette(input);
    return result.valid ? result.palette : null;
  }

  function collectTags(palettes) {
    var seen = {};
    (palettes || []).forEach(function (palette) {
      (palette.tags || []).forEach(function (tag) { seen[tag] = true; });
    });
    return Object.keys(seen).sort();
  }

  /**
   * Cari palet berdasarkan teks (nama, tag, hex) dan/atau filter tag persis.
   * options: {query, tag}
   */
  function searchPalettes(palettes, options) {
    var opts = options || {};
    var query = String(opts.query || '').trim().toLowerCase();
    var tag = String(opts.tag || '').trim().toLowerCase();
    return (palettes || []).filter(function (palette) {
      if (tag && (palette.tags || []).indexOf(tag) === -1) return false;
      if (!query) return true;
      var haystack = [
        palette.name,
        (palette.tags || []).join(' '),
        (palette.colors || []).join(' ')
      ].join(' ').toLowerCase();
      return query.split(/\s+/).every(function (word) {
        return haystack.indexOf(word) !== -1;
      });
    });
  }

  /** Urut salinan array: 'nama' | 'terbaru' | 'terlama' | 'skor'. */
  function sortPalettes(palettes, by) {
    var copy = (palettes || []).slice();
    if (by === 'terbaru') {
      copy.sort(function (a, b) {
        return Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0);
      });
    } else if (by === 'terlama') {
      copy.sort(function (a, b) {
        return Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0);
      });
    } else if (by === 'skor') {
      copy.sort(function (a, b) {
        return scorePalette(b.colors).score - scorePalette(a.colors).score;
      });
    } else {
      copy.sort(function (a, b) {
        return String(a.name).localeCompare(String(b.name), 'id');
      });
    }
    return copy;
  }

  /* ------------------------------------------------------------------ */
  /* Ekspor & impor                                                      */
  /* ------------------------------------------------------------------ */

  function exportCssVariables(palette) {
    var valid = normalizePalette(palette);
    if (!valid) return null;
    var slug = slugify(valid.name);
    var lines = valid.colors.map(function (hex, index) {
      return '  --' + slug + '-' + (index + 1) + ': ' + hex + ';';
    });
    return '/* PaletKu — ' + valid.name + ' */\n:root {\n' +
      lines.join('\n') + '\n}\n';
  }

  function exportTailwind(palette) {
    var valid = normalizePalette(palette);
    if (!valid) return null;
    var slug = slugify(valid.name);
    var entries = valid.colors.map(function (hex, index) {
      return "      '" + ((index + 1) * 100) + "': '" + hex + "'";
    });
    return '// PaletKu — ' + valid.name + '\n' +
      '// Tempel ke tailwind.config.js > theme.extend.colors\n' +
      'colors: {\n' +
      '  ' + JSON.stringify(slug) + ': {\n' +
      entries.join(',\n') + '\n' +
      '  }\n' +
      '}\n';
  }

  function exportJson(paletteOrList) {
    var list = Array.isArray(paletteOrList) ? paletteOrList : [paletteOrList];
    var palettes = list.map(normalizePalette).filter(Boolean);
    if (!palettes.length) return null;
    return JSON.stringify({
      app: 'PaletKu',
      version: 1,
      exportedAt: new Date().toISOString(),
      palettes: palettes
    }, null, 2) + '\n';
  }

  /**
   * Impor JSON hasil ekspor PaletKu (atau array palet / satu objek palet).
   * Seluruh berkas ditolak bila ada satu palet rusak, dengan pesan per item,
   * supaya koleksi pengguna tidak tercemar data setengah valid.
   */
  function importJson(text) {
    var data;
    try {
      data = JSON.parse(String(text || ''));
    } catch (error) {
      return {
        valid: false,
        palettes: [],
        errors: ['Berkas bukan JSON yang valid: ' + error.message]
      };
    }
    var list;
    if (Array.isArray(data)) list = data;
    else if (isPlainObject(data) && Array.isArray(data.palettes)) list = data.palettes;
    else if (isPlainObject(data) && data.name && data.colors) list = [data];
    else {
      return {
        valid: false,
        palettes: [],
        errors: ['Format tidak dikenali: butuh {palettes:[...]}, array, atau satu objek palet.']
      };
    }
    if (!list.length) {
      return { valid: false, palettes: [], errors: ['Tidak ada palet di dalam berkas.'] };
    }
    var errors = [];
    var palettes = [];
    list.forEach(function (item, index) {
      var result = validatePalette(item);
      if (result.valid) palettes.push(result.palette);
      else {
        result.errors.forEach(function (message) {
          errors.push('Palet ke-' + (index + 1) + ': ' + message);
        });
      }
    });
    if (errors.length) return { valid: false, palettes: [], errors: errors };
    return { valid: true, palettes: palettes, errors: [] };
  }

  function csvCell(value) {
    var text = String(value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  /** CSV satu baris per warna; menerima satu palet atau array palet. */
  function exportCsv(paletteOrList) {
    var list = Array.isArray(paletteOrList) ? paletteOrList : [paletteOrList];
    var palettes = list.map(normalizePalette).filter(Boolean);
    if (!palettes.length) return null;
    var rows = [[
      'palette', 'tags', 'color_index', 'hex', 'r', 'g', 'b',
      'h', 's', 'l', 'luminance'
    ].join(',')];
    palettes.forEach(function (palette) {
      palette.colors.forEach(function (hex, index) {
        var rgb = hexToRgb(hex);
        var hsl = rgbToHsl(rgb);
        rows.push([
          csvCell(palette.name),
          csvCell(palette.tags.join(';')),
          index + 1,
          hex,
          rgb.r, rgb.g, rgb.b,
          Math.round(hsl.h), Math.round(hsl.s), Math.round(hsl.l),
          round(relativeLuminance(hex), 4)
        ].join(','));
      });
    });
    return rows.join('\n') + '\n';
  }

  /* ------------------------------------------------------------------ */
  /* Data contoh                                                         */
  /* ------------------------------------------------------------------ */

  function samplePalettes() {
    var samples = [
      {
        id: 'contoh-senja-nusantara',
        name: 'Senja Nusantara',
        colors: ['#1D3557', '#E63946', '#F4A261', '#E9C46A', '#F1FAEE'],
        tags: ['hangat', 'brand', 'landing'],
        createdAt: '2026-12-20T08:00:00.000Z'
      },
      {
        id: 'contoh-hutan-hujan',
        name: 'Hutan Hujan',
        colors: ['#081C15', '#1B4332', '#2D6A4F', '#74C69D', '#D8F3DC'],
        tags: ['alam', 'monokrom', 'gelap'],
        createdAt: '2026-12-20T08:05:00.000Z'
      },
      {
        id: 'contoh-laut-banda',
        name: 'Laut Banda',
        colors: ['#03045E', '#0077B6', '#00B4D8', '#90E0EF', '#CAF0F8'],
        tags: ['biru', 'dashboard', 'dingin'],
        createdAt: '2026-12-20T08:10:00.000Z'
      },
      {
        id: 'contoh-pasar-tradisional',
        name: 'Pasar Tradisional',
        colors: ['#582F0E', '#BC6C25', '#DDA15E', '#FEFAE0', '#606C38'],
        tags: ['hangat', 'kuliner', 'earthy'],
        createdAt: '2026-12-20T08:15:00.000Z'
      },
      {
        id: 'contoh-neon-jakarta',
        name: 'Neon Jakarta',
        colors: ['#0F0F1A', '#FF2E88', '#00E5FF', '#B6FF00', '#F5F5F5'],
        tags: ['neon', 'gelap', 'game'],
        createdAt: '2026-12-20T08:20:00.000Z'
      },
      {
        id: 'contoh-kertas-kopi',
        name: 'Kertas & Kopi',
        colors: ['#2B2118', '#6F4E37', '#A98467', '#EDE0D4', '#FFFFFF'],
        tags: ['netral', 'editorial', 'terang'],
        createdAt: '2026-12-20T08:25:00.000Z'
      }
    ];
    return samples.map(function (sample) {
      return validatePalette(sample).palette;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Ekspor API                                                          */
  /* ------------------------------------------------------------------ */

  var api = {
    clamp: clamp,
    round: round,
    normalizeHue: normalizeHue,
    slugify: slugify,
    isValidHex: isValidHex,
    hexToRgb: hexToRgb,
    rgbToHex: rgbToHex,
    normalizeHex: normalizeHex,
    rgbToHsl: rgbToHsl,
    hslToRgb: hslToRgb,
    hslToHex: hslToHex,
    hexToHsl: hexToHsl,
    formatHex: formatHex,
    formatRgb: formatRgb,
    formatHsl: formatHsl,
    parseColor: parseColor,
    rgbToXyz: rgbToXyz,
    xyzToLab: xyzToLab,
    rgbToLab: rgbToLab,
    hexToLab: hexToLab,
    relativeLuminance: relativeLuminance,
    contrastRatio: contrastRatio,
    contrastGrade: contrastGrade,
    bestTextColor: bestTextColor,
    deltaE76: deltaE76,
    deltaE2000: deltaE2000,
    HARMONY_DEFS: HARMONY_DEFS,
    HARMONY_TYPES: HARMONY_TYPES,
    generateHarmony: generateHarmony,
    allHarmonies: allHarmonies,
    COLOR_BLIND_TYPES: COLOR_BLIND_TYPES,
    COLOR_BLIND_MATRICES: COLOR_BLIND_MATRICES,
    simulateColorBlindness: simulateColorBlindness,
    simulatePalette: simulatePalette,
    fixContrast: fixContrast,
    pairStats: pairStats,
    scorePalette: scorePalette,
    normalizeTags: normalizeTags,
    validatePalette: validatePalette,
    normalizePalette: normalizePalette,
    collectTags: collectTags,
    searchPalettes: searchPalettes,
    sortPalettes: sortPalettes,
    exportCssVariables: exportCssVariables,
    exportTailwind: exportTailwind,
    exportJson: exportJson,
    importJson: importJson,
    exportCsv: exportCsv,
    samplePalettes: samplePalettes
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.PaletKuCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
