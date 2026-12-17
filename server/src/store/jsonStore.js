/**
 * Magatzem local: col·leccions en memòria desades en un fitxer JSON.
 * Serveix per a desenvolupament, proves i instal·lacions petites sense Firebase.
 * Mateixa interfície que firestoreStore.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { matches, sortBy } from './query.js';

export function createJsonStore(file) {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = {}; }
  let timer = null;
  const persist = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(data)); fs.renameSync(file + '.tmp', file); }, 30);
  };
  // Objectes sense prototip i ids prohibits: un id com «__proto__» no pot tocar Object.prototype
  const PROHIBITS = new Set(['__proto__', 'constructor', 'prototype']);
  const segur = (id) => { if (PROHIBITS.has(String(id))) throw Object.assign(new Error('Identificador no vàlid'), { status: 400 }); return String(id); };
  for (const k of Object.keys(data)) data[k] = Object.assign(Object.create(null), data[k]);
  const col = (c) => (Object.hasOwn(data, c) ? data[c] : (data[c] = Object.create(null)));
  const te = (c, id) => Object.hasOwn(col(c), id);
  const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

  return {
    kind: 'json',
    newId: () => crypto.randomBytes(9).toString('base64url'),
    async get(c, id) { if (PROHIBITS.has(String(id))) return null; const d = te(c, String(id)) ? col(c)[id] : null; return d ? { ...clone(d), id } : null; },
    async set(c, id, obj) { id = segur(id); const { id: _i, ...rest } = obj; col(c)[id] = clone(rest); persist(); return id; },
    async add(c, obj) { const id = this.newId(); await this.set(c, id, obj); return id; },
    async update(c, id, patch) { id = segur(id); if (!te(c, id)) throw new Error(`No existeix ${c}/${id}`); const { id: _i, ...rest } = patch; Object.assign(col(c)[id], clone(rest)); persist(); },
    async delete(c, id) { if (PROHIBITS.has(String(id))) return; delete col(c)[id]; persist(); },
    async query(c, { where = [], orderBy, limit } = {}) {
      let rows = Object.entries(col(c)).map(([id, d]) => ({ ...clone(d), id })).filter((r) => matches(r, where));
      if (orderBy) rows = sortBy(rows, orderBy);
      if (limit) rows = rows.slice(0, limit);
      return rows;
    },
    async count(c) { return Object.keys(col(c)).length; },
    flush() { if (timer) { clearTimeout(timer); timer = null; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); } },
  };
}
