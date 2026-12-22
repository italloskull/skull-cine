import {
  catalogSupportsExtra,
  fetchCatalog,
  fetchMeta,
  getCatalogGenreOptions,
} from './addonClient';
import { consolidateWatchedItems, getWatchedMetaIdSet } from '../utils/watched';
import type {
  AddonDescriptor,
  CatalogDefinition,
  ContentType,
  MetaDetail,
  MetaPreview,
  UserState,
} from '../types/stremio';

export interface RecommendedItem extends MetaPreview {
  score: number;
  matchPercent: number;
  matchedGenres: string[];
  canonicalGenres: string[];
  matchedSeedName?: string;
  matchedSeedId?: string;
  reason: string;
  yearNum?: number;
}

export interface SeedRecommendationRow {
  seedId: string;
  seedType: ContentType;
  seedName: string;
  seedGenres: string[];
  items: RecommendedItem[];
}

export interface RecommendationResult {
  items: RecommendedItem[];
  seedRows: SeedRecommendationRow[];
  topGenres: Array<{ key: string; label: string; weight: number }>;
  seedCount: number;
}

interface SeedProfile {
  id: string;
  type: ContentType;
  name: string;
  weight: number;
  genres: string[];
  directors: string[];
  cast: string[];
  keywords: Set<string>;
  year?: number;
}

interface CandidateExtras {
  director?: string[];
  cast?: string[];
}

const GENRE_LABELS: Record<string, string> = {
  action: 'Ação',
  adventure: 'Aventura',
  animation: 'Animação',
  biography: 'Biografia',
  comedy: 'Comédia',
  crime: 'Crime',
  documentary: 'Documentário',
  drama: 'Drama',
  family: 'Família',
  fantasy: 'Fantasia',
  'film-noir': 'Noir',
  history: 'História',
  horror: 'Terror',
  music: 'Música',
  musical: 'Musical',
  mystery: 'Mistério',
  reality: 'Reality',
  romance: 'Romance',
  'sci-fi': 'Ficção Científica',
  short: 'Curta',
  sport: 'Esporte',
  thriller: 'Suspense',
  war: 'Guerra',
  western: 'Faroeste',
};

const GENRE_ALIASES: Record<string, string> = {
  action: 'action',
  acao: 'action',
  'action & adventure': 'action',
  adventure: 'adventure',
  aventura: 'adventure',
  animation: 'animation',
  animacao: 'animation',
  anime: 'animation',
  biography: 'biography',
  biografia: 'biography',
  comedy: 'comedy',
  comedia: 'comedy',
  crime: 'crime',
  documentary: 'documentary',
  documentario: 'documentary',
  drama: 'drama',
  family: 'family',
  familia: 'family',
  fantasy: 'fantasy',
  fantasia: 'fantasy',
  'film-noir': 'film-noir',
  noir: 'film-noir',
  history: 'history',
  historia: 'history',
  horror: 'horror',
  terror: 'horror',
  music: 'music',
  musica: 'music',
  musical: 'musical',
  mystery: 'mystery',
  misterio: 'mystery',
  'reality-tv': 'reality',
  reality: 'reality',
  romance: 'romance',
  'sci-fi': 'sci-fi',
  'science fiction': 'sci-fi',
  scifi: 'sci-fi',
  'sci-fi & fantasy': 'sci-fi',
  'ficcao cientifica': 'sci-fi',
  ficcao: 'sci-fi',
  short: 'short',
  curta: 'short',
  sport: 'sport',
  sports: 'sport',
  esporte: 'sport',
  thriller: 'thriller',
  suspense: 'thriller',
  war: 'war',
  guerra: 'war',
  'war & politics': 'war',
  western: 'western',
  faroeste: 'western',
};

const STOPWORDS = new Set([
  // EN
  'about', 'after', 'again', 'against', 'along', 'always', 'among', 'around', 'away',
  'back', 'because', 'been', 'before', 'being', 'between', 'both', 'cannot', 'could',
  'does', 'doing', 'done', 'down', 'during', 'each', 'even', 'every', 'finds', 'first',
  'from', 'getting', 'give', 'goes', 'good', 'great', 'have', 'having', 'here', 'himself',
  'herself', 'high', 'home', 'into', 'just', 'keep', 'know', 'last', 'later', 'life',
  'like', 'little', 'live', 'lives', 'long', 'look', 'made', 'make', 'makes', 'many',
  'more', 'most', 'much', 'must', 'name', 'near', 'need', 'never', 'next', 'only',
  'other', 'over', 'part', 'people', 'place', 'same', 'self', 'show', 'since', 'some',
  'soon', 'still', 'story', 'such', 'take', 'takes', 'team', 'than', 'that', 'their',
  'them', 'then', 'there', 'these', 'they', 'thing', 'things', 'this', 'those', 'though',
  'three', 'through', 'time', 'together', 'told', 'took', 'turn', 'turns', 'under',
  'until', 'upon', 'very', 'want', 'well', 'were', 'what', 'when', 'where', 'which',
  'while', 'will', 'with', 'within', 'without', 'work', 'world', 'would', 'year', 'years',
  'young', 'your', 'series', 'film', 'movie', 'follow', 'follows', 'based', 'true',
  'become', 'becomes', 'becoming', 'begin', 'begins', 'discover', 'discovers', 'forced',
  'friend', 'friends', 'group', 'help', 'hidden', 'journey', 'known', 'learns', 'local',
  'man', 'men', 'woman', 'women', 'family', 'father', 'mother', 'brother', 'sister',
  'love', 'past', 'secret', 'secrets', 'town', 'city', 'new', 'old', 'one', 'two',
  // PT-BR
  'para', 'como', 'mais', 'sobre', 'entre', 'depois', 'antes', 'onde', 'quando',
  'quem', 'qual', 'quais', 'esta', 'este', 'esse', 'essa', 'isso', 'aquilo', 'aquele',
  'aquela', 'eles', 'elas', 'voce', 'voces', 'nosso', 'nossa', 'seus', 'suas', 'toda',
  'todo', 'todos', 'todas', 'muito', 'muita', 'muitos', 'muitas', 'mesmo', 'ainda',
  'agora', 'apenas', 'pode', 'podem', 'fazer', 'feito', 'sido', 'esta', 'estao', 'sera',
  'foram', 'eram', 'tinha', 'tendo', 'vida', 'mundo', 'historia', 'anos', 'tempo',
  'apos', 'contra', 'durante', 'pelos', 'pelas', 'num', 'numa', 'uma', 'uns',
  'umas', 'com', 'sem', 'por', 'que', 'dos', 'das', 'nos', 'nas', 'ao', 'aos', 'filme',
  'serie', 'junto', 'descobre', 'precisa', 'tentando', 'busca', 'novo', 'nova', 'novos',
]);

const metaCache = new Map<string, MetaDetail | null>();
const resultCache = new Map<string, RecommendationResult>();

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeGenreKey(raw: string): string | null {
  const cleaned = stripAccents(raw);
  if (!cleaned) return null;
  if (GENRE_ALIASES[cleaned]) return GENRE_ALIASES[cleaned];
  for (const [alias, key] of Object.entries(GENRE_ALIASES)) {
    if (cleaned === alias || cleaned.includes(alias)) {
      return key;
    }
  }
  return cleaned;
}

export function formatGenreLabel(genre: string): string {
  const key = normalizeGenreKey(genre) || stripAccents(genre);
  if (GENRE_LABELS[key]) return GENRE_LABELS[key];
  return genre.trim()
    ? genre.trim().charAt(0).toUpperCase() + genre.trim().slice(1)
    : genre;
}

function matchCatalogGenreOption(catalogOptions: string[], canonicalKey: string): string | undefined {
  for (const option of catalogOptions) {
    if (normalizeGenreKey(option) === canonicalKey) {
      return option;
    }
  }
  return undefined;
}

function parseYear(raw?: string | number): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  const match = String(raw).match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : undefined;
}

function parseImdbRating(raw?: string | number): number | null {
  if (raw === undefined || raw === null) return null;
  const parsed = parseFloat(String(raw).replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function extractKeywords(text?: string): Set<string> {
  const out = new Set<string>();
  if (!text) return out;
  const tokens = stripAccents(text).split(/[^a-z0-9]+/);
  for (const token of tokens) {
    if (token.length < 4) continue;
    if (/^\d+$/.test(token)) continue;
    if (STOPWORDS.has(token)) continue;
    out.add(token);
    if (out.size >= 36) break;
  }
  return out;
}

function normalizePerson(name: string): string {
  return stripAccents(name).replace(/\s+/g, ' ');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

async function fetchSeedMetaCached(
  addons: AddonDescriptor[],
  type: ContentType,
  id: string,
  inferred?: boolean
): Promise<MetaDetail | null> {
  const cacheKey = `${type}:${id}`;
  if (metaCache.has(cacheKey)) {
    return metaCache.get(cacheKey) ?? null;
  }

  let res = await fetchMeta(addons, type, id);
  if (!res.meta && inferred) {
    const fallbackType: ContentType = type === 'series' ? 'movie' : 'series';
    const altKey = `${fallbackType}:${id}`;
    if (metaCache.has(altKey)) {
      const cachedAlt = metaCache.get(altKey) ?? null;
      metaCache.set(cacheKey, cachedAlt);
      return cachedAlt;
    }
    res = await fetchMeta(addons, fallbackType, id);
    if (res.meta) {
      metaCache.set(altKey, res.meta);
    }
  }

  metaCache.set(cacheKey, res.meta ?? null);
  return res.meta ?? null;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;

  const run = async () => {
    while (nextIdx < items.length) {
      const current = nextIdx++;
      results[current] = await worker(items[current], current);
    }
  };

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(workers);
  return results;
}

function pickBestCatalogsForType(
  addons: AddonDescriptor[],
  type: 'movie' | 'series'
): Array<{ addon: AddonDescriptor; catalog: CatalogDefinition }> {
  const found: Array<{ addon: AddonDescriptor; catalog: CatalogDefinition }> = [];
  for (const addon of addons) {
    if (!addon.enabled) continue;
    for (const catalog of addon.manifest.catalogs || []) {
      if (catalog.type !== type) continue;
      found.push({ addon, catalog });
    }
  }

  // Preferir catálogos que suportam filtro por gênero e que são "top"
  found.sort((a, b) => {
    const aGenre = catalogSupportsExtra(a.catalog, 'genre') ? 1 : 0;
    const bGenre = catalogSupportsExtra(b.catalog, 'genre') ? 1 : 0;
    if (bGenre !== aGenre) return bGenre - aGenre;
    const aTop = a.catalog.id.toLowerCase() === 'top' ? 1 : 0;
    const bTop = b.catalog.id.toLowerCase() === 'top' ? 1 : 0;
    return bTop - aTop;
  });

  // Limitar a 1 catálogo preferencial por addon para evitar duplicação excessiva
  const seenAddon = new Set<string>();
  const picked: Array<{ addon: AddonDescriptor; catalog: CatalogDefinition }> = [];
  for (const entry of found) {
    if (seenAddon.has(entry.addon.manifest.id)) continue;
    seenAddon.add(entry.addon.manifest.id);
    picked.push(entry);
    if (picked.length >= 3) break;
  }
  return picked;
}

function computePairwiseSimilarity(
  candidateGenres: string[],
  candidateDirectors: string[],
  candidateCast: string[],
  candidateKeywords: Set<string>,
  candidateYear: number | undefined,
  candidateType: ContentType,
  seed: SeedProfile
): { score: number; sharedGenres: string[] } {
  const seedGenreSet = new Set(seed.genres);
  const sharedGenres = candidateGenres.filter((g) => seedGenreSet.has(g));

  let score = 0;
  // Sobreposição de gêneros com bônus forte para múltiplos gêneros em comum
  score += sharedGenres.length * 14;
  if (sharedGenres.length >= 2) {
    score += 12;
  }
  if (sharedGenres.length >= 3) {
    score += 8;
  }

  // Diretor e elenco quando disponíveis
  if (candidateDirectors.length > 0 && seed.directors.length > 0) {
    const seedDirs = new Set(seed.directors);
    if (candidateDirectors.some((d) => seedDirs.has(d))) {
      score += 24;
    }
  }
  if (candidateCast.length > 0 && seed.cast.length > 0) {
    const seedCastSet = new Set(seed.cast);
    let castHits = 0;
    for (const person of candidateCast) {
      if (seedCastSet.has(person)) castHits += 1;
    }
    score += Math.min(20, castHits * 10);
  }

  // Palavras-chave da sinopse
  if (candidateKeywords.size > 0 && seed.keywords.size > 0) {
    let kwHits = 0;
    for (const kw of candidateKeywords) {
      if (seed.keywords.has(kw)) kwHits += 1;
    }
    score += Math.min(16, kwHits * 4);
  }

  // Proximidade de época
  if (candidateYear && seed.year && Math.abs(candidateYear - seed.year) <= 10) {
    score += 3;
  }

  // Leve preferência pelo mesmo tipo (filme->filme, série->série) sem bloquear crossover
  if (candidateType === seed.type && score > 0) {
    score += 3;
  }

  return { score: score * seed.weight, sharedGenres };
}

function buildCacheKey(watchedIds: string[], addons: AddonDescriptor[]): string {
  const catalogAddons = addons
    .filter((a) => a.enabled && (a.manifest.catalogs || []).some((c) => c.type === 'movie' || c.type === 'series'))
    .map((a) => `${a.manifest.id}:${(a.manifest.catalogs || []).length}`)
    .sort()
    .join(',');
  return `${[...watchedIds].sort().join('|')}::${catalogAddons}`;
}

export async function generateRecommendations(
  state: UserState,
  options?: { forceRefresh?: boolean }
): Promise<RecommendationResult> {
  const watchedList = consolidateWatchedItems(state);
  if (watchedList.length === 0) {
    return { items: [], seedRows: [], topGenres: [], seedCount: 0 };
  }

  const watchedIdSet = getWatchedMetaIdSet(state);
  const recentSeeds = watchedList.slice(0, 15);
  const cacheKey = buildCacheKey(
    recentSeeds.map((s) => `${s.type}:${s.id}`),
    state.addons
  );

  if (!options?.forceRefresh && resultCache.has(cacheKey)) {
    return resultCache.get(cacheKey)!;
  }

  // 1. Buscar metadados completos dos títulos assistidos recentemente
  const fetchedMetas = await mapWithConcurrency(recentSeeds, 5, (seed) =>
    fetchSeedMetaCached(state.addons, seed.type, seed.id, seed.inferred).catch(() => null)
  );

  const seedProfiles: SeedProfile[] = [];
  const genreWeights = new Map<string, number>();
  const globalDirectors = new Set<string>();
  const globalCast = new Set<string>();
  const globalKeywords = new Map<string, number>();

  for (let i = 0; i < recentSeeds.length; i++) {
    const seed = recentSeeds[i];
    const meta = fetchedMetas[i];
    if (!meta) continue;

    // Peso decrescente suave por recência: 1.0 (mais recente) até 0.6
    const recencyWeight =
      recentSeeds.length > 1 ? 1.0 - (i / (recentSeeds.length - 1)) * 0.4 : 1.0;

    const genres: string[] = [];
    const seenGenres = new Set<string>();
    for (const g of meta.genres || []) {
      const key = normalizeGenreKey(g);
      if (!key || seenGenres.has(key)) continue;
      seenGenres.add(key);
      genres.push(key);
      genreWeights.set(key, (genreWeights.get(key) || 0) + recencyWeight);
    }

    const directors = (meta.director || []).map(normalizePerson).filter(Boolean);
    const cast = (meta.cast || []).slice(0, 5).map(normalizePerson).filter(Boolean);
    const keywords = extractKeywords(meta.description);

    for (const d of directors) globalDirectors.add(d);
    for (const c of cast) globalCast.add(c);
    for (const kw of keywords) {
      globalKeywords.set(kw, (globalKeywords.get(kw) || 0) + recencyWeight);
    }

    seedProfiles.push({
      id: meta.id || seed.id,
      type: meta.type || seed.type,
      name: meta.name || seed.name,
      weight: recencyWeight,
      genres,
      directors,
      cast,
      keywords,
      year: parseYear(meta.releaseInfo || meta.year || seed.releaseInfo),
    });
  }

  const topGenres = Array.from(genreWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([key, weight]) => ({
      key,
      label: formatGenreLabel(key),
      weight,
    }));

  // 2. Montar pool de candidatos a partir dos catálogos habilitados
  const queryGenreKeys = topGenres.slice(0, 5).map((g) => g.key);
  const fetchTasks: Array<{ key: string; run: () => Promise<MetaPreview[]> }> = [];
  const seenTaskKey = new Set<string>();

  const queueTask = (
    addon: AddonDescriptor,
    type: 'movie' | 'series',
    catalog: CatalogDefinition,
    genre?: string
  ) => {
    const taskKey = `${addon.manifest.id}:${type}:${catalog.id}:${genre || '__top__'}`;
    if (seenTaskKey.has(taskKey)) return;
    seenTaskKey.add(taskKey);
    fetchTasks.push({
      key: taskKey,
      run: () => fetchCatalog(addon, type, catalog.id, genre ? { genre } : {}).catch(() => []),
    });
  };

  for (const type of ['movie', 'series'] as const) {
    const catalogs = pickBestCatalogsForType(state.addons, type);
    for (const { addon, catalog } of catalogs) {
      // Catálogo base (top) para crossover e fallback
      queueTask(addon, type, catalog);

      if (catalogSupportsExtra(catalog, 'genre')) {
        const optionsList = getCatalogGenreOptions(catalog);
        for (const canonicalKey of queryGenreKeys) {
          const matchedOption = matchCatalogGenreOption(optionsList, canonicalKey);
          if (matchedOption) {
            queueTask(addon, type, catalog, matchedOption);
          }
        }
      }
    }
  }

  const catalogResults = await mapWithConcurrency(fetchTasks, 6, (task) => task.run());

  // 3. Deduplicar candidatos e excluir títulos já assistidos
  const candidateMap = new Map<string, MetaPreview>();
  for (const metas of catalogResults) {
    for (const item of metas) {
      if (!item || !item.id || !item.name) continue;
      if (item.type !== 'movie' && item.type !== 'series') continue;
      if (watchedIdSet.has(item.id)) continue;
      const key = `${item.type}:${item.id}`;
      const existing = candidateMap.get(key);
      if (!existing) {
        candidateMap.set(key, item);
      } else if (
        (!existing.poster && item.poster) ||
        ((existing.genres?.length || 0) < (item.genres?.length || 0)) ||
        (!existing.description && item.description)
      ) {
        candidateMap.set(key, {
          ...existing,
          ...item,
          genres: item.genres?.length ? item.genres : existing.genres,
          description: item.description || existing.description,
          poster: item.poster || existing.poster,
          imdbRating: item.imdbRating ?? existing.imdbRating,
        });
      }
    }
  }

  const maxGenreWeight = topGenres[0]?.weight || 1;

  // 4. Pontuar candidatos com múltiplos sinais
  const scoredCandidates: Array<{
    item: RecommendedItem;
    rawScore: number;
    ratingNum: number;
    genres: string[];
    directors: string[];
    cast: string[];
    keywords: Set<string>;
  }> = [];

  for (const candidate of candidateMap.values()) {
    const extras = candidate as MetaPreview & CandidateExtras;
    const candidateGenres: string[] = [];
    const seenG = new Set<string>();
    for (const g of candidate.genres || []) {
      const k = normalizeGenreKey(g);
      if (!k || seenG.has(k)) continue;
      seenG.add(k);
      candidateGenres.push(k);
    }

    const candidateDirectors = (extras.director || []).map(normalizePerson).filter(Boolean);
    const candidateCast = (extras.cast || []).slice(0, 5).map(normalizePerson).filter(Boolean);
    const candidateKeywords = extractKeywords(candidate.description);
    const yearNum = parseYear(candidate.releaseInfo || candidate.year);
    const ratingNum = parseImdbRating(candidate.imdbRating) ?? 0;

    // Afinidade global pelos gêneros preferidos
    let globalScore = 0;
    const globalMatchedGenreKeys: string[] = [];
    for (const gk of candidateGenres) {
      const w = genreWeights.get(gk);
      if (w) {
        globalScore += (w / maxGenreWeight) * 14;
        globalMatchedGenreKeys.push(gk);
      }
    }

    // Diretor / elenco global quando presentes no catálogo
    if (candidateDirectors.some((d) => globalDirectors.has(d))) {
      globalScore += 24;
    }
    let globalCastHits = 0;
    for (const c of candidateCast) {
      if (globalCast.has(c)) globalCastHits += 1;
    }
    globalScore += Math.min(20, globalCastHits * 10);

    // Palavras-chave globais da sinopse
    let kwScore = 0;
    for (const kw of candidateKeywords) {
      const w = globalKeywords.get(kw);
      if (w) kwScore += Math.min(4, w * 2.5);
    }
    globalScore += Math.min(16, kwScore);

    // Comparação direta com cada título assistido para escolher a melhor semente
    let bestSeed: SeedProfile | undefined;
    let bestSeedScore = 0;
    let bestSharedGenres: string[] = [];

    for (const seed of seedProfiles) {
      const pair = computePairwiseSimilarity(
        candidateGenres,
        candidateDirectors,
        candidateCast,
        candidateKeywords,
        yearNum,
        candidate.type,
        seed
      );
      if (pair.score > bestSeedScore) {
        bestSeedScore = pair.score;
        bestSeed = seed;
        bestSharedGenres = pair.sharedGenres;
      }
    }

    // Bônus de proximidade de época e ajuste suave por nota IMDb
    let qualityBonus = 0;
    if (ratingNum > 0) {
      qualityBonus = clamp((ratingNum - 5.5) * 2.4, -6, 10);
    }

    const totalScore = globalScore + bestSeedScore * 0.65 + qualityBonus;

    const matchedGenreLabels = (
      bestSharedGenres.length > 0 ? bestSharedGenres : globalMatchedGenreKeys
    )
      .slice(0, 3)
      .map(formatGenreLabel);

    let reason = 'Em alta para o seu perfil';
    if (bestSeed && bestSeedScore >= 16) {
      reason = `Similar a ${bestSeed.name}`;
    } else if (matchedGenreLabels.length > 0) {
      reason = `Gêneros: ${matchedGenreLabels.slice(0, 2).join(', ')}`;
    }

    scoredCandidates.push({
      rawScore: totalScore,
      ratingNum,
      genres: candidateGenres,
      directors: candidateDirectors,
      cast: candidateCast,
      keywords: candidateKeywords,
      item: {
        ...candidate,
        score: totalScore,
        matchPercent: 75,
        matchedGenres: matchedGenreLabels,
        canonicalGenres: candidateGenres,
        matchedSeedName: bestSeed?.name,
        matchedSeedId: bestSeed?.id,
        reason,
        yearNum,
      },
    });
  }

  // Normalizar matchPercent entre 62% e 98%
  const scores = scoredCandidates.map((c) => c.rawScore);
  const minScore = scores.length > 0 ? Math.min(...scores) : 0;
  const maxScore = scores.length > 0 ? Math.max(...scores) : 1;
  const span = maxScore - minScore;

  for (const entry of scoredCandidates) {
    if (span <= 0.01) {
      entry.item.matchPercent = 82;
    } else {
      const normalized = (entry.rawScore - minScore) / span;
      entry.item.matchPercent = Math.round(clamp(62 + normalized * 36, 62, 98));
    }
  }

  scoredCandidates.sort(
    (a, b) => b.rawScore - a.rawScore || b.ratingNum - a.ratingNum
  );

  const items = scoredCandidates.slice(0, 120).map((c) => c.item);

  // 5. Construir linhas "Porque você assistiu..." para até 4 sementes mais recentes
  const seedRows: SeedRecommendationRow[] = [];
  const rowSeeds = seedProfiles
    .filter((s) => s.genres.length > 0 || s.keywords.size > 0)
    .slice(0, 4);

  for (const seed of rowSeeds) {
    const ranked = scoredCandidates
      .map((entry) => {
        const pair = computePairwiseSimilarity(
          entry.genres,
          entry.directors,
          entry.cast,
          entry.keywords,
          entry.item.yearNum,
          entry.item.type,
          seed
        );
        const ratingBoost = entry.ratingNum > 0 ? clamp((entry.ratingNum - 5.5) * 1.1, -3, 4) : 0;
        return {
          entry,
          pairScore: pair.score + ratingBoost,
          sharedCount: pair.sharedGenres.length,
        };
      })
      .filter((r) => r.sharedCount > 0 || r.pairScore >= 10)
      .sort(
        (a, b) =>
          b.pairScore - a.pairScore || b.entry.ratingNum - a.entry.ratingNum
      )
      .slice(0, 12)
      .map((r) => r.entry.item);

    if (ranked.length >= 4) {
      seedRows.push({
        seedId: seed.id,
        seedType: seed.type,
        seedName: seed.name,
        seedGenres: seed.genres.map(formatGenreLabel),
        items: ranked,
      });
    }
  }

  const result: RecommendationResult = {
    items,
    seedRows,
    topGenres,
    seedCount: seedProfiles.length || recentSeeds.length,
  };

  resultCache.set(cacheKey, result);
  return result;
}
