export const OWNER_ADMIN_UID = 'HdgIuerxCehDTxrPrEoDaZuQBXc2';

export const NE_COLLECTIONS = Object.freeze({
  folders: 'ne_folders',
  notes: 'ne_notes',
  blocks: 'ne_blocks',
  assets: 'ne_assets',
  snapshots: 'ne_snapshots',
  trash: 'ne_trash',
  meta: 'ne_meta'
});

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCNEL-GtoKv_0QX-6l7JWyE9WH0KjCE0tY',
  authDomain: 'ders-studyosu.firebaseapp.com',
  projectId: 'ders-studyosu',
  storageBucket: 'ders-studyosu.firebasestorage.app',
  messagingSenderId: '868020492973',
  appId: '1:868020492973:web:2f080ca4be4ab38b258424',
  measurementId: 'G-578FSXW1NM'
};

export const SUGGESTED_FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}`;

let firebasePromise = null;

export function isOwnerUid(uid) {
  return Boolean(uid && uid === OWNER_ADMIN_UID);
}

export function isPermissionDeniedError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '');
  return code === 'permission-denied' || code.endsWith('/permission-denied') || /missing or insufficient permissions/i.test(msg);
}

export function isOfflineOrNetworkError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '');
  return code === 'unavailable' || /offline|network|failed to fetch|client is offline/i.test(msg);
}

export async function ensureFirebase() {
  if (firebasePromise) return firebasePromise;

  firebasePromise = (async () => {
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js')
      ]);

      const existingApps = typeof appMod.getApps === 'function' ? appMod.getApps() : [];
      const app = existingApps.length > 0 ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);
      const firestore = fsMod.getFirestore(app);

      fsMod.enableIndexedDbPersistence(firestore).catch(() => {});
      authMod.getRedirectResult(auth).catch(() => null);

      const provider = new authMod.GoogleAuthProvider();
      return { app, auth, firestore, authMod, fsMod, provider };
    } catch (err) {
      firebasePromise = null;
      throw err;
    }
  })();

  return firebasePromise;
}
