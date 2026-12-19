'use strict';
/*
 * QueryLab — mesin eksekusi SQL mini.
 * Database = { tables: { nama: { columns: [{name, type}], rows: [{kolom: nilai}] } } }
 * Nama tabel & kolom case-insensitive; nilai disimpan apa adanya (number/string/null).
 *
 * Semantik yang dijaga:
 * - Perbandingan dengan NULL menghasilkan "tidak diketahui" -> baris tidak lolos WHERE.
 * - COUNT(kolom)/SUM/AVG/MIN/MAX mengabaikan NULL; COUNT(*) menghitung semua baris.
 * - LEFT JOIN mengisi kolom tabel kanan dengan NULL bila tidak ada pasangan.
 * - Urutan eksekusi SELECT: FROM/JOIN -> WHERE -> GROUP BY -> HAVING ->
 *   SELECT -> DISTINCT -> ORDER BY -> LIMIT/OFFSET (seperti SQL sungguhan).
 */
(function (root) {
  const Sql = (typeof module !== 'undefined' && module.exports)
    ? require('./sql.js')
    : root.QueryLabSql;
  const { SqlError, exprLabel, containsAggregate } = Sql;

  const lc = (s) => String(s).toLowerCase();
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  function getTable(db, name) {
    const key = Object.keys(db.tables).find((k) => lc(k) === lc(name));
    if (!key) {
      const ada = Object.keys(db.tables).join(', ') || '(belum ada tabel)';
      throw new SqlError('Tabel "' + name + '" tidak ditemukan. Tabel yang ada: ' + ada);
    }
    return { key, table: db.tables[key] };
  }
  function columnOf(table, name) {
    return table.columns.find((c) => lc(c.name) === lc(name)) || null;
  }
  function coerce(value, type) {
    if (value === null || value === undefined) return null;
    if (type === 'INT' || type === 'REAL') {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) throw new SqlError('Nilai "' + value + '" bukan angka untuk kolom ' + type);
      return type === 'INT' ? Math.trunc(n) : n;
    }
    return String(value);
  }

  /* Konteks baris: [{alias, tableKey, table, row|null}] — row null = sisi LEFT JOIN kosong. */
  function resolveColumn(ctx, ref) {
    if (ref.table) {
      const entry = ctx.find((e) => lc(e.alias) === lc(ref.table));
      if (!entry) throw new SqlError('Alias/tabel "' + ref.table + '" tidak ada di query ini');
      const col = columnOf(entry.table, ref.name);
      if (!col) throw new SqlError('Kolom "' + ref.table + '.' + ref.name + '" tidak ditemukan');
      return entry.row ? entry.row[col.name] : null;
    }
    const matches = ctx.filter((e) => columnOf(e.table, ref.name));
    if (matches.length === 0) throw new SqlError('Kolom "' + ref.name + '" tidak ditemukan di tabel mana pun pada query ini');
    if (matches.length > 1) {
      throw new SqlError('Kolom "' + ref.name + '" ambigu (ada di ' +
        matches.map((m) => m.alias).join(', ') + ') — tulis dengan awalan alias, mis. ' +
        matches[0].alias + '.' + ref.name);
    }
    const col = columnOf(matches[0].table, ref.name);
    return matches[0].row ? matches[0].row[col.name] : null;
  }

  function compare(op, a, b) {
    if (a === null || b === null || a === undefined || b === undefined) return null;
    let x = a; let y = b;
    if (isNum(x) && typeof y === 'string' && y.trim() !== '' && Number.isFinite(Number(y))) y = Number(y);
    if (isNum(y) && typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x))) x = Number(x);
    switch (op) {
      case '=': return x === y;
      case '!=': return x !== y;
      case '<': return x < y;
      case '<=': return x <= y;
      case '>': return x > y;
      case '>=': return x >= y;
      default: throw new SqlError('Operator tidak dikenal: ' + op);
    }
  }
  const truthy = (v) => v === true || (isNum(v) && v !== 0);

  function likeMatch(value, pattern) {
    if (value === null || pattern === null) return null;
    const rx = '^' + String(pattern)
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/%/g, '.*').replace(/_/g, '.') + '$';
    return new RegExp(rx, 'i').test(String(value));
  }

  /* evalExpr(expr, ctx, groupRows) — groupRows != null berarti mode agregat:
     node aggregate dihitung atas semua baris grup; kolom biasa diambil dari
     baris pertama grup (kolom GROUP BY nilainya sama untuk seluruh grup). */
  function evalExpr(e, ctx, groupRows) {
    switch (e.kind) {
      case 'literal': return e.value;
      case 'column': return resolveColumn(ctx, e);
      case 'unary': {
        if (e.op === 'NOT') {
          const v = evalExpr(e.expr, ctx, groupRows);
          return v === null ? null : !truthy(v);
        }
        const v = evalExpr(e.expr, ctx, groupRows);
        return v === null ? null : -Number(v);
      }
      case 'binary': {
        if (e.op === 'AND') {
          const a = evalExpr(e.left, ctx, groupRows);
          if (a !== null && !truthy(a)) return false;
          const b = evalExpr(e.right, ctx, groupRows);
          if (b !== null && !truthy(b)) return false;
          return (a === null || b === null) ? null : true;
        }
        if (e.op === 'OR') {
          const a = evalExpr(e.left, ctx, groupRows);
          if (truthy(a)) return true;
          const b = evalExpr(e.right, ctx, groupRows);
          if (truthy(b)) return true;
          return (a === null || b === null) ? null : false;
        }
        const a = evalExpr(e.left, ctx, groupRows);
        const b = evalExpr(e.right, ctx, groupRows);
        if (['+', '-', '*', '/', '%'].includes(e.op)) {
          if (a === null || b === null) return null;
          const x = Number(a); const y = Number(b);
          if (!Number.isFinite(x) || !Number.isFinite(y)) {
            throw new SqlError('Operasi ' + e.op + ' butuh angka, dapat "' + a + '" dan "' + b + '"');
          }
          if ((e.op === '/' || e.op === '%') && y === 0) return null; // seperti SQL: NULL, bukan crash
          if (e.op === '+') return x + y;
          if (e.op === '-') return x - y;
          if (e.op === '*') return x * y;
          if (e.op === '/') return x / y;
          return x % y;
        }
        return compare(e.op, a, b);
      }
      case 'like': {
        const r = likeMatch(evalExpr(e.expr, ctx, groupRows), evalExpr(e.pattern, ctx, groupRows));
        return r === null ? null : (e.negated ? !r : r);
      }
      case 'in': {
        const v = evalExpr(e.expr, ctx, groupRows);
        if (v === null) return null;
        const found = e.list.some((item) => compare('=', v, evalExpr(item, ctx, groupRows)) === true);
        return e.negated ? !found : found;
      }
      case 'between': {
        const v = evalExpr(e.expr, ctx, groupRows);
        const lo = evalExpr(e.low, ctx, groupRows);
        const hi = evalExpr(e.high, ctx, groupRows);
        const r = compare('>=', v, lo) === true && compare('<=', v, hi) === true;
        if (v === null || lo === null || hi === null) return null;
        return e.negated ? !r : r;
      }
      case 'isnull': {
        const v = evalExpr(e.expr, ctx, groupRows);
        return e.negated ? v !== null : v === null;
      }
      case 'scalar': return evalScalar(e, ctx, groupRows);
      case 'aggregate': {
        if (!groupRows) throw new SqlError('Fungsi agregat ' + e.fn + ' tidak boleh di WHERE/ON — pakai di SELECT atau HAVING');
        return evalAggregate(e, groupRows);
      }
      default: throw new SqlError('Ekspresi tidak dikenal: ' + e.kind);
    }
  }

  function evalScalar(e, ctx, groupRows) {
    const args = [e.arg].concat(e.extra).map((a) => evalExpr(a, ctx, groupRows));
    switch (e.fn) {
      case 'UPPER': return args[0] === null ? null : String(args[0]).toUpperCase();
      case 'LOWER': return args[0] === null ? null : String(args[0]).toLowerCase();
      case 'TRIM': return args[0] === null ? null : String(args[0]).trim();
      case 'LENGTH': return args[0] === null ? null : String(args[0]).length;
      case 'ABS': return args[0] === null ? null : Math.abs(Number(args[0]));
      case 'ROUND': {
        if (args[0] === null) return null;
        const d = args.length > 1 && args[1] !== null ? Number(args[1]) : 0;
        const f = Math.pow(10, d);
        return Math.round(Number(args[0]) * f) / f;
      }
      case 'COALESCE': {
        for (const a of args) if (a !== null && a !== undefined) return a;
        return null;
      }
      default: throw new SqlError('Fungsi tidak dikenal: ' + e.fn);
    }
  }

  function evalAggregate(e, groupRows) {
    if (e.fn === 'COUNT' && e.arg.kind === 'star') return groupRows.length;
    const values = [];
    for (const ctx of groupRows) {
      const v = evalExpr(e.arg, ctx, null);
      if (v !== null && v !== undefined) values.push(v);
    }
    if (e.fn === 'COUNT') return values.length;
    if (values.length === 0) return null;
    if (e.fn === 'MIN') return values.reduce((a, b) => (compare('<', b, a) ? b : a));
    if (e.fn === 'MAX') return values.reduce((a, b) => (compare('>', b, a) ? b : a));
    const nums = values.map(Number);
    if (nums.some((n) => !Number.isFinite(n))) throw new SqlError(e.fn + ' butuh kolom angka');
    const sum = nums.reduce((a, b) => a + b, 0);
    return e.fn === 'SUM' ? sum : sum / nums.length;
  }

  function expandItems(stmt, scope) {
    const out = [];
    for (const item of stmt.items) {
      if (item.kind === 'star') {
        const entries = item.table
          ? scope.filter((e) => lc(e.alias) === lc(item.table))
          : scope;
        if (item.table && entries.length === 0) {
          throw new SqlError('Alias "' + item.table + '" pada ' + item.table + '.* tidak ada di query ini');
        }
        for (const entry of entries) {
          for (const col of entry.table.columns) {
            out.push({
              label: scope.length > 1 ? entry.alias + '.' + col.name : col.name,
              expr: { kind: 'column', table: entry.alias, name: col.name },
            });
          }
        }
      } else {
        out.push({ label: item.alias || exprLabel(item.expr), expr: item.expr });
      }
    }
    // label duplikat diberi akhiran _2, _3 supaya ekspor CSV tidak kehilangan kolom
    const seen = {};
    for (const o of out) {
      if (seen[o.label]) { seen[o.label]++; o.label = o.label + '_' + seen[o.label]; }
      else seen[o.label] = 1;
    }
    return out;
  }

  function sortValue(v) {
    if (v === null || v === undefined) return { rank: 0, v: 0 };
    if (isNum(v)) return { rank: 1, v };
    return { rank: 2, v: String(v).toLowerCase() };
  }
  function compareForSort(a, b) {
    const x = sortValue(a); const y = sortValue(b);
    if (x.rank !== y.rank) return x.rank - y.rank;
    if (x.v < y.v) return -1;
    if (x.v > y.v) return 1;
    return 0;
  }

  function executeSelect(db, stmt) {
    const plan = [];
    const base = getTable(db, stmt.from.table);
    let scope = [{ alias: stmt.from.alias, tableKey: base.key, table: base.table }];
    let rows = base.table.rows.map((row) => [{ alias: stmt.from.alias, tableKey: base.key, table: base.table, row }]);
    plan.push('FROM ' + base.key + ' — ' + rows.length + ' baris');

    for (const join of stmt.joins) {
      const jt = getTable(db, join.table);
      if (scope.some((e) => lc(e.alias) === lc(join.alias))) {
        throw new SqlError('Alias "' + join.alias + '" dipakai dua kali — beri alias berbeda');
      }
      scope = scope.concat([{ alias: join.alias, tableKey: jt.key, table: jt.table }]);
      const next = [];
      for (const ctx of rows) {
        let matched = false;
        for (const jr of jt.table.rows) {
          const cand = ctx.concat([{ alias: join.alias, tableKey: jt.key, table: jt.table, row: jr }]);
          if (truthy(evalExpr(join.on, cand, null))) { next.push(cand); matched = true; }
        }
        if (!matched && join.kind === 'left') {
          next.push(ctx.concat([{ alias: join.alias, tableKey: jt.key, table: jt.table, row: null }]));
        }
      }
      rows = next;
      plan.push((join.kind === 'left' ? 'LEFT JOIN ' : 'JOIN ') + jt.key + ' — ' + rows.length + ' baris gabungan');
    }

    if (stmt.where) {
      if (containsAggregate(stmt.where)) throw new SqlError('Fungsi agregat tidak boleh di WHERE — pakai HAVING');
      rows = rows.filter((ctx) => truthy(evalExpr(stmt.where, ctx, null)));
      plan.push('WHERE — tersisa ' + rows.length + ' baris');
    }

    const items = expandItems(stmt, scope);
    const hasAggregate = items.some((i) => containsAggregate(i.expr)) ||
      (stmt.having && containsAggregate(stmt.having)) ||
      stmt.orderBy.some((o) => containsAggregate(o.expr));
    const grouped = stmt.groupBy.length > 0 || hasAggregate;

    let units; // {ctx, groupRows|null}
    if (grouped) {
      const groups = new Map();
      for (const ctx of rows) {
        const key = stmt.groupBy.map((g) => JSON.stringify(resolveColumn(ctx, g))).join('|');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(ctx);
      }
      if (stmt.groupBy.length === 0 && groups.size === 0) groups.set('', []);
      units = Array.from(groups.values()).map((g) => ({
        ctx: g[0] || scope.map((e) => ({ alias: e.alias, tableKey: e.tableKey, table: e.table, row: null })),
        groupRows: g,
      }));
      plan.push(stmt.groupBy.length
        ? 'GROUP BY ' + stmt.groupBy.map(exprLabel).join(', ') + ' — ' + units.length + ' grup'
        : 'Agregat atas seluruh hasil — 1 grup');
      if (stmt.having) {
        units = units.filter((u) => truthy(evalExpr(stmt.having, u.ctx, u.groupRows)));
        plan.push('HAVING — tersisa ' + units.length + ' grup');
      }
    } else {
      if (stmt.having) throw new SqlError('HAVING hanya masuk akal bersama GROUP BY / agregat');
      units = rows.map((ctx) => ({ ctx, groupRows: null }));
    }

    let result = units.map((u) => {
      const out = {};
      for (const item of items) out[item.label] = evalExpr(item.expr, u.ctx, u.groupRows);
      return { out, unit: u };
    });

    if (stmt.distinct) {
      const seen = new Set();
      result = result.filter((r) => {
        const k = JSON.stringify(items.map((i) => r.out[i.label]));
        if (seen.has(k)) return false;
        seen.add(k); return true;
      });
      plan.push('DISTINCT — ' + result.length + ' baris unik');
    }

    if (stmt.orderBy.length) {
      const decorated = result.map((r, idx) => ({ r, idx }));
      decorated.sort((A, B) => {
        for (const o of stmt.orderBy) {
          const va = orderValue(o.expr, A.r, items);
          const vb = orderValue(o.expr, B.r, items);
          const c = compareForSort(va, vb);
          if (c !== 0) return o.dir === 'desc' ? -c : c;
        }
        return A.idx - B.idx; // stabil
      });
      result = decorated.map((d) => d.r);
      plan.push('ORDER BY ' + stmt.orderBy.map((o) => exprLabel(o.expr) + ' ' + o.dir.toUpperCase()).join(', '));
    }

    const totalBeforeLimit = result.length;
    if (stmt.offset) result = result.slice(stmt.offset);
    if (stmt.limit !== null) result = result.slice(0, stmt.limit);
    if (stmt.limit !== null || stmt.offset) {
      plan.push('LIMIT ' + (stmt.limit === null ? '∞' : stmt.limit) +
        (stmt.offset ? ' OFFSET ' + stmt.offset : '') + ' — tampil ' + result.length + ' dari ' + totalBeforeLimit);
    }

    return {
      kind: 'select',
      columns: items.map((i) => i.label),
      rows: result.map((r) => r.out),
      plan,
      message: result.length + ' baris hasil',
    };
  }

  function orderValue(expr, r, items) {
    // ORDER BY boleh menyebut alias hasil SELECT
    if (expr.kind === 'column' && !expr.table) {
      const item = items.find((i) => lc(i.label) === lc(expr.name));
      if (item) return r.out[item.label];
    }
    return evalExpr(expr, r.unit.ctx, r.unit.groupRows);
  }

  function executeInsert(db, stmt) {
    const { key, table } = getTable(db, stmt.table);
    const cols = stmt.columns
      ? stmt.columns.map((name) => {
          const col = columnOf(table, name);
          if (!col) throw new SqlError('Kolom "' + name + '" tidak ada di tabel ' + key);
          return col;
        })
      : table.columns;
    const newRows = stmt.rows.map((vals) => {
      if (vals.length !== cols.length) {
        throw new SqlError('INSERT ke ' + key + ': ' + vals.length + ' nilai untuk ' + cols.length + ' kolom');
      }
      const row = {};
      for (const c of table.columns) row[c.name] = null;
      vals.forEach((v, i) => {
        if (containsAggregate(v)) throw new SqlError('Fungsi agregat tidak boleh di VALUES');
        row[cols[i].name] = coerce(evalExpr(v, [], null), cols[i].type);
      });
      return row;
    });
    table.rows.push.apply(table.rows, newRows);
    return { kind: 'insert', columns: [], rows: [], plan: ['INSERT INTO ' + key],
      message: newRows.length + ' baris ditambahkan ke ' + key, affected: newRows.length };
  }

  function rowCtx(alias, key, table, row) {
    return [{ alias, tableKey: key, table, row }];
  }

  function executeUpdate(db, stmt) {
    const { key, table } = getTable(db, stmt.table);
    const sets = stmt.sets.map((s) => {
      const col = columnOf(table, s.column);
      if (!col) throw new SqlError('Kolom "' + s.column + '" tidak ada di tabel ' + key);
      return { col, expr: s.expr };
    });
    let affected = 0;
    for (const row of table.rows) {
      const ctx = rowCtx(key, key, table, row);
      if (!stmt.where || truthy(evalExpr(stmt.where, ctx, null))) {
        // hitung semua nilai baru dari baris lama dulu (SET a=b, b=a harus tukar)
        const updates = sets.map((s) => ({ col: s.col, value: coerce(evalExpr(s.expr, ctx, null), s.col.type) }));
        for (const u of updates) row[u.col.name] = u.value;
        affected++;
      }
    }
    return { kind: 'update', columns: [], rows: [], plan: ['UPDATE ' + key],
      message: affected + ' baris diubah di ' + key, affected };
  }

  function executeDelete(db, stmt) {
    const { key, table } = getTable(db, stmt.table);
    const before = table.rows.length;
    table.rows = table.rows.filter((row) => {
      if (!stmt.where) return false;
      return !truthy(evalExpr(stmt.where, rowCtx(key, key, table, row), null));
    });
    const affected = before - table.rows.length;
    return { kind: 'delete', columns: [], rows: [], plan: ['DELETE FROM ' + key],
      message: affected + ' baris dihapus dari ' + key, affected };
  }

  function executeCreate(db, stmt) {
    if (Object.keys(db.tables).some((k) => lc(k) === lc(stmt.table))) {
      throw new SqlError('Tabel "' + stmt.table + '" sudah ada');
    }
    const names = stmt.columns.map((c) => lc(c.name));
    if (new Set(names).size !== names.length) throw new SqlError('Ada nama kolom duplikat di CREATE TABLE');
    db.tables[stmt.table] = { columns: stmt.columns, rows: [] };
    return { kind: 'create', columns: [], rows: [], plan: ['CREATE TABLE ' + stmt.table],
      message: 'Tabel ' + stmt.table + ' dibuat (' + stmt.columns.length + ' kolom)', affected: 0 };
  }

  function executeDrop(db, stmt) {
    const key = Object.keys(db.tables).find((k) => lc(k) === lc(stmt.table));
    if (!key) {
      if (stmt.ifExists) {
        return { kind: 'drop', columns: [], rows: [], plan: ['DROP TABLE IF EXISTS ' + stmt.table],
          message: 'Tabel ' + stmt.table + ' memang tidak ada — tidak ada yang dihapus', affected: 0 };
      }
      throw new SqlError('Tabel "' + stmt.table + '" tidak ditemukan');
    }
    delete db.tables[key];
    return { kind: 'drop', columns: [], rows: [], plan: ['DROP TABLE ' + key],
      message: 'Tabel ' + key + ' dihapus', affected: 0 };
  }

  function execute(db, sql) {
    const stmt = Sql.parse(sql);
    switch (stmt.type) {
      case 'select': return executeSelect(db, stmt);
      case 'insert': return executeInsert(db, stmt);
      case 'update': return executeUpdate(db, stmt);
      case 'delete': return executeDelete(db, stmt);
      case 'create': return executeCreate(db, stmt);
      case 'drop': return executeDrop(db, stmt);
      default: throw new SqlError('Statement tidak dikenal');
    }
  }

  const api = { execute, getTable, coerce, compareForSort };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.QueryLabEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
