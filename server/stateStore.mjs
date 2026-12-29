import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_DIR = path.join(__dirname, '..', 'data');

export function getDataDir(customDir) {
  return customDir || process.env.STREMIO_DATA_DIR || DEFAULT_DATA_DIR;
}

export function createDefaultState(port = 3001) {
  return {
    addons: [
      {
        transportUrl: 'https://v3-cinemeta.strem.io/manifest.json',
        enabled: true,
        protected: false,
        installedAt: '2026-01-01T00:00:00.000Z',
        manifest: {
          id: 'com.linvo.cinemeta',
          version: '3.0.13',
          name: 'Cinemeta',
          description: 'Catálogo de filmes e séries com metadados completos do IMDb.',
          logo: 'https://v3-cinemeta.strem.io/logo.png',
          types: ['movie', 'series'],
          resources: ['catalog', 'meta', 'addon_catalog'],
          idPrefixes: ['tt'],
          catalogs: [
            {
              type: 'movie',
              id: 'top',
              name: 'Filmes Populares',
              extra: [
                { name: 'genre', options: ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller'] },
                { name: 'search' },
                { name: 'skip' },
              ],
            },
            {
              type: 'series',
              id: 'top',
              name: 'Séries Populares',
              extra: [
                { name: 'genre', options: ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller'] },
                { name: 'search' },
                { name: 'skip' },
              ],
            },
            {
              type: 'movie',
              id: 'year',
              name: 'Novos Filmes',
              extra: [{ name: 'genre' }, { name: 'skip' }],
            },
            {
              type: 'series',
              id: 'year',
              name: 'Novas Séries',
              extra: [{ name: 'genre' }, { name: 'skip' }],
            },
          ],
        },
      },
      {
        transportUrl: `http://localhost:${port}/addon/open-cinema/manifest.json`,
        enabled: true,
        protected: true,
        installedAt: '2026-01-01T00:00:01.000Z',
        manifest: {
          id: 'org.stremio.opencinema',
          version: '1.0.0',
          name: 'Open Cinema (Local)',
          description: 'Filmes e séries de domínio público e licença aberta em HD com reprodução imediata e legendas.',
          types: ['movie', 'series'],
          resources: ['catalog', 'meta', 'stream', 'subtitles'],
          idPrefixes: ['oc_'],
          catalogs: [
            {
              type: 'movie',
              id: 'open_cinema_movies',
              name: 'Cinema Livre HD',
              extra: [
                { name: 'genre', options: ['Animação', 'Ficção Científica', 'Ação', 'Aventura', 'Fantasia', 'Comédia', 'Drama'] },
                { name: 'search' },
                { name: 'skip' },
              ],
            },
            {
              type: 'series',
              id: 'open_cinema_series',
              name: 'Séries Abertas',
              extra: [
                { name: 'genre', options: ['Animação', 'Ficção Científica', 'Ação', 'Fantasia'] },
                { name: 'search' },
                { name: 'skip' },
              ],
            },
          ],
        },
      },
      {
        transportUrl: 'https://opensubtitles-v3.strem.io/manifest.json',
        enabled: true,
        protected: false,
        installedAt: '2026-01-01T00:00:02.000Z',
        manifest: {
          id: 'org.stremio.opensubtitlesv3',
          version: '1.0.0',
          name: 'OpenSubtitles v3',
          description: 'Legendas oficiais do OpenSubtitles para filmes e séries em diversos idiomas.',
          logo: 'https://www.stremio.com/website/opensubtitles.png',
          types: ['movie', 'series'],
          resources: [{ name: 'subtitles', types: ['movie', 'series'], idPrefixes: ['tt'] }],
          catalogs: [],
        },
      },
      {
        transportUrl: 'https://watchhub.strem.io/manifest.json',
        enabled: true,
        protected: false,
        installedAt: '2026-01-01T00:00:03.000Z',
        manifest: {
          id: 'org.stremio.watchhub',
          version: '1.0.0',
          name: 'WatchHub',
          description: 'Encontra onde assistir filmes e séries em plataformas oficiais de streaming.',
          types: ['movie', 'series'],
          resources: [{ name: 'stream', types: ['movie', 'series'], idPrefixes: ['tt'] }],
          catalogs: [],
        },
      },
    ],
    library: [],
    progress: {},
    watchedVideos: [],
    watchedItems: {},
    localFolders: [],
    settings: {
      language: 'pt-BR',
      audioLang: 'original',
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
      cacheMaxSizeGB: 2,
    },
  };
}

function mergeWithDefaults(parsed, defaults) {
  if (!parsed || typeof parsed !== 'object') return defaults;
  return {
    addons: Array.isArray(parsed.addons) && parsed.addons.length > 0 ? parsed.addons : defaults.addons,
    library: Array.isArray(parsed.library) ? parsed.library : [],
    progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
    watchedVideos: Array.isArray(parsed.watchedVideos) ? parsed.watchedVideos : [],
    watchedItems: parsed.watchedItems && typeof parsed.watchedItems === 'object' ? parsed.watchedItems : {},
    localFolders: Array.isArray(parsed.localFolders) ? parsed.localFolders : [],
    settings: {
      ...defaults.settings,
      ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
    },
  };
}

function normalizeOpenCinemaUrl(addons, port) {
  const localUrl = `http://127.0.0.1:${port}/addon/open-cinema/manifest.json`;
  return addons.map((addon) => {
    if (addon?.manifest?.id === 'org.stremio.opencinema') {
      return { ...addon, transportUrl: localUrl };
    }
    return addon;
  });
}

export async function loadState(port = 3001, dataDir) {
  const dir = getDataDir(dataDir);
  const stateFile = path.join(dir, 'user-state.json');
  const defaults = createDefaultState(port);
  defaults.addons = normalizeOpenCinemaUrl(defaults.addons, port);
  try {
    await fs.mkdir(dir, { recursive: true });
    const raw = await fs.readFile(stateFile, 'utf-8');
    const parsed = JSON.parse(raw);
    const merged = mergeWithDefaults(parsed, defaults);
    merged.addons = normalizeOpenCinemaUrl(merged.addons, port);
    return merged;
  } catch {
    await saveState(defaults, dir);
    return defaults;
  }
}

export async function saveState(state, dataDir) {
  const dir = getDataDir(dataDir);
  const stateFile = path.join(dir, 'user-state.json');
  await fs.mkdir(dir, { recursive: true });
  const payload = JSON.stringify(state, null, 2);
  const tmpFile = `${stateFile}.tmp`;
  try {
    await fs.writeFile(tmpFile, payload, 'utf-8');
    await fs.rename(tmpFile, stateFile);
  } catch {
    await fs.writeFile(stateFile, payload, 'utf-8');
    await fs.rm(tmpFile, { force: true }).catch(() => {});
  }
  return state;
}
