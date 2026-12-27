// Parser regex recursive-descent untuk OtomataKu.
// Sintaks yang didukung:
//   literal, grup (), alternasi |, kuantifier * + ? {m} {m,} {m,n} (maks 20),
//   kelas karakter [abc] [a-z] [^...], escape \d \w \s dan escape literal,
//   titik . (= satu karakter dari a-z0-9), ^ di awal dan $ di akhir ditoleransi.
// Negasi kelas [^...] dihitung atas semesta (universe) a-z0-9_.
// Regex kosong hanya menerima string kosong.

export const UNIVERSE = 'abcdefghijklmnopqrstuvwxyz0123456789_'.split('');
export const DOT_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');
export const DIGIT_CHARS = '0123456789'.split('');
export const WORD_CHARS =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'.split('');
export const SPACE_CHARS = [' '];
export const MAX_REPEAT = 20;

export class RegexParseError extends Error {
  constructor(message, pos) {
    super(message);
    this.name = 'RegexParseError';
    this.pos = pos;
  }
}

const META = new Set(['(', ')', '|', '*', '+', '?', '[', '.', '\\']);

class Parser {
  constructor(source) {
    this.src = source;
    this.pos = 0;
  }

  peek() {
    return this.pos < this.src.length ? this.src[this.pos] : null;
  }

  next() {
    return this.pos < this.src.length ? this.src[this.pos++] : null;
  }

  error(message, pos = this.pos) {
    throw new RegexParseError(message, pos);
  }

  parse() {
    // Jangkar ^ di awal dan $ di akhir ditoleransi (diabaikan).
    if (this.peek() === '^') this.pos++;
    let end = this.src.length;
    if (end > this.pos && this.src[end - 1] === '$' && !this.isEscaped(end - 1)) {
      end--;
    }
    this.limit = end;
    const ast = this.parseAlternation();
    if (this.pos < this.limit) {
      const ch = this.src[this.pos];
      if (ch === ')') this.error('Kurung tutup ")" tidak memiliki pasangan buka.', this.pos);
      this.error(`Karakter tak terduga "${ch}".`, this.pos);
    }
    return ast;
  }

  isEscaped(index) {
    let backslashes = 0;
    for (let i = index - 1; i >= 0 && this.src[i] === '\\'; i--) backslashes++;
    return backslashes % 2 === 1;
  }

  atEnd() {
    return this.pos >= this.limit;
  }

  parseAlternation() {
    const options = [this.parseConcat()];
    while (!this.atEnd() && this.peek() === '|') {
      this.pos++; // makan '|'
      options.push(this.parseConcat());
    }
    if (options.length === 1) return options[0];
    return { type: 'alt', options };
  }

  parseConcat() {
    const parts = [];
    while (!this.atEnd()) {
      const ch = this.peek();
      if (ch === '|' || ch === ')') break;
      parts.push(this.parseRepeat());
    }
    if (parts.length === 0) return { type: 'empty' };
    if (parts.length === 1) return parts[0];
    return { type: 'concat', parts };
  }

  parseRepeat() {
    let node = this.parseAtom();
    for (;;) {
      if (this.atEnd()) break;
      const ch = this.peek();
      if (ch === '*') {
        this.pos++;
        node = { type: 'repeat', node, min: 0, max: null };
      } else if (ch === '+') {
        this.pos++;
        node = { type: 'repeat', node, min: 1, max: null };
      } else if (ch === '?') {
        this.pos++;
        node = { type: 'repeat', node, min: 0, max: 1 };
      } else if (ch === '{') {
        const bounds = this.tryParseBraces();
        if (!bounds) break; // bukan kuantifier valid -> '{' diperlakukan literal berikutnya
        node = { type: 'repeat', node, min: bounds.min, max: bounds.max };
      } else {
        break;
      }
      // Kuantifier malas (lazy) seperti *? ditoleransi: '?' sesudah kuantifier diabaikan.
      if (!this.atEnd() && this.peek() === '?' && node.type === 'repeat' && node.max !== 1) {
        // Hanya abaikan bila '?' ini langsung menempel; untuk '?' sebagai kuantifier
        // tersendiri ia sudah ditangani cabang di atas pada iterasi berikutnya.
        // Di sini kita biarkan loop yang menanganinya agar a?? tetap valid.
      }
    }
    return node;
  }

  // Mengembalikan {min,max} bila pola {m} / {m,} / {m,n} valid, null bila '{'
  // bukan awal kuantifier (mis. "{abc}" -> literal). Melempar error bila
  // bentuknya mirip kuantifier tetapi tidak sah.
  tryParseBraces() {
    const start = this.pos;
    const rest = this.src.slice(this.pos, this.limit);
    const match = /^\{(\d+)(,(\d*))?\}/.exec(rest);
    if (!match) {
      if (/^\{\d/.test(rest)) {
        this.error('Kuantifier {m,n} tidak valid. Contoh yang benar: {2}, {2,}, {2,5}.', start);
      }
      return null;
    }
    const min = Number(match[1]);
    let max;
    if (match[2] === undefined) max = min;
    else if (match[3] === '') max = null;
    else max = Number(match[3]);
    if (min > MAX_REPEAT || (max !== null && max > MAX_REPEAT)) {
      this.error(`Batas pengulangan maksimum ${MAX_REPEAT}.`, start);
    }
    if (max !== null && max < min) {
      this.error(`Batas bawah {${min}} lebih besar dari batas atas {${max}}.`, start);
    }
    this.pos += match[0].length;
    return { min, max };
  }

  parseAtom() {
    const start = this.pos;
    const ch = this.next();
    if (ch === null) this.error('Regex berakhir tak terduga.', start);
    switch (ch) {
      case '(': {
        // Grup non-capturing (?:...) juga diterima.
        if (this.src.startsWith('?:', this.pos)) this.pos += 2;
        const inner = this.parseAlternation();
        if (this.atEnd() || this.peek() !== ')') {
          this.error('Grup "(" belum ditutup dengan ")".', start);
        }
        this.pos++; // makan ')'
        return inner;
      }
      case '[':
        return this.parseClass(start);
      case '.':
        return { type: 'class', chars: [...DOT_CHARS], label: '.' };
      case '\\':
        return this.parseEscape(start);
      case '*':
      case '+':
      case '?':
        this.error(`Kuantifier "${ch}" tidak memiliki elemen sebelumnya.`, start);
        break;
      case ')':
        this.error('Kurung tutup ")" tidak memiliki pasangan buka.', start);
        break;
      case '|':
        this.error('Alternasi "|" tidak berada di tempat yang benar.', start);
        break;
      default:
        return { type: 'char', char: ch };
    }
    return { type: 'empty' }; // tidak pernah tercapai
  }

  parseEscape(start) {
    if (this.atEnd()) this.error('Escape "\\" di akhir regex tidak lengkap.', start);
    const ch = this.next();
    switch (ch) {
      case 'd':
        return { type: 'class', chars: [...DIGIT_CHARS], label: '\\d' };
      case 'w':
        return { type: 'class', chars: [...WORD_CHARS], label: '\\w' };
      case 's':
        return { type: 'class', chars: [...SPACE_CHARS], label: '\\s' };
      case 'n':
        return { type: 'char', char: '\n' };
      case 't':
        return { type: 'char', char: '\t' };
      default:
        // Escape literal: \. \* \\ \( \[ \{ \^ \$ \| \+ \? dan lainnya.
        return { type: 'char', char: ch };
    }
  }

  // Membaca satu elemen di dalam kelas: mengembalikan {char} atau {chars}
  // untuk escape kelas seperti \d.
  readClassElement(classStart) {
    if (this.atEnd()) this.error('Kelas karakter "[" belum ditutup dengan "]".', classStart);
    const ch = this.next();
    if (ch === '\\') {
      if (this.atEnd()) this.error('Escape "\\" di dalam kelas tidak lengkap.', classStart);
      const esc = this.next();
      if (esc === 'd') return { chars: [...DIGIT_CHARS] };
      if (esc === 'w') return { chars: [...WORD_CHARS] };
      if (esc === 's') return { chars: [...SPACE_CHARS] };
      if (esc === 'n') return { char: '\n' };
      if (esc === 't') return { char: '\t' };
      return { char: esc };
    }
    return { char: ch };
  }

  parseClass(start) {
    let negated = false;
    if (!this.atEnd() && this.peek() === '^') {
      negated = true;
      this.pos++;
    }
    const set = new Set();
    let first = true;
    for (;;) {
      if (this.atEnd()) {
        this.error('Kelas karakter "[" belum ditutup dengan "]".', start);
      }
      // ']' sebagai karakter pertama adalah literal.
      if (this.peek() === ']' && !first) {
        this.pos++;
        break;
      }
      first = false;
      const elemPos = this.pos;
      const elem = this.readClassElement(start);
      if (elem.chars) {
        for (const c of elem.chars) set.add(c);
        continue;
      }
      // Rentang a-z: '-' di antara dua karakter tunggal.
      if (
        !this.atEnd() &&
        this.peek() === '-' &&
        this.pos + 1 < this.limit &&
        this.src[this.pos + 1] !== ']'
      ) {
        this.pos++; // makan '-'
        const endElem = this.readClassElement(start);
        if (endElem.chars) {
          this.error('Ujung rentang kelas tidak boleh berupa \\d, \\w, atau \\s.', elemPos);
        }
        const from = elem.char.codePointAt(0);
        const to = endElem.char.codePointAt(0);
        if (from > to) {
          this.error(`Rentang kelas "${elem.char}-${endElem.char}" terbalik.`, elemPos);
        }
        if (to - from > 200) {
          this.error('Rentang kelas terlalu lebar (maksimum 200 karakter).', elemPos);
        }
        for (let code = from; code <= to; code++) set.add(String.fromCodePoint(code));
      } else {
        set.add(elem.char);
      }
    }
    let chars;
    if (negated) {
      chars = UNIVERSE.filter((c) => !set.has(c));
    } else {
      chars = [...set];
    }
    chars.sort();
    return { type: 'class', chars, negated };
  }
}

export function parseRegex(pattern) {
  if (typeof pattern !== 'string') {
    throw new RegexParseError('Pola regex harus berupa teks.', 0);
  }
  return new Parser(pattern).parse();
}

// Representasi teks AST (untuk debugging / tampilan).
export function astToString(node) {
  switch (node.type) {
    case 'empty':
      return 'ε';
    case 'char':
      return META.has(node.char) ? `\\${node.char}` : node.char;
    case 'class':
      return node.label ?? `[${compressChars(node.chars)}]`;
    case 'concat':
      return node.parts.map((p) => wrapIfNeeded(p, 'concat')).join('');
    case 'alt':
      return node.options.map((o) => astToString(o)).join('|');
    case 'repeat': {
      const inner = wrapIfNeeded(node.node, 'repeat');
      if (node.min === 0 && node.max === null) return `${inner}*`;
      if (node.min === 1 && node.max === null) return `${inner}+`;
      if (node.min === 0 && node.max === 1) return `${inner}?`;
      if (node.max === null) return `${inner}{${node.min},}`;
      if (node.min === node.max) return `${inner}{${node.min}}`;
      return `${inner}{${node.min},${node.max}}`;
    }
    default:
      return '?';
  }
}

function wrapIfNeeded(node, context) {
  const text = astToString(node);
  if (node.type === 'alt') return `(${text})`;
  if (context === 'repeat' && node.type === 'concat') return `(${text})`;
  return text;
}

// Mengompresi daftar karakter menjadi label ringkas: a,b,c,x -> "a-c,x".
export function compressChars(chars) {
  const sorted = [...new Set(chars)].sort();
  const parts = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (
      j + 1 < sorted.length &&
      sorted[j + 1].codePointAt(0) === sorted[j].codePointAt(0) + 1
    ) {
      j++;
    }
    if (j - i >= 2) parts.push(`${sorted[i]}-${sorted[j]}`);
    else for (let k = i; k <= j; k++) parts.push(sorted[k]);
    i = j + 1;
  }
  return parts.join(',');
}
