import Database from 'better-sqlite3';
import { config } from './config.js';

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const schema = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL,
  cognoms TEXT NOT NULL DEFAULT '',
  malnom TEXT NOT NULL DEFAULT '',
  email TEXT UNIQUE,
  telefon TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  rol TEXT NOT NULL DEFAULT 'casteller',          -- admin | junta | tecnica | casteller
  actiu INTEGER NOT NULL DEFAULT 1,
  data_naixement TEXT,
  dni TEXT NOT NULL DEFAULT '',
  adreca TEXT NOT NULL DEFAULT '',
  poblacio TEXT NOT NULL DEFAULT '',
  codi_postal TEXT NOT NULL DEFAULT '',
  talla_camisa TEXT NOT NULL DEFAULT '',
  alcada_cm INTEGER,
  pes_kg INTEGER,
  alcada_espatlla_cm INTEGER,
  posicio_tronc TEXT NOT NULL DEFAULT '',
  posicions_pinya TEXT NOT NULL DEFAULT '[]',      -- JSON array de posicions habituals
  es_canalla INTEGER NOT NULL DEFAULT 0,
  tutor_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  contacte_emergencia_nom TEXT NOT NULL DEFAULT '',
  contacte_emergencia_tel TEXT NOT NULL DEFAULT '',
  observacions TEXT NOT NULL DEFAULT '',
  observacions_mediques TEXT NOT NULL DEFAULT '',
  data_alta TEXT,
  data_baixa TEXT,
  cal_token TEXT UNIQUE,
  notif_prefs TEXT NOT NULL DEFAULT '{}',          -- JSON {canals:{email,push,whatsapp}, tipus:{...}}
  invite_token TEXT,
  reset_token TEXT,
  reset_expires TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titol TEXT NOT NULL,
  tipus TEXT NOT NULL DEFAULT 'assaig',           -- assaig | actuacio | diada | collaboracio | reunio | social | altres
  data TEXT NOT NULL,                              -- YYYY-MM-DD
  hora_inici TEXT NOT NULL DEFAULT '',
  hora_fi TEXT NOT NULL DEFAULT '',
  lloc TEXT NOT NULL DEFAULT '',
  adreca TEXT NOT NULL DEFAULT '',
  poblacio TEXT NOT NULL DEFAULT '',
  descripcio TEXT NOT NULL DEFAULT '',
  convocatoria_hora TEXT NOT NULL DEFAULT '',
  convocatoria_lloc TEXT NOT NULL DEFAULT '',
  transport TEXT NOT NULL DEFAULT '',
  castells_previstos TEXT NOT NULL DEFAULT '',
  temporada TEXT NOT NULL,
  assistencia_oberta INTEGER NOT NULL DEFAULT 1,
  limit_confirmacio TEXT,                          -- YYYY-MM-DDTHH:MM
  visible INTEGER NOT NULL DEFAULT 1,
  cancelat INTEGER NOT NULL DEFAULT 0,
  serie_id TEXT,                                   -- per agrupar assaigs recurrents
  created_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_data ON events(data);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  resposta TEXT NOT NULL DEFAULT 'si',             -- si | no | potser
  comentari TEXT NOT NULL DEFAULT '',
  assistencia_real INTEGER,                        -- NULL = no passat llista, 1 = ha vingut, 0 = no ha vingut
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(event_id, member_id)
);

CREATE TABLE IF NOT EXISTS castells (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  nom TEXT NOT NULL,                               -- p. ex. 3d7, 4d7a, p5
  ordre INTEGER NOT NULL DEFAULT 0,
  estat TEXT NOT NULL DEFAULT 'previst',           -- previst | descarregat | carregat | intent | intent_desmuntat
  notes TEXT NOT NULL DEFAULT '',
  template_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pinya_positions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  castell_id INTEGER NOT NULL REFERENCES castells(id) ON DELETE CASCADE,
  nom TEXT NOT NULL,                               -- nom de la posició (Baix, Crossa, Contrafort, Segon...)
  grup TEXT NOT NULL DEFAULT 'pinya',              -- baixos | tronc | canalla | pinya | folre | manilles
  rengla TEXT NOT NULL DEFAULT '',                 -- identificador de rengla/columna
  ordre INTEGER NOT NULL DEFAULT 0,
  x REAL NOT NULL DEFAULT 0,
  y REAL NOT NULL DEFAULT 0,
  rot REAL NOT NULL DEFAULT 0,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_pinya_castell ON pinya_positions(castell_id);

CREATE TABLE IF NOT EXISTS pinya_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL UNIQUE,
  descripcio TEXT NOT NULL DEFAULT '',
  estructura TEXT NOT NULL,                        -- JSON [{nom,grup,rengla,ordre,x,y,rot}]
  builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
  canal TEXT NOT NULL,                             -- email | push | whatsapp | app
  tipus TEXT NOT NULL,                             -- nou_esdeveniment | canvi_esdeveniment | recordatori | pinya | missatge | sistema
  titol TEXT NOT NULL,
  cos TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  estat TEXT NOT NULL DEFAULT 'pendent',           -- pendent | enviat | error | omès
  error TEXT NOT NULL DEFAULT '',
  llegit INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_member ON notifications(member_id, created_at);

CREATE TABLE IF NOT EXISTS reminders_sent (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  PRIMARY KEY(event_id, kind)
);
`;

db.exec(schema);

// ── Migracions senzilles (afegir columnes a bases de dades ja existents) ──
function addColumn(table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addColumn('members', 'alcada_mans_cm', 'INTEGER');                       // alçada amb les mans alçades
addColumn('attendance', 'hora_arribada_prevista', "TEXT NOT NULL DEFAULT ''"); // «vinc més tard»
addColumn('attendance', 'hora_sortida_prevista', "TEXT NOT NULL DEFAULT ''");  // «marxo abans»
addColumn('attendance', 'hora_arribada', 'TEXT');                        // confirmació d'arribada (check-in)
addColumn('events', 'maps_url', "TEXT NOT NULL DEFAULT ''");             // enllaç de Google Maps
addColumn('pinya_positions', 'nivell', 'INTEGER NOT NULL DEFAULT 0');    // pis del tronc (1 = baixos)

// ── Helpers ───────────────────────────────────────────────
export function getSetting(key, def = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return def;
  try { return JSON.parse(row.value); } catch { return row.value; }
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}
export function allSettings() {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) {
    try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
  }
  return out;
}

export const DEFAULT_SETTINGS = {
  nom_colla: 'Castellers de Castellar',
  nom_curt: 'Capgirats',
  color_primari: '#6B1C23',
  poblacio: 'Castellar del Vallès',
  local_assaig: 'Local de la colla',
  assaig_dies: [2, 5],            // 0 = diumenge ... 6 = dissabte (dimarts i divendres)
  assaig_hora_inici: '20:30',
  assaig_hora_fi: '22:30',
  llista_assistents_visible: true, // els castellers poden veure qui ha confirmat
  temporada_actual: String(new Date().getFullYear()),
};

for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  if (getSetting(k) === null) setSetting(k, v);
}

export function temporadaActual() {
  return getSetting('temporada_actual', String(new Date().getFullYear()));
}
