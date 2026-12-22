import { api } from './api';
import type {
  AddonDescriptor,
  AddonManifest,
  AddonStreamGroup,
  CatalogDefinition,
  ContentType,
  MetaDetail,
  MetaPreview,
  StreamItem,
  SubtitleItem,
} from '../types/stremio';

export function normalizeManifestUrl(input: string): string {
  let url = input.trim();
  if (!url) throw new Error('Informe a URL do addon.');

  if (url.startsWith('stremio://')) {
    url = 'https://' + url.slice('stremio://'.length);
  } else if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }

  const parsed = new URL(url);
  if (!parsed.pathname.endsWith('/manifest.json')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') + '/manifest.json';
  }
  return parsed.toString();
}

export function getAddonBaseUrl(transportUrl: string): string {
  return transportUrl.replace(/\/manifest\.json(\?.*)?$/i, '').replace(/\/+$/, '');
}

export async function fetchManifest(rawUrl: string): Promise<{ transportUrl: string; manifest: AddonManifest }> {
  const transportUrl = normalizeManifestUrl(rawUrl);
  const manifest = await api.proxyJson<AddonManifest>(transportUrl);
  if (!manifest || !manifest.id || !manifest.name || !Array.isArray(manifest.resources)) {
    throw new Error('O arquivo retornado não é um manifest.json válido do Stremio.');
  }
  return {
    transportUrl,
    manifest: {
      ...manifest,
      types: Array.isArray(manifest.types) ? manifest.types : [],
      catalogs: Array.isArray(manifest.catalogs) ? manifest.catalogs : [],
    },
  };
}

export function addonSupportsResource(
  manifest: AddonManifest,
  resourceName: string,
  type?: ContentType,
  id?: string
): boolean {
  const resources = manifest.resources || [];
  let matched = false;

  for (const res of resources) {
    if (typeof res === 'string') {
      if (res !== resourceName) continue;
      if (type && manifest.types?.length && !manifest.types.includes(type)) continue;
      if (id && manifest.idPrefixes?.length && !manifest.idPrefixes.some((p) => id.startsWith(p))) continue;
      matched = true;
      break;
    } else if (res && typeof res === 'object' && res.name === resourceName) {
      const types = res.types?.length ? res.types : manifest.types;
      const prefixes = res.idPrefixes?.length ? res.idPrefixes : manifest.idPrefixes;
      if (type && types?.length && !types.includes(type)) continue;
      if (id && prefixes?.length && !prefixes.some((p) => id.startsWith(p))) continue;
      matched = true;
      break;
    }
  }

  return matched;
}

export function catalogSupportsExtra(catalog: CatalogDefinition, extraName: string): boolean {
  if (catalog.extra?.some((e) => e.name === extraName)) return true;
  if (catalog.extraSupported?.includes(extraName)) return true;
  if (catalog.extraRequired?.includes(extraName)) return true;
  return false;
}

export function getCatalogGenreOptions(catalog: CatalogDefinition): string[] {
  const genreProp = catalog.extra?.find((e) => e.name === 'genre');
  return genreProp?.options || [];
}

export async function fetchCatalog(
  addon: AddonDescriptor,
  type: ContentType,
  catalogId: string,
  extras: { genre?: string; search?: string; skip?: number } = {},
  signal?: AbortSignal
): Promise<MetaPreview[]> {
  const base = getAddonBaseUrl(addon.transportUrl);
  const parts: string[] = [];
  if (extras.genre) parts.push(`genre=${encodeURIComponent(extras.genre)}`);
  if (extras.search) parts.push(`search=${encodeURIComponent(extras.search)}`);
  if (extras.skip && extras.skip > 0) parts.push(`skip=${encodeURIComponent(String(extras.skip))}`);

  const url =
    parts.length > 0
      ? `${base}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}/${parts.join('&')}.json`
      : `${base}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}.json`;

  const data = await api.proxyJson<{ metas?: MetaPreview[] }>(url, signal);
  return Array.isArray(data?.metas) ? data.metas : [];
}

export async function fetchMeta(
  addons: AddonDescriptor[],
  type: ContentType,
  id: string
): Promise<{ meta: MetaDetail | null; addonName?: string; errors: string[] }> {
  const candidates = addons.filter(
    (a) => a.enabled && addonSupportsResource(a.manifest, 'meta', type, id)
  );
  const errors: string[] = [];

  for (const addon of candidates) {
    try {
      const base = getAddonBaseUrl(addon.transportUrl);
      const url = `${base}/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
      const data = await api.proxyJson<{ meta?: MetaDetail | null }>(url);
      if (data?.meta) {
        return { meta: data.meta, addonName: addon.manifest.name, errors };
      }
    } catch (err) {
      errors.push(`${addon.manifest.name}: ${err instanceof Error ? err.message : 'erro'}`);
    }
  }

  return { meta: null, errors };
}

export async function fetchStreamsFromAllAddons(
  addons: AddonDescriptor[],
  type: ContentType,
  videoId: string
): Promise<AddonStreamGroup[]> {
  const candidates = addons.filter(
    (a) => a.enabled && addonSupportsResource(a.manifest, 'stream', type, videoId)
  );

  const results = await Promise.all(
    candidates.map(async (addon): Promise<AddonStreamGroup> => {
      try {
        const base = getAddonBaseUrl(addon.transportUrl);
        const url = `${base}/stream/${encodeURIComponent(type)}/${encodeURIComponent(videoId)}.json`;
        const data = await api.proxyJson<{ streams?: StreamItem[] }>(url);
        const streams = (Array.isArray(data?.streams) ? data.streams : []).map((stream) => ({
          ...stream,
          addonId: addon.manifest.id,
          addonName: addon.manifest.name,
        }));
        return {
          addonId: addon.manifest.id,
          addonName: addon.manifest.name,
          streams,
        };
      } catch (err) {
        return {
          addonId: addon.manifest.id,
          addonName: addon.manifest.name,
          streams: [],
          error: err instanceof Error ? err.message : 'Falha ao buscar streams',
        };
      }
    })
  );

  return results;
}

const LANG_LABELS: Record<string, string> = {
  por: 'Português',
  pob: 'Português (BR)',
  'pt-br': 'Português (BR)',
  pt: 'Português',
  eng: 'English',
  en: 'English',
  spa: 'Español',
  es: 'Español',
  fra: 'Français',
  fre: 'Français',
  fr: 'Français',
  deu: 'Deutsch',
  ger: 'Deutsch',
  de: 'Deutsch',
  ita: 'Italiano',
  it: 'Italiano',
  ara: 'العربية',
  ar: 'العربية',
  bul: 'Български',
  bg: 'Български',
  ell: 'Ελληνικά',
  gre: 'Ελληνικά',
  el: 'Ελληνικά',
  rus: 'Русский',
  ru: 'Русский',
  jpn: '日本語',
  ja: '日本語',
  kor: '한국어',
  ko: '한국어',
  zho: '中文',
  chi: '中文',
  zh: '中文',
  nld: 'Nederlands',
  dut: 'Nederlands',
  nl: 'Nederlands',
  pol: 'Polski',
  pl: 'Polski',
  tur: 'Türkçe',
  tr: 'Türkçe',
  heb: 'עברית',
  he: 'עברית',
  fin: 'Suomi',
  fi: 'Suomi',
  swe: 'Svenska',
  sv: 'Svenska',
  hun: 'Magyar',
  hu: 'Magyar',
  hrv: 'Hrvatski',
  hr: 'Hrvatski',
  ces: 'Čeština',
  cze: 'Čeština',
  cs: 'Čeština',
  ron: 'Română',
  rum: 'Română',
  ro: 'Română',
  ukr: 'Українська',
  uk: 'Українська',
  fas: 'فارسی',
  per: 'فارسی',
  fa: 'فارسی',
  hin: 'हिन्दी',
  hi: 'हिन्दी',
  ind: 'Bahasa Indonesia',
  id: 'Bahasa Indonesia',
  vie: 'Tiếng Việt',
  vi: 'Tiếng Việt',
  dan: 'Dansk',
  da: 'Dansk',
  nor: 'Norsk',
  nob: 'Norsk',
  no: 'Norsk',
  slk: 'Slovenčina',
  slo: 'Slovenčina',
  sk: 'Slovenčina',
  slv: 'Slovenščina',
  sl: 'Slovenščina',
  srp: 'Српски',
  sr: 'Српски',
  tha: 'ไทย',
  th: 'ไทย',
  und: 'Desconhecido',
};

export function formatSubtitleLang(lang: string): string {
  const key = (lang || '').trim().toLowerCase();
  return LANG_LABELS[key] || (lang ? lang.toUpperCase() : 'Desconhecido');
}

export async function fetchSubtitlesFromAllAddons(
  addons: AddonDescriptor[],
  type: ContentType,
  videoId: string,
  preferredLang = 'por'
): Promise<SubtitleItem[]> {
  const candidates = addons.filter(
    (a) => a.enabled && addonSupportsResource(a.manifest, 'subtitles', type, videoId)
  );

  const settled = await Promise.all(
    candidates.map(async (addon) => {
      try {
        const base = getAddonBaseUrl(addon.transportUrl);
        const url = `${base}/subtitles/${encodeURIComponent(type)}/${encodeURIComponent(videoId)}.json`;
        const data = await api.proxyJson<{ subtitles?: SubtitleItem[] }>(url);
        return (Array.isArray(data?.subtitles) ? data.subtitles : []).map((sub, idx) => ({
          ...sub,
          id: sub.id || `${addon.manifest.id}_${idx}`,
          lang: (sub.lang || 'und').toLowerCase(),
          addonName: addon.manifest.name,
          label: formatSubtitleLang(sub.lang || 'und'),
        }));
      } catch {
        return [] as SubtitleItem[];
      }
    })
  );

  const seen = new Set<string>();
  const flat: SubtitleItem[] = [];
  for (const list of settled) {
    for (const sub of list) {
      if (!sub.url || seen.has(sub.url)) continue;
      seen.add(sub.url);
      flat.push(sub);
    }
  }

  const pref = preferredLang.toLowerCase();
  const rankLang = (lang: string): number => {
    const l = lang.toLowerCase();
    if (l === 'pob' || l === 'pt-br') return 0;
    if (l === pref || l.startsWith('po') || l.startsWith('pt')) return 1;
    if (l.startsWith('en')) return 2;
    return 3;
  };

  flat.sort((a, b) => {
    const diff = rankLang(a.lang) - rankLang(b.lang);
    if (diff !== 0) return diff;
    return formatSubtitleLang(a.lang).localeCompare(formatSubtitleLang(b.lang), 'pt-BR');
  });

  return flat;
}

export interface SearchGroup {
  addonId: string;
  addonName: string;
  catalogId: string;
  catalogName: string;
  type: ContentType;
  items: MetaPreview[];
  error?: string;
}

export async function searchAcrossAddons(addons: AddonDescriptor[], query: string): Promise<SearchGroup[]> {
  const targets: Array<{ addon: AddonDescriptor; catalog: CatalogDefinition }> = [];

  for (const addon of addons) {
    if (!addon.enabled) continue;
    for (const catalog of addon.manifest.catalogs || []) {
      if (catalogSupportsExtra(catalog, 'search')) {
        targets.push({ addon, catalog });
      }
    }
  }

  const groups = await Promise.all(
    targets.map(async ({ addon, catalog }): Promise<SearchGroup> => {
      try {
        const items = await fetchCatalog(addon, catalog.type, catalog.id, { search: query });
        return {
          addonId: addon.manifest.id,
          addonName: addon.manifest.name,
          catalogId: catalog.id,
          catalogName: catalog.name || catalog.id,
          type: catalog.type,
          items,
        };
      } catch (err) {
        return {
          addonId: addon.manifest.id,
          addonName: addon.manifest.name,
          catalogId: catalog.id,
          catalogName: catalog.name || catalog.id,
          type: catalog.type,
          items: [],
          error: err instanceof Error ? err.message : 'Erro na busca',
        };
      }
    })
  );

  return groups;
}

export function isDirectVideoUrl(value: string): boolean {
  return /^https?:\/\/.+/i.test(value.trim());
}

export function isMagnetUrl(value: string): boolean {
  return /^magnet:\?xt=urn:btih:/i.test(value.trim());
}

export function extractInfoHashFromMagnet(magnet: string): string | undefined {
  const m = magnet.match(/btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/i);
  return m?.[1]?.toLowerCase();
}

export type StreamQualityTier = '4k' | '1080p' | '720p' | 'sd' | 'unknown';
export type PreferredQualityMode = '1080p' | '720p' | '4k' | 'original';

export function detectStreamQuality(stream: StreamItem): StreamQualityTier {
  const haystack = [
    stream.name || '',
    stream.title || '',
    stream.description || '',
    stream.behaviorHints?.filename || '',
    stream.url || '',
  ].join(' ');

  if (/(2160p|4k|\buhd\b)/i.test(haystack)) return '4k';
  if (/(1080p|\bfhd\b|full\s*hd)/i.test(haystack)) return '1080p';
  if (/(720p|\bhd\b)/i.test(haystack)) return '720p';
  if (/(480p|360p|\bsd\b|\bcam\b|hdcam|\bts\b)/i.test(haystack)) return 'sd';
  return 'unknown';
}

const QUALITY_RANK_MAPS: Record<Exclude<PreferredQualityMode, 'original'>, Record<StreamQualityTier, number>> = {
  '1080p': { '1080p': 0, '720p': 1, unknown: 2, '4k': 3, sd: 4 },
  '720p': { '720p': 0, '1080p': 1, unknown: 2, sd: 3, '4k': 4 },
  '4k': { '4k': 0, '1080p': 1, '720p': 2, unknown: 3, sd: 4 },
};

export function sortStreamsByPreferredQuality(
  streams: StreamItem[],
  preferred: PreferredQualityMode = '1080p'
): StreamItem[] {
  if (preferred === 'original') return [...streams];
  const rankMap = QUALITY_RANK_MAPS[preferred] || QUALITY_RANK_MAPS['1080p'];
  return streams
    .map((stream, index) => ({ stream, index, rank: rankMap[detectStreamQuality(stream)] }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.stream);
}

export function needsInternalTranscodeHint(stream: StreamItem): boolean {
  const haystack = [
    stream.behaviorHints?.filename || '',
    stream.url || '',
    stream.title || '',
    stream.name || '',
    stream.description || '',
  ].join(' ');
  return /\.(mkv|avi|wmv|flv|ts|m2ts)(\?|$)/i.test(haystack) || /\b(hevc|x265|h\.?265|ac3|e-?ac3|ddp?5\.1|dts|truehd|atmos)\b/i.test(haystack);
}

export function getPreferredPlaybackTier(stream: StreamItem): 'direct' | 'remux' | 'transcode' {
  const haystack = [
    stream.behaviorHints?.filename || '',
    stream.url || '',
    stream.title || '',
    stream.name || '',
    stream.description || '',
  ].join(' ');

  // Codecs de vídeo que o Chromium/Electron frequentemente não decodifica ou falha HDR/DV
  if (/\b(hevc|x265|h\.?265|xvid|divx|mpeg2|dolby\s*vision|\bdv\b|hdr10\+?)\b/i.test(haystack) || /\.(avi|wmv|flv)(\?|$)/i.test(haystack)) {
    return 'transcode';
  }

  // Containers ou áudios onde apenas remux (-c:v copy + áudio AAC) é ultra rápido
  if (/\.(mkv|ts|m2ts)(\?|$)/i.test(haystack) || /\b(ac3|e-?ac3|eac3|ddp?5\.1|dd5\.1|dts|truehd|atmos)\b/i.test(haystack)) {
    return 'remux';
  }

  // MP4 ou WebM limpo (inclusive torrent MP4 H.264/AAC) toca direto sem FFmpeg
  if (/\.(mp4|webm|m4v)(\?|$)/i.test(haystack)) {
    return 'direct';
  }

  // Torrent sem extensão clara no título: tenta remux rápido primeiro (cai para transcode se precisar)
  if (stream.infoHash) {
    return 'remux';
  }

  return 'direct';
}
