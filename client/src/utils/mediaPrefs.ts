import type { AudioTrackInfo, SubtitleItem } from '../types/stremio';

export interface SeriesMediaPref {
  audioLang?: string;
  subtitleLang?: string;
  updatedAt: string;
}

const STORAGE_KEY = 'skull_cine_series_media_prefs_v1';
const MAX_SAVED_SERIES = 200;

const LANG_ALIASES: Record<string, string> = {
  off: 'off',
  none: 'off',
  original: 'original',
  pob: 'por',
  por: 'por',
  pt: 'por',
  'pt-br': 'por',
  'pt-pt': 'por',
  ptb: 'por',
  ptbr: 'por',
  brazilian: 'por',
  brasil: 'por',
  portugues: 'por',
  'português': 'por',
  portuguese: 'por',
  eng: 'eng',
  en: 'eng',
  'en-us': 'eng',
  'en-gb': 'eng',
  english: 'eng',
  ingles: 'eng',
  'inglês': 'eng',
  spa: 'spa',
  es: 'spa',
  'es-419': 'spa',
  'es-es': 'spa',
  spanish: 'spa',
  espanhol: 'spa',
  espanol: 'spa',
  latino: 'spa',
  jpn: 'jpn',
  ja: 'jpn',
  jp: 'jpn',
  japanese: 'jpn',
  japones: 'jpn',
  'japonês': 'jpn',
  fre: 'fre',
  fra: 'fre',
  fr: 'fre',
  french: 'fre',
  frances: 'fre',
  'francês': 'fre',
};

const TITLE_PATTERNS: Array<{ lang: string; regex: RegExp }> = [
  { lang: 'por', regex: /\b(pt-?br|portugu[eê]s|portuguese|brazilian|dublado|pob)\b/i },
  { lang: 'eng', regex: /\b(english|ingl[eê]s|en-?us|en-?gb)\b/i },
  { lang: 'spa', regex: /\b(spanish|espa[nñ]ol|espanhol|castellano|latino)\b/i },
  { lang: 'jpn', regex: /\b(japanese|japon[eê]s|nihongo)\b/i },
  { lang: 'fre', regex: /\b(french|fran[cç]ais|franc[eê]s)\b/i },
];

export function normalizeMediaLang(raw?: string): string {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return 'und';
  if (LANG_ALIASES[clean]) return LANG_ALIASES[clean];
  for (const entry of TITLE_PATTERNS) {
    if (entry.regex.test(clean)) return entry.lang;
  }
  return clean;
}

function readAllPrefs(): Record<string, SeriesMediaPref> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getSeriesMediaPref(metaId?: string): SeriesMediaPref | null {
  if (!metaId) return null;
  const all = readAllPrefs();
  return all[metaId] || null;
}

export function saveSeriesMediaPref(
  metaId: string,
  patch: Partial<Omit<SeriesMediaPref, 'updatedAt'>>
): void {
  if (!metaId) return;
  try {
    const all = readAllPrefs();
    const prev = all[metaId] || { updatedAt: new Date().toISOString() };
    all[metaId] = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    const entries = Object.entries(all);
    if (entries.length > MAX_SAVED_SERIES) {
      entries.sort((a, b) => (b[1]?.updatedAt || '').localeCompare(a[1]?.updatedAt || ''));
      const trimmed: Record<string, SeriesMediaPref> = {};
      for (const [k, v] of entries.slice(0, MAX_SAVED_SERIES)) {
        trimmed[k] = v;
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignora falha de quota/armazenamento
  }
}

function matchesLang(rawLang?: string, rawLabel?: string, targetCanonical?: string): boolean {
  if (!targetCanonical || targetCanonical === 'und') return false;
  if (normalizeMediaLang(rawLang) === targetCanonical) return true;
  if (rawLabel && normalizeMediaLang(rawLabel) === targetCanonical) return true;
  return false;
}

export function pickPreferredSubtitle(
  subtitles: SubtitleItem[],
  preferredLang?: string
): SubtitleItem | null {
  if (!preferredLang || preferredLang === 'off' || subtitles.length === 0) return null;
  const target = normalizeMediaLang(preferredLang);
  if (target === 'off' || target === 'und') return null;

  const matching = subtitles.filter((sub) => matchesLang(sub.lang, sub.label, target));
  if (matching.length === 0) return null;

  const score = (sub: SubtitleItem): number => {
    let total = 0;
    const raw = (sub.lang || '').toLowerCase();
    const label = (sub.label || '').toLowerCase();
    if (target === 'por' && (raw === 'pob' || raw === 'pt-br' || /br|brazil/i.test(label))) {
      total += 10;
    }
    if (sub.isLocal) total += 6;
    if (sub.isEmbedded) total += 4;
    if (/forced|for[cç]ada/i.test(label)) total -= 5;
    return total;
  };

  return [...matching].sort((a, b) => score(b) - score(a))[0];
}

export function pickPreferredAudioTrack(
  tracks: AudioTrackInfo[],
  preferredLang?: string
): AudioTrackInfo | null {
  if (!preferredLang || preferredLang === 'original' || tracks.length <= 1) return null;
  const target = normalizeMediaLang(preferredLang);
  if (target === 'original' || target === 'und') return null;

  const matched = tracks.find((track) => matchesLang(track.lang, track.title, target));
  if (!matched || matched.audioOrder === 0) return null;
  return matched;
}
