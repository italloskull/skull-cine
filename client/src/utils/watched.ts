import type { ContentType, UserState, WatchedItem } from '../types/stremio';

export interface ConsolidatedWatchedItem extends WatchedItem {
  episodeCount: number;
  inferred?: boolean;
}

export function parseLegacyVideoId(videoId: string): { metaId: string; inferredType: ContentType } {
  const episodeMatch = videoId.match(/^(.+):(\d+):(\d+)$/);
  if (episodeMatch) {
    return { metaId: episodeMatch[1], inferredType: 'series' };
  }
  return { metaId: videoId, inferredType: 'movie' };
}

export function consolidateWatchedItems(
  state: UserState,
  resolvedMeta: Record<string, Partial<WatchedItem>> = {}
): ConsolidatedWatchedItem[] {
  const map = new Map<string, ConsolidatedWatchedItem>();
  const episodeSets = new Map<string, Set<string>>();

  const addEpisode = (metaId: string, videoId: string) => {
    if (!videoId.startsWith(`${metaId}:`)) return;
    let set = episodeSets.get(metaId);
    if (!set) {
      set = new Set<string>();
      episodeSets.set(metaId, set);
    }
    set.add(videoId);
  };

  // 1. Itens explícitos salvos em watchedItems
  const savedWatchedItems = state.watchedItems || {};
  for (const [id, item] of Object.entries(savedWatchedItems)) {
    map.set(id, {
      ...item,
      id: item.id || id,
      episodeCount: 0,
    });
  }

  // 2. Progresso concluído (>= 92% ou watched=true) ou com referência em watchedVideos
  const watchedSet = new Set(state.watchedVideos);
  for (const [metaId, entry] of Object.entries(state.progress)) {
    const completed = Boolean(
      entry.watched || (entry.duration > 30 && entry.currentTime / entry.duration >= 0.92)
    );
    const hasWatchedVideo =
      watchedSet.has(entry.videoId) ||
      watchedSet.has(metaId) ||
      state.watchedVideos.some((v) => v.startsWith(`${metaId}:`));

    if (!completed && !hasWatchedVideo) continue;

    const existing = map.get(metaId);
    if (existing) {
      existing.type = entry.type || existing.type;
      existing.name =
        existing.name && existing.name !== metaId ? existing.name : entry.name || metaId;
      existing.poster = existing.poster || entry.poster;
      existing.background = existing.background || entry.background;
      if (!existing.watchedAt || (entry.updatedAt && entry.updatedAt > existing.watchedAt)) {
        existing.watchedAt = entry.updatedAt || existing.watchedAt;
      }
    } else {
      map.set(metaId, {
        id: metaId,
        type: entry.type,
        name: entry.name || metaId,
        poster: entry.poster,
        background: entry.background,
        watchedAt: entry.updatedAt || '',
        episodeCount: 0,
      });
    }
  }

  // 3. Itens da biblioteca que constam em watchedVideos
  for (const libItem of state.library) {
    const hasWatched =
      watchedSet.has(libItem.id) ||
      state.watchedVideos.some((v) => v.startsWith(`${libItem.id}:`));
    if (!hasWatched) continue;

    const existing = map.get(libItem.id);
    if (existing) {
      existing.type = existing.type || libItem.type;
      existing.name =
        existing.name && existing.name !== libItem.id ? existing.name : libItem.name;
      existing.poster = existing.poster || libItem.poster;
      existing.background = existing.background || libItem.background;
      existing.releaseInfo = existing.releaseInfo || libItem.releaseInfo;
      existing.imdbRating = existing.imdbRating ?? libItem.imdbRating;
    } else {
      map.set(libItem.id, {
        id: libItem.id,
        type: libItem.type,
        name: libItem.name,
        poster: libItem.poster,
        background: libItem.background,
        releaseInfo: libItem.releaseInfo,
        imdbRating: libItem.imdbRating,
        watchedAt: libItem.addedAt || '',
        episodeCount: 0,
      });
    }
  }

  // 4. IDs legados em watchedVideos + contagem de episódios assistidos por série
  for (const videoId of state.watchedVideos) {
    const { metaId, inferredType } = parseLegacyVideoId(videoId);
    addEpisode(metaId, videoId);

    const existing = map.get(metaId);
    if (existing) {
      if (videoId.startsWith(`${metaId}:`) && existing.type !== 'series') {
        existing.type = 'series';
      }
      continue;
    }

    map.set(metaId, {
      id: metaId,
      type: inferredType,
      name: metaId,
      watchedAt: '',
      episodeCount: 0,
      inferred: true,
    });
  }

  // Aplica metadados buscados sob demanda + contagem de episódios
  const list: ConsolidatedWatchedItem[] = [];
  for (const item of map.values()) {
    const resolved = resolvedMeta[item.id];
    const epSet = episodeSets.get(item.id);
    list.push({
      ...item,
      type: resolved?.type || item.type,
      name:
        item.name && item.name !== item.id
          ? item.name
          : resolved?.name || item.name || item.id,
      poster: item.poster || resolved?.poster,
      background: item.background || resolved?.background,
      releaseInfo: item.releaseInfo || resolved?.releaseInfo,
      imdbRating: item.imdbRating ?? resolved?.imdbRating,
      episodeCount: epSet ? epSet.size : 0,
    });
  }

  list.sort((a, b) => {
    const ta = a.watchedAt ? new Date(a.watchedAt).getTime() : 0;
    const tb = b.watchedAt ? new Date(b.watchedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return a.name.localeCompare(b.name, 'pt-BR');
  });

  return list;
}

export function getWatchedMetaIdSet(state: UserState): Set<string> {
  const ids = new Set<string>();

  for (const id of Object.keys(state.watchedItems || {})) {
    ids.add(id);
  }

  for (const [metaId, entry] of Object.entries(state.progress)) {
    const completed = Boolean(
      entry.watched || (entry.duration > 30 && entry.currentTime / entry.duration >= 0.92)
    );
    if (completed) {
      ids.add(metaId);
    }
  }

  for (const videoId of state.watchedVideos) {
    const { metaId } = parseLegacyVideoId(videoId);
    ids.add(metaId);
    ids.add(videoId);
  }

  return ids;
}
