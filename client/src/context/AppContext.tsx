import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import type {
  AddonDescriptor,
  AddonManifest,
  LibraryItem,
  ServerHealth,
  UserSettings,
  UserState,
  WatchedItem,
  WatchProgress,
} from '../types/stremio';

const STORAGE_KEY = 'o_stremio_so_que_melhor_state_v1';

const FALLBACK_SETTINGS: UserSettings = {
  language: 'pt-BR',
  subtitleLang: 'por',
  subtitleSize: 100,
  subtitleColor: '#ffffff',
  subtitleBgOpacity: 0.65,
  subtitleOffset: 0,
  subtitleVerticalPos: 5,
  autoplayNext: true,
  defaultVolume: 1,
  playbackRate: 1,
  preferredQuality: '1080p',
};

const FALLBACK_STATE: UserState = {
  addons: [
    {
      transportUrl: 'http://localhost:3001/addon/open-cinema/manifest.json',
      enabled: true,
      protected: true,
      installedAt: '2026-01-01T00:00:00.000Z',
      manifest: {
        id: 'org.stremio.opencinema',
        version: '1.0.0',
        name: 'Open Cinema (Local)',
        description: 'Filmes e séries de domínio público e licença aberta em HD.',
        types: ['movie', 'series'],
        resources: ['catalog', 'meta', 'stream', 'subtitles'],
        idPrefixes: ['oc_'],
        catalogs: [
          {
            type: 'movie',
            id: 'open_cinema_movies',
            name: 'Cinema Livre HD',
            extra: [{ name: 'genre', options: ['Animação', 'Ficção Científica', 'Ação', 'Aventura', 'Fantasia', 'Comédia', 'Drama'] }, { name: 'search' }, { name: 'skip' }],
          },
          {
            type: 'series',
            id: 'open_cinema_series',
            name: 'Séries Abertas',
            extra: [{ name: 'genre', options: ['Animação', 'Ficção Científica', 'Ação', 'Fantasia'] }, { name: 'search' }, { name: 'skip' }],
          },
        ],
      },
    },
  ],
  library: [],
  progress: {},
  watchedVideos: [],
  watchedItems: {},
  localFolders: [],
  settings: FALLBACK_SETTINGS,
};

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  state: UserState;
  loading: boolean;
  serverHealth: ServerHealth;
  refreshHealth: () => Promise<void>;
  installAddon: (transportUrl: string, manifest: AddonManifest) => void;
  uninstallAddon: (addonId: string) => void;
  toggleAddon: (addonId: string) => void;
  moveAddon: (addonId: string, direction: 'up' | 'down') => void;
  toggleLibrary: (item: Omit<LibraryItem, 'addedAt'>) => void;
  isInLibrary: (id: string) => boolean;
  updateProgress: (entry: WatchProgress) => void;
  removeProgress: (metaId: string) => void;
  toggleWatched: (videoId: string, itemMeta?: Omit<WatchedItem, 'watchedAt'>) => void;
  removeWatchedItem: (metaId: string) => void;
  isWatched: (videoId: string) => boolean;
  addLocalFolder: (folderPath: string) => void;
  removeLocalFolder: (folderPath: string) => void;
  updateSettings: (partial: Partial<UserSettings>) => void;
  importBackup: (json: string) => void;
  exportBackup: () => string;
  resetDefaults: () => Promise<void>;
  toast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<UserState>(FALLBACK_STATE);
  const [loading, setLoading] = useState(true);
  const [serverHealth, setServerHealth] = useState<ServerHealth>({ ok: false });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const toastCounterRef = useRef(1);

  const toast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = toastCounterRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const health = await api.getHealth();
      setServerHealth(health);
    } catch {
      setServerHealth({ ok: false });
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [healthRes, remoteState] = await Promise.allSettled([api.getHealth(), api.getState()]);
        if (!active) return;

        if (healthRes.status === 'fulfilled') {
          setServerHealth(healthRes.value);
        } else {
          setServerHealth({ ok: false });
        }

        if (remoteState.status === 'fulfilled' && remoteState.value) {
          setState(remoteState.value);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(remoteState.value));
        } else {
          const cached = localStorage.getItem(STORAGE_KEY);
          if (cached) {
            try {
              setState(JSON.parse(cached) as UserState);
            } catch {
              setState(FALLBACK_STATE);
            }
          }
        }
      } finally {
        if (active) {
          hydratedRef.current = true;
          setLoading(false);
        }
      }
    };
    init();

    const interval = window.setInterval(refreshHealth, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [refreshHealth]);

  const persistState = useCallback((next: UserState) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (!hydratedRef.current) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      api.saveState(next).catch(() => {
        // fallback já foi salvo no localStorage
      });
    }, 300);
  }, []);

  const updateState = useCallback(
    (updater: (prev: UserState) => UserState) => {
      setState((prev) => {
        const next = updater(prev);
        persistState(next);
        return next;
      });
    },
    [persistState]
  );

  const installAddon = useCallback(
    (transportUrl: string, manifest: AddonManifest) => {
      updateState((prev) => {
        const existingIdx = prev.addons.findIndex(
          (a) => a.manifest.id === manifest.id || a.transportUrl === transportUrl
        );
        const descriptor: AddonDescriptor = {
          transportUrl,
          manifest,
          enabled: true,
          protected: false,
          installedAt: new Date().toISOString(),
        };
        if (existingIdx >= 0) {
          const copy = [...prev.addons];
          copy[existingIdx] = { ...descriptor, protected: copy[existingIdx].protected };
          return { ...prev, addons: copy };
        }
        return { ...prev, addons: [...prev.addons, descriptor] };
      });
      toast(`Addon "${manifest.name}" instalado!`, 'success');
    },
    [updateState, toast]
  );

  const uninstallAddon = useCallback(
    (addonId: string) => {
      updateState((prev) => ({
        ...prev,
        addons: prev.addons.filter((a) => a.manifest.id !== addonId || a.protected),
      }));
      toast('Addon removido.', 'info');
    },
    [updateState, toast]
  );

  const toggleAddon = useCallback(
    (addonId: string) => {
      updateState((prev) => ({
        ...prev,
        addons: prev.addons.map((a) =>
          a.manifest.id === addonId ? { ...a, enabled: !a.enabled } : a
        ),
      }));
    },
    [updateState]
  );

  const moveAddon = useCallback(
    (addonId: string, direction: 'up' | 'down') => {
      updateState((prev) => {
        const idx = prev.addons.findIndex((a) => a.manifest.id === addonId);
        if (idx === -1) return prev;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= prev.addons.length) return prev;
        const copy = [...prev.addons];
        const [item] = copy.splice(idx, 1);
        copy.splice(targetIdx, 0, item);
        return { ...prev, addons: copy };
      });
    },
    [updateState]
  );

  const toggleLibrary = useCallback(
    (item: Omit<LibraryItem, 'addedAt'>) => {
      let added = false;
      updateState((prev) => {
        const exists = prev.library.some((entry) => entry.id === item.id);
        if (exists) {
          added = false;
          return { ...prev, library: prev.library.filter((entry) => entry.id !== item.id) };
        }
        added = true;
        return {
          ...prev,
          library: [{ ...item, addedAt: new Date().toISOString() }, ...prev.library],
        };
      });
      toast(added ? `"${item.name}" adicionado à Biblioteca.` : `"${item.name}" removido da Biblioteca.`, added ? 'success' : 'info');
    },
    [updateState, toast]
  );

  const isInLibrary = useCallback((id: string) => state.library.some((item) => item.id === id), [state.library]);

  const updateProgress = useCallback(
    (entry: WatchProgress) => {
      updateState((prev) => {
        const nextWatched = new Set(prev.watchedVideos);
        const completed = Boolean(entry.watched || (entry.duration > 30 && entry.currentTime / entry.duration >= 0.92));
        const nextWatchedItems: Record<string, WatchedItem> = { ...(prev.watchedItems || {}) };
        if (completed) {
          nextWatched.add(entry.videoId);
          const existing = nextWatchedItems[entry.metaId];
          nextWatchedItems[entry.metaId] = {
            id: entry.metaId,
            type: entry.type,
            name: entry.name || existing?.name || entry.metaId,
            poster: entry.poster || existing?.poster,
            background: entry.background || existing?.background,
            releaseInfo: existing?.releaseInfo,
            imdbRating: existing?.imdbRating,
            watchedAt: entry.updatedAt || new Date().toISOString(),
          };
        }
        return {
          ...prev,
          progress: {
            ...prev.progress,
            [entry.metaId]: entry,
          },
          watchedVideos: Array.from(nextWatched),
          watchedItems: nextWatchedItems,
        };
      });
    },
    [updateState]
  );

  const removeProgress = useCallback(
    (metaId: string) => {
      updateState((prev) => {
        const next = { ...prev.progress };
        delete next[metaId];
        return { ...prev, progress: next };
      });
    },
    [updateState]
  );

  const toggleWatched = useCallback(
    (videoId: string, itemMeta?: Omit<WatchedItem, 'watchedAt'>) => {
      updateState((prev) => {
        const exists = prev.watchedVideos.includes(videoId);
        const nextWatchedVideos = exists
          ? prev.watchedVideos.filter((v) => v !== videoId)
          : [...prev.watchedVideos, videoId];
        const nextWatchedItems: Record<string, WatchedItem> = { ...(prev.watchedItems || {}) };

        if (itemMeta) {
          if (exists) {
            const hasOther = nextWatchedVideos.some(
              (v) => v === itemMeta.id || v.startsWith(`${itemMeta.id}:`)
            );
            if (!hasOther) {
              delete nextWatchedItems[itemMeta.id];
            }
          } else {
            nextWatchedItems[itemMeta.id] = {
              ...itemMeta,
              watchedAt: new Date().toISOString(),
            };
          }
        }

        return {
          ...prev,
          watchedVideos: nextWatchedVideos,
          watchedItems: nextWatchedItems,
        };
      });
    },
    [updateState]
  );

  const removeWatchedItem = useCallback(
    (metaId: string) => {
      updateState((prev) => {
        const nextWatchedVideos = prev.watchedVideos.filter(
          (v) => v !== metaId && !v.startsWith(`${metaId}:`)
        );
        const nextWatchedItems: Record<string, WatchedItem> = { ...(prev.watchedItems || {}) };
        delete nextWatchedItems[metaId];

        const nextProgress = { ...prev.progress };
        const prog = nextProgress[metaId];
        if (
          prog &&
          (prog.watched || (prog.duration > 30 && prog.currentTime / prog.duration >= 0.92))
        ) {
          delete nextProgress[metaId];
        }

        return {
          ...prev,
          watchedVideos: nextWatchedVideos,
          watchedItems: nextWatchedItems,
          progress: nextProgress,
        };
      });
    },
    [updateState]
  );

  const isWatched = useCallback((videoId: string) => state.watchedVideos.includes(videoId), [state.watchedVideos]);

  const addLocalFolder = useCallback(
    (folderPath: string) => {
      const clean = folderPath.trim();
      if (!clean) return;
      updateState((prev) => {
        if (prev.localFolders.includes(clean)) return prev;
        return { ...prev, localFolders: [...prev.localFolders, clean] };
      });
    },
    [updateState]
  );

  const removeLocalFolder = useCallback(
    (folderPath: string) => {
      updateState((prev) => ({
        ...prev,
        localFolders: prev.localFolders.filter((f) => f !== folderPath),
      }));
    },
    [updateState]
  );

  const updateSettings = useCallback(
    (partial: Partial<UserSettings>) => {
      updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...partial },
      }));
    },
    [updateState]
  );

  const importBackup = useCallback(
    (json: string) => {
      const parsed = JSON.parse(json) as Partial<UserState>;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.addons)) {
        throw new Error('Arquivo de backup inválido.');
      }
      updateState((prev) => ({
        addons: parsed.addons || prev.addons,
        library: Array.isArray(parsed.library) ? parsed.library : prev.library,
        progress: parsed.progress || prev.progress,
        watchedVideos: Array.isArray(parsed.watchedVideos) ? parsed.watchedVideos : prev.watchedVideos,
        watchedItems:
          parsed.watchedItems && typeof parsed.watchedItems === 'object'
            ? parsed.watchedItems
            : prev.watchedItems || {},
        localFolders: Array.isArray(parsed.localFolders) ? parsed.localFolders : prev.localFolders,
        settings: { ...FALLBACK_SETTINGS, ...(parsed.settings || {}) },
      }));
      toast('Backup importado com sucesso!', 'success');
    },
    [updateState, toast]
  );

  const exportBackup = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const resetDefaults = useCallback(async () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(FALLBACK_STATE);
    toast('Configurações restauradas para o padrão.', 'info');
  }, [toast]);

  return (
    <AppContext.Provider
      value={{
        state,
        loading,
        serverHealth,
        refreshHealth,
        installAddon,
        uninstallAddon,
        toggleAddon,
        moveAddon,
        toggleLibrary,
        isInLibrary,
        updateProgress,
        removeProgress,
        toggleWatched,
        removeWatchedItem,
        isWatched,
        addLocalFolder,
        removeLocalFolder,
        updateSettings,
        importBackup,
        exportBackup,
        resetDefaults,
        toast,
      }}
    >
      {children}
      <div className="toast-container" aria-live="polite">
        {toasts.map((item) => (
          <div key={item.id} className={`toast toast--${item.tone}`}>
            {item.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
