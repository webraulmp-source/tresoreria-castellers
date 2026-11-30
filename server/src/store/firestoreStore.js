/**
 * Magatzem a Cloud Firestore (firebase-admin). Mateixa interfície que jsonStore.js.
 * Les consultes es limiten a filtres d'igualtat i, com a molt, un rang sobre un sol camp,
 * de manera que no calen índexs compostos.
 */
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export function createFirestoreStore() {
  if (!getApps().length) initializeApp();
  const db = getFirestore();
  db.settings({ ignoreUndefinedProperties: true });
  const strip = (o) => { const { id, ...rest } = o; return rest; };
  return {
    kind: 'firestore',
    newId: () => db.collection('_').doc().id,
    async get(c, id) { const s = await db.collection(c).doc(String(id)).get(); return s.exists ? { ...s.data(), id: s.id } : null; },
    async set(c, id, obj) { await db.collection(c).doc(String(id)).set(strip(obj)); return String(id); },
    async add(c, obj) { const r = await db.collection(c).add(strip(obj)); return r.id; },
    async update(c, id, patch) { await db.collection(c).doc(String(id)).update(strip(patch)); },
    async delete(c, id) { await db.collection(c).doc(String(id)).delete(); },
    async query(c, { where = [], orderBy, limit } = {}) {
      let q = db.collection(c);
      for (const [f, op, v] of where) q = q.where(f, op, v);
      if (orderBy) { const [f, dir = 'asc'] = Array.isArray(orderBy) ? orderBy : [orderBy]; q = q.orderBy(f, dir); }
      if (limit) q = q.limit(limit);
      const s = await q.get();
      return s.docs.map((d) => ({ ...d.data(), id: d.id }));
    },
    async count(c) { const s = await db.collection(c).count().get(); return s.data().count; },
    flush() {},
  };
}
