import path from 'node:path';
import { config } from '../config.js';

/**
 * Selecció del magatzem:
 *  - A Firebase (Cloud Functions) o amb STORE=firestore → Firestore.
 *  - Altrament → fitxer JSON a DATA_DIR (desenvolupament, proves, servidor propi).
 */
const useFirestore = process.env.STORE === 'firestore' || !!process.env.FUNCTION_TARGET || !!process.env.K_SERVICE;

export const store = useFirestore
  ? (await import('./firestoreStore.js')).createFirestoreStore()
  : (await import('./jsonStore.js')).createJsonStore(process.env.DB_PATH || path.join(config.dataDir, 'colla.json'));
