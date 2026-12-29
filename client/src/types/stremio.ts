export type ContentType = 'movie' | 'series' | 'channel' | 'tv' | string;

export interface AddonExtraProperty {
  name: string;
  isRequired?: boolean;
  options?: string[];
  optionsLimit?: number;
}

export interface AddonResourceObject {
  name: string;
  types?: ContentType[];
  idPrefixes?: string[];
}

export type AddonResource = string | AddonResourceObject;

export interface CatalogDefinition {
  type: ContentType;
  id: string;
  name?: string;
  extra?: AddonExtraProperty[];
  extraSupported?: string[];
  extraRequired?: string[];
}

export interface AddonManifest {
  id: string;
  version: string;
  name: string;
  description?: string;
  logo?: string;
  background?: string;
  types: ContentType[];
  resources: AddonResource[];
  idPrefixes?: string[];
  catalogs: CatalogDefinition[];
  contactEmail?: string;
  behaviorHints?: Record<string, unknown>;
}

export interface AddonDescriptor {
  transportUrl: string;
  manifest: AddonManifest;
  enabled: boolean;
  protected?: boolean;
  installedAt: string;
}

export interface MetaPreview {
  id: string;
  type: ContentType;
  name: string;
  poster?: string;
  posterShape?: 'square' | 'poster' | 'landscape';
  background?: string;
  logo?: string;
  releaseInfo?: string;
  year?: number | string;
  imdbRating?: string | number;
  genres?: string[];
  description?: string;
  runtime?: string;
  director?: string[];
  cast?: string[];
  writer?: string[];
}

export interface VideoEpisode {
  id: string;
  title?: string;
  name?: string;
  season?: number;
  episode?: number;
  number?: number;
  released?: string;
  overview?: string;
  description?: string;
  thumbnail?: string;
  available?: boolean;
}

export interface TrailerRef {
  source: string;
  type?: string;
}

export interface MetaLink {
  name: string;
  category: string;
  url?: string;
}

export interface MetaDetail extends MetaPreview {
  country?: string;
  awards?: string;
  website?: string;
  links?: MetaLink[];
  trailers?: TrailerRef[];
  trailerStreams?: StreamItem[];
  videos?: VideoEpisode[];
}

export interface StreamBehaviorHints {
  bingeGroup?: string;
  notWebReady?: boolean;
  filename?: string;
  videoSize?: number;
  proxyHeaders?: {
    request?: Record<string, string>;
    response?: Record<string, string>;
  };
}

export interface StreamItem {
  name?: string;
  title?: string;
  description?: string;
  url?: string;
  externalUrl?: string;
  ytId?: string;
  infoHash?: string;
  fileIdx?: number;
  sources?: string[];
  subtitles?: SubtitleItem[];
  behaviorHints?: StreamBehaviorHints;
  addonName?: string;
  addonId?: string;
}

export interface AddonStreamGroup {
  addonId: string;
  addonName: string;
  streams: StreamItem[];
  error?: string;
}

export interface SubtitleItem {
  id: string;
  url: string;
  lang: string;
  label?: string;
  addonName?: string;
  isLocal?: boolean;
  isEmbedded?: boolean;
  streamIndex?: number;
}

export interface AudioTrackInfo {
  streamIndex: number;
  audioOrder: number;
  codec: string;
  lang: string;
  channels: string;
  title?: string;
}

export interface EmbeddedSubtitleInfo {
  streamIndex: number;
  subOrder: number;
  codec: string;
  lang: string;
  title?: string;
}

export interface MediaProbeResult {
  duration: number;
  videoCodec: string | null;
  audioCodec: string | null;
  needsTranscode: boolean;
  audioTracks: AudioTrackInfo[];
  subtitleTracks: EmbeddedSubtitleInfo[];
}

export interface LibraryItem {
  id: string;
  type: ContentType;
  name: string;
  poster?: string;
  background?: string;
  releaseInfo?: string;
  imdbRating?: string | number;
  addedAt: string;
}

export interface WatchedItem {
  id: string;
  type: ContentType;
  name: string;
  poster?: string;
  background?: string;
  releaseInfo?: string;
  imdbRating?: string | number;
  watchedAt: string;
}

export interface WatchProgress {
  metaId: string;
  videoId: string;
  type: ContentType;
  name: string;
  poster?: string;
  background?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  currentTime: number;
  duration: number;
  updatedAt: string;
  watched?: boolean;
  lastStream?: StreamItem;
}

export interface UserSettings {
  language: string;
  audioLang?: string;
  subtitleLang: string;
  subtitleSize: number;
  subtitleColor: string;
  subtitleBgOpacity: number;
  subtitleOffset: number;
  subtitleVerticalPos: number;
  autoplayNext: boolean;
  defaultVolume: number;
  playbackRate: number;
  preferredQuality: '1080p' | '720p' | '4k' | 'original';
  cacheMaxSizeGB?: number;
}

export interface UserState {
  addons: AddonDescriptor[];
  library: LibraryItem[];
  progress: Record<string, WatchProgress>;
  watchedVideos: string[];
  watchedItems?: Record<string, WatchedItem>;
  localFolders: string[];
  settings: UserSettings;
}

export interface ServerHealth {
  ok: boolean;
  name?: string;
  version?: string;
  port?: number;
  torrentSupport?: boolean;
  torrentError?: string | null;
  torrentCache?: {
    usedBytes: number;
    maxBytes: number;
    maxSizeGB: number;
    path: string;
    folderCount: number;
  };
  ffmpegSupport?: boolean;
  ffmpegDownload?: {
    state: 'idle' | 'downloading' | 'ready' | 'error';
    percent?: number;
    error?: string | null;
  };
  gpuEncoder?: string | null;
  activeTorrents?: TorrentStats[];
  cacheEntries?: number;
}

export interface TorrentStats {
  active?: boolean;
  infoHash: string;
  ready?: boolean;
  error?: string | null;
  fileName?: string | null;
  length?: number;
  downloaded?: number;
  progress?: number;
  peers?: number;
  downloadSpeed?: number;
}

export interface LocalSubtitleFile {
  name: string;
  path: string;
  ext: string;
}

export interface LocalVideoFile {
  name: string;
  title: string;
  path: string;
  size: number;
  ext: string;
  modifiedAt: string;
  subtitles: LocalSubtitleFile[];
}

export interface PlayerLaunchState {
  stream: StreamItem;
  metaId?: string;
  metaType?: ContentType;
  metaName: string;
  poster?: string;
  background?: string;
  logo?: string;
  releaseInfo?: string;
  runtime?: string;
  description?: string;
  videoId?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  startTime?: number;
  localSubtitles?: SubtitleItem[];
  allStreams?: StreamItem[];
}
