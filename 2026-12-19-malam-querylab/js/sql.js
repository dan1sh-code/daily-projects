'use strict';
/*
 * QueryLab — tokenizer & parser SQL (subset yang cukup untuk belajar & analisis).
 *
 * Grammar (ringkas):
 *   statement := select | insert | update | delete | create | drop
 *   select    := SELECT [DISTINCT] item [, ...] FROM tabel [alias]
 *                { [LEFT|INNER] JOIN tabel [alias] ON expr }
 *                [WHERE expr] [GROUP BY kolom [, ...]] [HAVING expr]
 *                [ORDER BY expr [ASC|DESC] [, ...]] [LIMIT n [OFFSET m]]
 *   item      := * | tabel.* | expr [[AS] alias]
 *   expr      := orExpr
 *   orExpr    := andExpr { OR andExpr }
 *   andExpr   := notExpr { AND notExpr }
 *   notExpr   := [NOT] comparison
 *   comparison:= additive [ (=|!=|<>|<|<=|>|>=) additive
 *                | [NOT] LIKE additive | [NOT] IN (expr, ...)
 *                | [NOT] BETWEEN additive AND additive | IS [NOT] NULL ]
 *   additive  := term { (+|-) term } ;  term := factor { (*|/|%) factor }
 *   factor    := [-] primary
 *   primary   := literal | kolom | tabel.kolom | fungsi(expr,...) | ( expr )
 */
(function (root) {
  const KEYWORDS = new Set([
    'SELECT', 'FROM', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'LIMIT',
    'OFFSET', 'JOIN', 'LEFT', 'INNER', 'ON', 'AS', 'AND', 'OR', 'NOT',
    'LIKE', 'IN', 'BETWEEN', 'IS', 'NULL', 'DISTINCT', 'ASC', 'DESC',
    'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE',
    'TABLE', 'DROP', 'IF', 'EXISTS', 'TRUE', 'FALSE',
  ]);
  const AGGREGATES = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']);
  const SCALARS = new Set(['UPPER', 'LOWER', 'LENGTH', 'ABS', 'ROUND', 'COALESCE', 'TRIM']);

  class SqlError extends Error {
    constructor(message, pos) {
      super(message);
      this.name = 'SqlError';
      this.pos = pos == null ? -1 : pos;
    }
  }

  function tokenize(sql) {
    const tokens = [];
    let i = 0;
    const n = sql.length;
    while (i < n) {
      const c = sql[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
      if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
      if (c === '/' && sql[i + 1] === '*') {
        const end = sql.indexOf('*/', i + 2);
        if (end === -1) throw new SqlError('Komentar /* tidak ditutup', i);
        i = end + 2; continue;
      }
      if (c === "'") {
        let j = i + 1; let val = '';
        for (;;) {
          if (j >= n) throw new SqlError('String tidak ditutup (kurang tanda kutip)', i);
          if (sql[j] === "'") {
            if (sql[j + 1] === "'") { val += "'"; j += 2; continue; }
            j++; break;
          }
          val += sql[j]; j++;
        }
        tokens.push({ type: 'string', value: val, pos: i });
        i = j; continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] || ''))) {
        let j = i;
        while (j < n && /[0-9.]/.test(sql[j])) j++;
        const raw = sql.slice(i, j);
        if ((raw.match(/\./g) || []).length > 1) throw new SqlError('Angka tidak valid: ' + raw, i);
        tokens.push({ type: 'number', value: parseFloat(raw), pos: i });
        i = j; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        let j = i;
        while (j < n && /[A-Za-z0-9_]/.test(sql[j])) j++;
        const word = sql.slice(i, j);
        const upper = word.toUpperCase();
        if (KEYWORDS.has(upper)) tokens.push({ type: 'keyword', value: upper, pos: i });
        else tokens.push({ type: 'ident', value: word, pos: i });
        i = j; continue;
      }
      const two = sql.slice(i, i + 2);
      if (['!=', '<>', '<=', '>='].includes(two)) {
        tokens.push({ type: 'op', value: two, pos: i }); i += 2; continue;
      }
      if ('=<>+-*/%(),.;'.includes(c)) {
        tokens.push({ type: 'op', value: c, pos: i }); i++; continue;
      }
      throw new SqlError('Karakter tidak dikenal: "' + c + '"', i);
    }
    tokens.push({ type: 'eof', value: '', pos: n });
    return tokens;
  }

  class Parser {
    constructor(sql) {
      this.sql = sql;
      this.tokens = tokenize(sql);
      this.i = 0;
    }
    peek() { return this.tokens[this.i]; }
    next() { return this.tokens[this.i++]; }
    isKw(kw) { const t = this.peek(); return t.type === 'keyword' && t.value === kw; }
    isOp(op) { const t = this.peek(); return t.type === 'op' && t.value === op; }
    eatKw(kw) { if (this.isKw(kw)) { this.i++; return true; } return false; }
    eatOp(op) { if (this.isOp(op)) { this.i++; return true; } return false; }
    expectKw(kw) {
      if (!this.eatKw(kw)) this.fail('Diharapkan kata kunci ' + kw);
    }
    expectOp(op) {
      if (!this.eatOp(op)) this.fail('Diharapkan "' + op + '"');
    }
    fail(msg) {
      const t = this.peek();
      const near = t.type === 'eof' ? 'akhir query' : '"' + t.value + '"';
      throw new SqlError(msg + ' — ditemukan ' + near, t.pos);
    }
    ident(what) {
      const t = this.peek();
      if (t.type !== 'ident') this.fail('Diharapkan nama ' + (what || 'identifier'));
      this.i++;
      return t.value;
    }
    /* Nama tabel/kolom boleh berupa kata yang kebetulan keyword ringan? Tidak:
       jaga ketat supaya pesan error jelas. */
    tableRef() {
      const name = this.ident('tabel');
      let alias = null;
      if (this.eatKw('AS')) alias = this.ident('alias tabel');
      else if (this.peek().type === 'ident') alias = this.next().value;
      return { table: name, alias: alias || name };
    }

    parseStatement() {
      let stmt;
      if (this.isKw('SELECT')) stmt = this.parseSelect();
      else if (this.isKw('INSERT')) stmt = this.parseInsert();
      else if (this.isKw('UPDATE')) stmt = this.parseUpdate();
      else if (this.isKw('DELETE')) stmt = this.parseDelete();
      else if (this.isKw('CREATE')) stmt = this.parseCreate();
      else if (this.isKw('DROP')) stmt = this.parseDrop();
      else this.fail('Query harus diawali SELECT, INSERT, UPDATE, DELETE, CREATE TABLE, atau DROP TABLE');
      this.eatOp(';');
      if (this.peek().type !== 'eof') this.fail('Ada sisa teks setelah akhir statement (satu query per jalankan)');
      return stmt;
    }

    parseSelect() {
      this.expectKw('SELECT');
      const distinct = this.eatKw('DISTINCT');
      const items = [this.parseSelectItem()];
      while (this.eatOp(',')) items.push(this.parseSelectItem());
      this.expectKw('FROM');
      const from = this.tableRef();
      const joins = [];
      for (;;) {
        let kind = null;
        if (this.eatKw('LEFT')) { this.eatKw('JOIN'); kind = 'left'; }
        else if (this.eatKw('INNER')) { this.expectKw('JOIN'); kind = 'inner'; }
        else if (this.eatKw('JOIN')) kind = 'inner';
        else break;
        const ref = this.tableRef();
        this.expectKw('ON');
        const on = this.parseExpr();
        joins.push({ kind, table: ref.table, alias: ref.alias, on });
      }
      let where = null;
      if (this.eatKw('WHERE')) where = this.parseExpr();
      const groupBy = [];
      if (this.eatKw('GROUP')) {
        this.expectKw('BY');
        groupBy.push(this.parseColumnRef());
        while (this.eatOp(',')) groupBy.push(this.parseColumnRef());
      }
      let having = null;
      if (this.eatKw('HAVING')) having = this.parseExpr();
      const orderBy = [];
      if (this.eatKw('ORDER')) {
        this.expectKw('BY');
        do {
          const expr = this.parseExpr();
          let dir = 'asc';
          if (this.eatKw('DESC')) dir = 'desc';
          else this.eatKw('ASC');
          orderBy.push({ expr, dir });
        } while (this.eatOp(','));
      }
      let limit = null; let offset = 0;
      if (this.eatKw('LIMIT')) {
        const t = this.next();
        if (t.type !== 'number' || !Number.isInteger(t.value) || t.value < 0) {
          throw new SqlError('LIMIT harus bilangan bulat >= 0', t.pos);
        }
        limit = t.value;
        if (this.eatKw('OFFSET')) {
          const o = this.next();
          if (o.type !== 'number' || !Number.isInteger(o.value) || o.value < 0) {
            throw new SqlError('OFFSET harus bilangan bulat >= 0', o.pos);
          }
          offset = o.value;
        }
      }
      return { type: 'select', distinct, items, from, joins, where, groupBy, having, orderBy, limit, offset };
    }

    parseSelectItem() {
      if (this.eatOp('*')) return { kind: 'star', table: null };
      // tabel.*
      const t = this.peek(); const t2 = this.tokens[this.i + 1]; const t3 = this.tokens[this.i + 2];
      if (t.type === 'ident' && t2 && t2.type === 'op' && t2.value === '.' &&
          t3 && t3.type === 'op' && t3.value === '*') {
        this.i += 3;
        return { kind: 'star', table: t.value };
      }
      const expr = this.parseExpr();
      let alias = null;
      if (this.eatKw('AS')) alias = this.ident('alias kolom');
      else if (this.peek().type === 'ident') alias = this.next().value;
      return { kind: 'expr', expr, alias };
    }

    parseInsert() {
      this.expectKw('INSERT');
      this.expectKw('INTO');
      const table = this.ident('tabel');
      let columns = null;
      if (this.eatOp('(')) {
        columns = [this.ident('kolom')];
        while (this.eatOp(',')) columns.push(this.ident('kolom'));
        this.expectOp(')');
      }
      this.expectKw('VALUES');
      const rows = [];
      do {
        this.expectOp('(');
        const vals = [this.parseExpr()];
        while (this.eatOp(',')) vals.push(this.parseExpr());
        this.expectOp(')');
        rows.push(vals);
      } while (this.eatOp(','));
      return { type: 'insert', table, columns, rows };
    }

    parseUpdate() {
      this.expectKw('UPDATE');
      const table = this.ident('tabel');
      this.expectKw('SET');
      const sets = [];
      do {
        const column = this.ident('kolom');
        this.expectOp('=');
        sets.push({ column, expr: this.parseExpr() });
      } while (this.eatOp(','));
      let where = null;
      if (this.eatKw('WHERE')) where = this.parseExpr();
      return { type: 'update', table, sets, where };
    }

    parseDelete() {
      this.expectKw('DELETE');
      this.expectKw('FROM');
      const table = this.ident('tabel');
      let where = null;
      if (this.eatKw('WHERE')) where = this.parseExpr();
      return { type: 'delete', table, where };
    }

    parseCreate() {
      this.expectKw('CREATE');
      this.expectKw('TABLE');
      const table = this.ident('tabel');
      this.expectOp('(');
      const columns = [];
      do {
        const name = this.ident('kolom');
        const typeTok = this.peek();
        if (typeTok.type !== 'ident') this.fail('Diharapkan tipe kolom (INT, REAL, TEXT, ...)');
        this.i++;
        let type = typeTok.value.toUpperCase();
        if (this.eatOp('(')) { // VARCHAR(50) dsb — abaikan panjangnya
          const len = this.next();
          if (len.type !== 'number') throw new SqlError('Panjang tipe harus angka', len.pos);
          this.expectOp(')');
        }
        // abaikan constraint sederhana: PRIMARY KEY / NOT NULL / UNIQUE
        for (;;) {
          const p = this.peek();
          if (p.type === 'ident' && ['PRIMARY', 'KEY', 'UNIQUE'].includes(p.value.toUpperCase())) { this.i++; continue; }
          if (this.isKw('NOT')) { this.i++; this.expectKw('NULL'); continue; }
          break;
        }
        if (['INTEGER', 'BIGINT', 'SMALLINT'].includes(type)) type = 'INT';
        if (['VARCHAR', 'CHAR'].includes(type)) type = 'TEXT';
        if (['DOUBLE', 'FLOAT', 'DECIMAL', 'NUMERIC'].includes(type)) type = 'REAL';
        columns.push({ name, type });
      } while (this.eatOp(','));
      this.expectOp(')');
      return { type: 'create', table, columns };
    }

    parseDrop() {
      this.expectKw('DROP');
      this.expectKw('TABLE');
      let ifExists = false;
      if (this.eatKw('IF')) { this.expectKw('EXISTS'); ifExists = true; }
      const table = this.ident('tabel');
      return { type: 'drop', table, ifExists };
    }

    parseColumnRef() {
      const first = this.ident('kolom');
      if (this.eatOp('.')) {
        const col = this.ident('kolom');
        return { kind: 'column', table: first, name: col };
      }
      return { kind: 'column', table: null, name: first };
    }

    parseExpr() { return this.parseOr(); }
    parseOr() {
      let left = this.parseAnd();
      while (this.eatKw('OR')) left = { kind: 'binary', op: 'OR', left, right: this.parseAnd() };
      return left;
    }
    parseAnd() {
      let left = this.parseNot();
      while (this.eatKw('AND')) left = { kind: 'binary', op: 'AND', left, right: this.parseNot() };
      return left;
    }
    parseNot() {
      if (this.eatKw('NOT')) return { kind: 'unary', op: 'NOT', expr: this.parseNot() };
      return this.parseComparison();
    }
    parseComparison() {
      const left = this.parseAdditive();
      const t = this.peek();
      if (t.type === 'op' && ['=', '!=', '<>', '<', '<=', '>', '>='].includes(t.value)) {
        this.i++;
        return { kind: 'binary', op: t.value === '<>' ? '!=' : t.value, left, right: this.parseAdditive() };
      }
      let negated = false;
      if (this.isKw('NOT')) {
        const after = this.tokens[this.i + 1];
        if (after && after.type === 'keyword' && ['LIKE', 'IN', 'BETWEEN'].includes(after.value)) {
          this.i++; negated = true;
        } else return left;
      }
      if (this.eatKw('LIKE')) {
        return { kind: 'like', expr: left, pattern: this.parseAdditive(), negated };
      }
      if (this.eatKw('IN')) {
        this.expectOp('(');
        const list = [this.parseExpr()];
        while (this.eatOp(',')) list.push(this.parseExpr());
        this.expectOp(')');
        return { kind: 'in', expr: left, list, negated };
      }
      if (this.eatKw('BETWEEN')) {
        const low = this.parseAdditive();
        this.expectKw('AND');
        const high = this.parseAdditive();
        return { kind: 'between', expr: left, low, high, negated };
      }
      if (this.eatKw('IS')) {
        const notNull = this.eatKw('NOT');
        this.expectKw('NULL');
        return { kind: 'isnull', expr: left, negated: notNull };
      }
      return left;
    }
    parseAdditive() {
      let left = this.parseTerm();
      for (;;) {
        if (this.eatOp('+')) left = { kind: 'binary', op: '+', left, right: this.parseTerm() };
        else if (this.eatOp('-')) left = { kind: 'binary', op: '-', left, right: this.parseTerm() };
        else return left;
      }
    }
    parseTerm() {
      let left = this.parseFactor();
      for (;;) {
        if (this.eatOp('*')) left = { kind: 'binary', op: '*', left, right: this.parseFactor() };
        else if (this.eatOp('/')) left = { kind: 'binary', op: '/', left, right: this.parseFactor() };
        else if (this.eatOp('%')) left = { kind: 'binary', op: '%', left, right: this.parseFactor() };
        else return left;
      }
    }
    parseFactor() {
      if (this.eatOp('-')) return { kind: 'unary', op: '-', expr: this.parseFactor() };
      if (this.eatOp('+')) return this.parseFactor();
      return this.parsePrimary();
    }
    parsePrimary() {
      const t = this.peek();
      if (t.type === 'number') { this.i++; return { kind: 'literal', value: t.value }; }
      if (t.type === 'string') { this.i++; return { kind: 'literal', value: t.value }; }
      if (this.eatKw('NULL')) return { kind: 'literal', value: null };
      if (this.eatKw('TRUE')) return { kind: 'literal', value: 1 };
      if (this.eatKw('FALSE')) return { kind: 'literal', value: 0 };
      if (this.eatOp('(')) {
        const e = this.parseExpr();
        this.expectOp(')');
        return e;
      }
      if (t.type === 'ident') {
        const upper = t.value.toUpperCase();
        const after = this.tokens[this.i + 1];
        if (after && after.type === 'op' && after.value === '(' &&
            (AGGREGATES.has(upper) || SCALARS.has(upper))) {
          this.i += 2;
          let arg = null;
          if (this.eatOp('*')) {
            if (upper !== 'COUNT') throw new SqlError(upper + '(*) tidak didukung, hanya COUNT(*)', t.pos);
            arg = { kind: 'star' };
          } else {
            arg = this.parseExpr();
          }
          const extra = [];
          while (this.eatOp(',')) extra.push(this.parseExpr());
          this.expectOp(')');
          return {
            kind: AGGREGATES.has(upper) ? 'aggregate' : 'scalar',
            fn: upper, arg, extra,
          };
        }
        return this.parseColumnRef();
      }
      this.fail('Diharapkan nilai, nama kolom, atau tanda kurung');
      return null;
    }
  }

  function parse(sql) {
    if (typeof sql !== 'string' || !sql.trim()) throw new SqlError('Query kosong', 0);
    return new Parser(sql).parseStatement();
  }

  /* Nama tampilan untuk ekspresi tanpa alias, mis. COUNT(*) / m.nama / nilai*2 */
  function exprLabel(e) {
    switch (e.kind) {
      case 'literal': return e.value === null ? 'NULL' : String(e.value);
      case 'column': return e.table ? e.table + '.' + e.name : e.name;
      case 'aggregate': return e.fn + '(' + (e.arg.kind === 'star' ? '*' : exprLabel(e.arg)) + ')';
      case 'scalar': return e.fn + '(' + [e.arg].concat(e.extra).map(exprLabel).join(', ') + ')';
      case 'binary': return exprLabel(e.left) + ' ' + e.op + ' ' + exprLabel(e.right);
      case 'unary': return e.op === 'NOT' ? 'NOT ' + exprLabel(e.expr) : '-' + exprLabel(e.expr);
      case 'like': return exprLabel(e.expr) + ' LIKE ' + exprLabel(e.pattern);
      case 'in': return exprLabel(e.expr) + ' IN (...)';
      case 'between': return exprLabel(e.expr) + ' BETWEEN ' + exprLabel(e.low) + ' AND ' + exprLabel(e.high);
      case 'isnull': return exprLabel(e.expr) + (e.negated ? ' IS NOT NULL' : ' IS NULL');
      default: return '?';
    }
  }

  function containsAggregate(e) {
    if (!e || typeof e !== 'object') return false;
    if (e.kind === 'aggregate') return true;
    return ['left', 'right', 'expr', 'pattern', 'low', 'high', 'arg']
      .some((k) => e[k] && containsAggregate(e[k])) ||
      (e.list || []).some(containsAggregate) ||
      (e.extra || []).some(containsAggregate);
  }

  const api = { tokenize, parse, exprLabel, containsAggregate, SqlError, AGGREGATES, SCALARS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.QueryLabSql = api;
})(typeof window !== 'undefined' ? window : globalThis);
