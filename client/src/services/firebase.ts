import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInWithCredential,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import type { AddonDescriptor, LibraryItem, UserState, WatchedItem, WatchProgress } from '../types/stremio';

export const firebaseConfig = {
  projectId: 'skull-cine-app',
  appId: '1:977564336696:web:ef837f33c33d71e8561ccd',
  storageBucket: 'skull-cine-app.firebasestorage.app',
  apiKey: 'AIzaSyC8aqJZM-gf9e1UTvegcHnZICmhgoZQd9U',
  authDomain: 'skull-cine-app.firebaseapp.com',
  messagingSenderId: '977564336696',
};

const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);

setPersistence(auth, browserLocalPersistence).catch(() => {});

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  };
}

export async function signInWithGoogleIdToken(googleIdToken: string): Promise<AuthUser> {
  const credential = GoogleAuthProvider.credential(googleIdToken);
  const result = await signInWithCredential(auth, credential);
  return {
    uid: result.user.uid,
    displayName: result.user.displayName,
    email: result.user.email,
    photoURL: result.user.photoURL,
  };
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

function getCloudStateRef(uid: string) {
  return doc(db, 'users', uid, 'app', 'state');
}

export async function loadCloudState(uid: string): Promise<Partial<UserState> | null> {
  const snap = await getDoc(getCloudStateRef(uid));
  if (!snap.exists()) return null;
  return snap.data() as Partial<UserState>;
}

function sanitizeForFirestore<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function saveCloudState(uid: string, state: UserState): Promise<void> {
  // Pastas locais pertencem apenas ao computador atual
  const payload = sanitizeForFirestore({
    addons: state.addons,
    library: state.library,
    progress: state.progress,
    watchedVideos: state.watchedVideos,
    watchedItems: state.watchedItems || {},
    settings: state.settings,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(getCloudStateRef(uid), payload, { merge: false });
}

export function mergeLocalAndCloudState(local: UserState, cloud: Partial<UserState>): UserState {
  // 1. Addons: preserva ordem da nuvem e acrescenta addons locais extras
  const addonMap = new Map<string, AddonDescriptor>();
  for (const a of cloud.addons || []) {
    if (a?.manifest?.id) addonMap.set(a.manifest.id, a);
  }
  for (const a of local.addons || []) {
    if (a?.manifest?.id && !addonMap.has(a.manifest.id)) {
      addonMap.set(a.manifest.id, a);
    }
  }
  const mergedAddons = Array.from(addonMap.values());

  // 2. Biblioteca: une mantendo addedAt mais recente
  const libMap = new Map<string, LibraryItem>();
  for (const item of [...(cloud.library || []), ...(local.library || [])]) {
    const existing = libMap.get(item.id);
    if (!existing) {
      libMap.set(item.id, item);
    } else {
      const tNew = item.addedAt ? new Date(item.addedAt).getTime() : 0;
      const tOld = existing.addedAt ? new Date(existing.addedAt).getTime() : 0;
      if (tNew > tOld) libMap.set(item.id, item);
    }
  }
  const mergedLibrary = Array.from(libMap.values()).sort(
    (a, b) => (new Date(b.addedAt || 0).getTime() - new Date(a.addedAt || 0).getTime())
  );

  // 3. Progresso: mantém entrada mais recente por metaId
  const mergedProgress: Record<string, WatchProgress> = { ...(cloud.progress || {}) };
  for (const [metaId, entry] of Object.entries(local.progress || {})) {
    const existing = mergedProgress[metaId];
    if (!existing) {
      mergedProgress[metaId] = entry;
    } else {
      const tLocal = entry.updatedAt ? new Date(entry.updatedAt).getTime() : 0;
      const tCloud = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      if (tLocal >= tCloud) mergedProgress[metaId] = entry;
    }
  }

  // 4. watchedVideos: união sem duplicados
  const watchedVideosSet = new Set<string>([
    ...(cloud.watchedVideos || []),
    ...(local.watchedVideos || []),
  ]);

  // 5. watchedItems: mantém watchedAt mais recente
  const mergedWatchedItems: Record<string, WatchedItem> = { ...(cloud.watchedItems || {}) };
  for (const [id, item] of Object.entries(local.watchedItems || {})) {
    const existing = mergedWatchedItems[id];
    if (!existing) {
      mergedWatchedItems[id] = item;
    } else {
      const tLocal = item.watchedAt ? new Date(item.watchedAt).getTime() : 0;
      const tCloud = existing.watchedAt ? new Date(existing.watchedAt).getTime() : 0;
      if (tLocal >= tCloud) mergedWatchedItems[id] = item;
    }
  }

  // 6. Settings: prefere ajustes da nuvem preenchendo faltantes com local
  const mergedSettings = {
    ...local.settings,
    ...(cloud.settings || {}),
  };

  return {
    addons: mergedAddons.length > 0 ? mergedAddons : local.addons,
    library: mergedLibrary,
    progress: mergedProgress,
    watchedVideos: Array.from(watchedVideosSet),
    watchedItems: mergedWatchedItems,
    localFolders: local.localFolders,
    settings: mergedSettings,
  };
}
