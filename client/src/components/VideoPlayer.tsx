import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AudioWaveform,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Gauge,
  Globe,
  ListVideo,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  SkipForward,
  Subtitles,
  TvMinimalPlay,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SmartImage } from './SmartImage';
import { api } from '../services/api';
import {
  extractInfoHashFromMagnet,
  formatSubtitleLang,
  getPreferredPlaybackTier,
} from '../services/addonClient';
import {
  getSeriesMediaPref,
  normalizeMediaLang,
  pickPreferredAudioTrack,
  pickPreferredSubtitle,
  saveSeriesMediaPref,
} from '../utils/mediaPrefs';
import type {
  AudioTrackInfo,
  StreamItem,
  SubtitleItem,
  TorrentStats,
  VideoEpisode,
  WatchProgress,
} from '../types/stremio';

interface ParsedCue {
  start: number;
  end: number;
  text: string;
}

type PlaybackEngine = 'direct' | 'remux' | 'transcode';
type PlayerPopover = null | 'stats' | 'speed' | 'subs' | 'audio' | 'episodes' | 'streams' | 'more';

function parseTimestamp(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number.isFinite(parts[0]) ? parts[0] : 0;
}

function parseSubtitlesToCues(rawText: string): ParsedCue[] {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const cues: ParsedCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim());
    let timeIdx = 0;
    if (lines.length >= 2 && /^\d+$/.test(lines[0]) && lines[1].includes('-->')) {
      timeIdx = 1;
    }
    const line = lines[timeIdx];
    if (!line || !line.includes('-->')) continue;
    const [startStr, endStrRaw] = line.split('-->');
    const endStr = endStrRaw.trim().split(/\s+/)[0];
    const start = parseTimestamp(startStr);
    const end = parseTimestamp(endStr);
    const cueText = lines
      .slice(timeIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!cueText || Number.isNaN(start) || Number.isNaN(end)) continue;
    cues.push({ start, end, text: cueText });
  }
  return cues;
}

function formatTimeHMS(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatEpisodeDate(released?: string): string {
  if (!released) return '';
  const d = new Date(released);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2) || '00', 16);
  const g = Number.parseInt(clean.slice(2, 4) || '00', 16);
  const b = Number.parseInt(clean.slice(4, 6) || '00', 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

interface VideoPlayerProps {
  metaId?: string;
  title: string;
  rawTitle?: string;
  background?: string;
  poster?: string;
  logo?: string;
  releaseInfo?: string;
  runtime?: string;
  description?: string;
  stream: StreamItem;
  magnetOverride?: string;
  startTime?: number;
  subtitles: SubtitleItem[];
  episodes?: VideoEpisode[];
  activeVideoId?: string;
  isVideoWatched?: (videoId: string) => boolean;
  progressMap?: Record<string, WatchProgress>;
  streamsList?: StreamItem[];
  onBack: () => void;
  onProgress?: (currentTime: number, duration: number, watched?: boolean) => void;
  onSelectEpisode?: (episode: VideoEpisode) => void;
  onSelectStream?: (stream: StreamItem) => void;
  onRefreshSubtitles?: () => Promise<void> | void;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  metaId,
  title,
  rawTitle,
  background,
  poster,
  logo,
  releaseInfo,
  runtime,
  description,
  stream,
  magnetOverride,
  startTime = 0,
  subtitles,
  episodes = [],
  activeVideoId,
  isVideoWatched,
  progressMap = {},
  streamsList = [],
  onBack,
  onProgress,
  onSelectEpisode,
  onSelectStream,
  onRefreshSubtitles,
}) => {
  const { state, updateSettings, toast } = useApp();
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const localFileInputRef = useRef<HTMLInputElement>(null);
  const proxyTriedRef = useRef(false);
  const remuxTriedRef = useRef(false);
  const transcodeGpuTriedRef = useRef(false);
  const transcodeCpuTriedRef = useRef(false);
  const probeDoneForUrlRef = useRef<string>('');
  const probeAttemptsRef = useRef<number>(0);
  const probeRetryTimerRef = useRef<number | null>(null);
  const progressWrapRef = useRef<HTMLDivElement>(null);
  const isScrubbingRef = useRef(false);
  const scrubTimeRef = useRef<number | null>(null);
  const userTouchedSubRef = useRef(false);
  const autoAudioAppliedForUrlRef = useRef<string>('');

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [hasFirstFrame, setHasFirstFrame] = useState(false);
  const [loadPct, setLoadPct] = useState(8);
  const [logoImgError, setLogoImgError] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [hoverInfo, setHoverInfo] = useState<{ pct: number; time: number } | null>(null);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [volume, setVolume] = useState(state.settings.defaultVolume ?? 1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(state.settings.playbackRate ?? 1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isElectron = Boolean(window.electronAPI?.isElectron);
  const [popover, setPopover] = useState<PlayerPopover>(null);
  const [playerBanner, setPlayerBanner] = useState<{ title: string; subtitle: string } | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  const [hlsLevels, setHlsLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [activeHlsLevel, setActiveHlsLevel] = useState(-1);

  // Legendas (Embutidas + Addons + Locais)
  const [embeddedSubtitles, setEmbeddedSubtitles] = useState<SubtitleItem[]>([]);
  const [uploadedSubtitles, setUploadedSubtitles] = useState<SubtitleItem[]>([]);
  const [selectedSubUrl, setSelectedSubUrl] = useState<string>('');
  const [selectedSubLangKey, setSelectedSubLangKey] = useState<string>('');
  const [cues, setCues] = useState<ParsedCue[]>([]);
  const [subOffset, setSubOffset] = useState<number>(state.settings.subtitleOffset ?? 0);

  // Áudio
  const [audioTracks, setAudioTracks] = useState<AudioTrackInfo[]>([]);
  const [selectedAudioOrder, setSelectedAudioOrder] = useState<number>(0);
  const [audioDelay, setAudioDelay] = useState<number>(0);

  // Motor em cascata 3 níveis: direct -> remux (-c:v copy) -> transcode (GPU -> CPU)
  const [engineMode, setEngineMode] = useState<PlaybackEngine>('direct');
  const [forceCpuFlag, setForceCpuFlag] = useState(false);
  const [engineOffset, setEngineOffset] = useState(0);
  const [probedDuration, setProbedDuration] = useState(0);

  // Episódios
  const [sidebarSeason, setSidebarSeason] = useState<number>(1);

  const [torrentStats, setTorrentStats] = useState<TorrentStats | null>(null);
  const [nextEpCountdown, setNextEpCountdown] = useState<number | null>(null);
  const [dismissedNextEp, setDismissedNextEp] = useState(false);

  const showBanner = useCallback((bannerTitle: string, bannerSubtitle: string) => {
    setPlayerBanner({ title: bannerTitle, subtitle: bannerSubtitle });
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setPlayerBanner(null), 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setLogoImgError(false);
  }, [logo]);

  // Lista completa de temporadas para o painel de episódios
  const seasons = useMemo(() => {
    if (!episodes.length) return [];
    const s = new Set<number>();
    for (const ep of episodes) s.add(ep.season ?? 1);
    return Array.from(s).sort((a, b) => a - b);
  }, [episodes]);

  useEffect(() => {
    if (!episodes.length) return;
    const currentEp = episodes.find((e) => e.id === activeVideoId);
    if (currentEp?.season) setSidebarSeason(currentEp.season);
    else if (seasons.length > 0 && !seasons.includes(sidebarSeason)) setSidebarSeason(seasons[0]);
  }, [episodes, activeVideoId, seasons, sidebarSeason]);

  const seasonEpisodes = useMemo(
    () =>
      episodes
        .filter((e) => (e.season ?? 1) === sidebarSeason)
        .sort((a, b) => (a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0)),
    [episodes, sidebarSeason]
  );

  // Agrupa TODAS as legendas por idioma (Embedded + Uploaded + Stream + Addons)
  const allSubtitles = useMemo(() => {
    const seen = new Set<string>();
    const out: SubtitleItem[] = [];
    for (const s of [...embeddedSubtitles, ...uploadedSubtitles, ...subtitles]) {
      if (!s.url || seen.has(s.url)) continue;
      seen.add(s.url);
      out.push(s);
    }
    return out;
  }, [embeddedSubtitles, uploadedSubtitles, subtitles]);

  const languageGroups = useMemo(() => {
    const map = new Map<string, { key: string; name: string; items: SubtitleItem[] }>();
    for (const sub of allSubtitles) {
      const langKey = (sub.lang || 'und').toLowerCase();
      const name = formatSubtitleLang(langKey);
      const existing = map.get(langKey);
      if (existing) existing.items.push(sub);
      else map.set(langKey, { key: langKey, name, items: [sub] });
    }
    const groups = Array.from(map.values());
    const rank = (k: string) => {
      if (k === 'pob' || k === 'pt-br') return 0;
      if (k === 'por' || k === 'pt') return 1;
      if (k === 'eng' || k === 'en') return 2;
      return 3;
    };
    groups.sort((a, b) => rank(a.key) - rank(b.key) || a.name.localeCompare(b.name, 'pt-BR'));
    return groups;
  }, [allSubtitles]);

  // Mantém um idioma selecionado no popover de legendas
  useEffect(() => {
    if (!selectedSubLangKey && languageGroups.length > 0) {
      setSelectedSubLangKey(languageGroups[0].key);
    }
  }, [languageGroups, selectedSubLangKey]);

  const seriesMediaPref = useMemo(() => (metaId ? getSeriesMediaPref(metaId) : null), [metaId, activeVideoId]);
  const effectiveSubPref = seriesMediaPref?.subtitleLang ?? state.settings.subtitleLang;
  const effectiveAudioPref = seriesMediaPref?.audioLang ?? state.settings.audioLang ?? 'original';

  // Seleciona automaticamente a legenda preferencial (ou memorizada para esta série)
  useEffect(() => {
    if (userTouchedSubRef.current || selectedSubUrl) return;
    if (!effectiveSubPref || effectiveSubPref === 'off') return;
    const match = pickPreferredSubtitle(allSubtitles, effectiveSubPref);
    if (match) {
      setSelectedSubLangKey((match.lang || 'und').toLowerCase());
      setSelectedSubUrl(match.url);
    }
  }, [allSubtitles, effectiveSubPref, selectedSubUrl]);

  const activeVariants = useMemo(() => {
    const group = languageGroups.find((g) => g.key === selectedSubLangKey);
    return group ? group.items : [];
  }, [languageGroups, selectedSubLangKey]);

  const infoHash = useMemo(() => {
    if (stream.infoHash) return stream.infoHash.toLowerCase();
    if (magnetOverride) return extractInfoHashFromMagnet(magnetOverride);
    return undefined;
  }, [stream.infoHash, magnetOverride]);

  // Libera o torrent automaticamente ao sair do filme ou trocar de fonte
  useEffect(() => {
    if (!infoHash) return;
    return () => {
      api.releaseTorrent(infoHash);
    };
  }, [infoHash]);

  const resolvedSource = useMemo(() => {
    if (infoHash || magnetOverride) {
      return {
        rawUrl: api.getTorrentStreamUrl({
          infoHash,
          fileIdx: stream.fileIdx,
          magnet: magnetOverride,
          sources: stream.sources,
        }),
        isTorrent: true,
        isHls: false,
        isBlob: false,
      };
    }
    const url = stream.url || '';
    const isHls = /\.m3u8(\?|$)/i.test(url);
    const isBlob = url.startsWith('blob:');
    return {
      rawUrl: url,
      isTorrent: false,
      isHls,
      isBlob,
    };
  }, [stream, infoHash, magnetOverride]);

  const isUsingFfmpeg = engineMode === 'remux' || engineMode === 'transcode';
  const displayTime = isUsingFfmpeg ? engineOffset + currentTime : currentTime;
  const displayDuration = useMemo(() => {
    if (probedDuration > 0 && (!Number.isFinite(duration) || duration === 0 || isUsingFfmpeg)) {
      return probedDuration;
    }
    return Number.isFinite(duration) ? duration : 0;
  }, [duration, probedDuration, isUsingFfmpeg]);

  const nextEpisode = useMemo(() => {
    if (!episodes.length || !activeVideoId) return null;
    const idx = episodes.findIndex((e) => e.id === activeVideoId);
    if (idx === -1 || idx + 1 >= episodes.length) return null;
    return episodes[idx + 1];
  }, [episodes, activeVideoId]);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (popover === null && !isScrubbingRef.current) setControlsVisible(false);
    }, 3400);
  }, [popover]);

  // Sonda duração, faixas de áudio e legendas embutidas com retry automático para torrents lentos
  const runProbe = useCallback(
    (force = false) => {
      const rawUrl = resolvedSource.rawUrl;
      if (!rawUrl || resolvedSource.isBlob) return;
      if (!force && probeDoneForUrlRef.current === rawUrl) return;
      probeDoneForUrlRef.current = rawUrl;
      if (probeRetryTimerRef.current) {
        window.clearTimeout(probeRetryTimerRef.current);
        probeRetryTimerRef.current = null;
      }

      api
        .probeMedia(rawUrl)
        .then((info) => {
          if (!info) return;
          const gotData =
            info.duration > 0 ||
            (Array.isArray(info.audioTracks) && info.audioTracks.length > 0) ||
            (Array.isArray(info.subtitleTracks) && info.subtitleTracks.length > 0);

          if (info.duration > 0) setProbedDuration(info.duration);
          if (Array.isArray(info.audioTracks) && info.audioTracks.length > 0) {
            setAudioTracks(info.audioTracks);
          }
          if (Array.isArray(info.subtitleTracks) && info.subtitleTracks.length > 0) {
            const emb: SubtitleItem[] = info.subtitleTracks.map((t) => ({
              id: `embedded_${t.streamIndex}`,
              url: api.getEmbeddedSubtitleUrl(rawUrl, t.streamIndex),
              lang: (t.lang || 'und').toLowerCase(),
              addonName: 'Embedded',
              label: t.title || formatSubtitleLang(t.lang || 'und'),
              isEmbedded: true,
              streamIndex: t.streamIndex,
            }));
            setEmbeddedSubtitles(emb);
            showBanner('Legendas disponíveis', `${emb.length} faixa(s) embutida(s) detectada(s)`);
          }

          if (!gotData && probeAttemptsRef.current < 3) {
            probeAttemptsRef.current += 1;
            probeRetryTimerRef.current = window.setTimeout(() => {
              if (probeDoneForUrlRef.current === rawUrl) runProbe(true);
            }, 8000);
          }
        })
        .catch(() => {
          if (probeAttemptsRef.current < 3) {
            probeAttemptsRef.current += 1;
            probeRetryTimerRef.current = window.setTimeout(() => {
              if (probeDoneForUrlRef.current === rawUrl) runProbe(true);
            }, 8000);
          }
        });
    },
    [resolvedSource.isBlob, resolvedSource.rawUrl, showBanner]
  );

  const runProbeOnce = useCallback(() => runProbe(false), [runProbe]);

  useEffect(() => {
    return () => {
      if (probeRetryTimerRef.current) window.clearTimeout(probeRetryTimerRef.current);
    };
  }, []);

  // Progresso REAL baseado nos bytes baixados do buffer inicial (sem travar no 93% artificial)
  const realBufferTargetBytes = useMemo(() => {
    if (torrentStats?.length && torrentStats.length > 0) {
      return Math.min(6 * 1024 * 1024, Math.max(2 * 1024 * 1024, Math.round(torrentStats.length * 0.003)));
    }
    return 4 * 1024 * 1024;
  }, [torrentStats?.length]);

  const targetLoadPct = useMemo(() => {
    if (hasFirstFrame && !buffering) return 100;
    if (resolvedSource.isTorrent) {
      const peers = torrentStats?.peers || 0;
      const downloaded = torrentStats?.downloaded || 0;
      if (!torrentStats || (!torrentStats.ready && downloaded === 0)) {
        return Math.min(10, peers * 2);
      }
      return Math.min(99, Math.round(10 + (downloaded / realBufferTargetBytes) * 89));
    }
    if (bufferedEnd > 0) {
      const targetSec = Math.min(displayDuration || 6, 4);
      return Math.min(99, Math.round((bufferedEnd / targetSec) * 99));
    }
    return 12;
  }, [hasFirstFrame, buffering, resolvedSource.isTorrent, torrentStats, realBufferTargetBytes, bufferedEnd, displayDuration]);

  useEffect(() => {
    setLoadPct((prev) => {
      if (targetLoadPct >= 100) return 100;
      if (targetLoadPct === 0) return 0;
      return Math.max(prev, targetLoadPct);
    });
  }, [targetLoadPct]);

  const startEngine = useCallback(
    (
      targetEngine: PlaybackEngine,
      seekSec = 0,
      opts?: { audioOrder?: number; audioDelay?: number; forceCpu?: boolean; notify?: boolean }
    ) => {
      const video = videoRef.current;
      if (!video || !resolvedSource.rawUrl || resolvedSource.isBlob) {
        setErrorMsg('Este arquivo não pôde ser reproduzido.');
        setBuffering(false);
        return;
      }

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      const safeSeek = Math.max(0, Math.floor(seekSec));
      const aOrder = opts?.audioOrder ?? selectedAudioOrder;
      const aDelay = opts?.audioDelay ?? audioDelay;
      const fCpu = opts?.forceCpu ?? forceCpuFlag;

      setEngineMode(targetEngine);
      setForceCpuFlag(fCpu);
      setEngineOffset(safeSeek);
      setCurrentTime(0);
      setErrorMsg(null);
      setBuffering(true);

      if (targetEngine === 'remux') {
        remuxTriedRef.current = true;
        if (opts?.notify) showBanner('Remux Rápido ativo', 'Copiando vídeo sem recodificar (-c:v copy)');
        video.src = api.getTranscodeUrl(resolvedSource.rawUrl, safeSeek, 'remux', {
          audioOrder: aOrder,
          audioDelay: aDelay,
        });
      } else {
        if (fCpu) transcodeCpuTriedRef.current = true;
        else transcodeGpuTriedRef.current = true;
        if (opts?.notify) {
          showBanner(
            fCpu ? 'Motor Interno CPU' : 'Motor Interno HD',
            fCpu ? 'Decodificando em modo compatibilidade (WebM)' : 'Decodificando áudio e vídeo internamente'
          );
        }
        video.src = api.getTranscodeUrl(resolvedSource.rawUrl, safeSeek, 'transcode', {
          audioOrder: aOrder,
          audioDelay: aDelay,
          forceCpu: fCpu,
        });
      }

      video.load();
      video.volume = volume;
      video.playbackRate = playbackRate;
      video.play().catch(() => {});
    },
    [audioDelay, forceCpuFlag, playbackRate, resolvedSource.isBlob, resolvedSource.rawUrl, selectedAudioOrder, showBanner, volume]
  );

  // Inicializa reprodução com cascata inteligente (#1: direct -> remux -> transcode)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolvedSource.rawUrl) {
      setErrorMsg('Nenhuma fonte de vídeo válida encontrada para este stream.');
      setBuffering(false);
      return;
    }

    proxyTriedRef.current = false;
    remuxTriedRef.current = false;
    transcodeGpuTriedRef.current = false;
    transcodeCpuTriedRef.current = false;
    probeDoneForUrlRef.current = '';
    probeAttemptsRef.current = 0;
    if (probeRetryTimerRef.current) {
      window.clearTimeout(probeRetryTimerRef.current);
      probeRetryTimerRef.current = null;
    }
    setHasFirstFrame(false);
    setLoadPct(0);
    setEngineMode('direct');
    setForceCpuFlag(false);
    setEngineOffset(0);
    setProbedDuration(0);
    setAudioTracks([]);
    setSelectedAudioOrder(0);
    setAudioDelay(0);
    setEmbeddedSubtitles([]);
    userTouchedSubRef.current = false;
    autoAudioAppliedForUrlRef.current = '';
    setSelectedSubUrl('');
    setSelectedSubLangKey('');
    setErrorMsg(null);
    setBuffering(true);
    setHlsLevels([]);
    setActiveHlsLevel(-1);
    setDismissedNextEp(false);
    setNextEpCountdown(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const tier: PlaybackEngine =
      resolvedSource.isBlob || resolvedSource.isHls ? 'direct' : getPreferredPlaybackTier(stream);

    if (tier === 'remux') {
      startEngine('remux', startTime > 2 ? startTime : 0, { notify: false });
      return;
    }

    if (tier === 'transcode') {
      startEngine('transcode', startTime > 2 ? startTime : 0, { notify: false });
      return;
    }

    // Direct / HLS
    const requestHeaders = stream.behaviorHints?.proxyHeaders?.request;
    const initialSrc =
      requestHeaders && Object.keys(requestHeaders).length > 0
        ? api.getStreamProxyUrl(resolvedSource.rawUrl, requestHeaders)
        : resolvedSource.rawUrl;

    const applyStartTime = () => {
      if (startTime > 2 && Number.isFinite(video.duration) && startTime < video.duration - 10) {
        video.currentTime = startTime;
      }
      video.volume = volume;
      video.playbackRate = playbackRate;
      video.play().catch(() => {});
    };

    if (resolvedSource.isHls && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hlsRef.current = hls;
      hls.loadSource(initialSrc);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        const levels = data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)} kbps`,
        }));
        setHlsLevels(levels);
        applyStartTime();
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !proxyTriedRef.current) {
            proxyTriedRef.current = true;
            hls.loadSource(api.getStreamProxyUrl(resolvedSource.rawUrl, requestHeaders));
          } else if (!transcodeGpuTriedRef.current) {
            startEngine('transcode', 0, { notify: true });
          } else {
            setErrorMsg('Não foi possível carregar esta transmissão agora. Tente outra fonte.');
            setBuffering(false);
          }
        }
      });
    } else {
      video.src = initialSrc;
      video.load();
      video.addEventListener('loadedmetadata', applyStartTime, { once: true });
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedSource.rawUrl, resolvedSource.isHls, resolvedSource.isTorrent]);

  // Seleciona automaticamente a faixa de áudio preferencial (ou memorizada para esta série)
  useEffect(() => {
    const rawUrl = resolvedSource.rawUrl;
    if (!rawUrl || resolvedSource.isBlob || audioTracks.length <= 1) return;
    if (autoAudioAppliedForUrlRef.current === rawUrl) return;
    autoAudioAppliedForUrlRef.current = rawUrl;

    const preferredAudio = pickPreferredAudioTrack(audioTracks, effectiveAudioPref);
    if (!preferredAudio) return;

    setSelectedAudioOrder(preferredAudio.audioOrder);
    const resumeAt = startTime > 2 ? startTime : (videoRef.current?.currentTime || 0);
    startEngine(
      isUsingFfmpeg ? engineMode : 'remux',
      resumeAt > 2 ? resumeAt : 0,
      { audioOrder: preferredAudio.audioOrder, notify: false }
    );
    showBanner(
      'Áudio automático',
      preferredAudio.title || formatSubtitleLang(preferredAudio.lang)
    );
  }, [
    audioTracks,
    effectiveAudioPref,
    resolvedSource.rawUrl,
    resolvedSource.isBlob,
    engineMode,
    isUsingFfmpeg,
    startEngine,
    startTime,
    showBanner,
  ]);

  // Polling de estatísticas do torrent (1s durante abertura para barra suave e real)
  useEffect(() => {
    if (!resolvedSource.isTorrent || !infoHash) {
      setTorrentStats(null);
      return;
    }
    let active = true;
    const poll = async () => {
      try {
        const stats = await api.getTorrentStats(infoHash);
        if (active && stats.active) setTorrentStats(stats);
      } catch {
        // ignore
      }
    };
    poll();
    const timer = window.setInterval(poll, hasFirstFrame ? 2000 : 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [resolvedSource.isTorrent, infoHash, hasFirstFrame]);

  // Carrega legenda selecionada
  useEffect(() => {
    if (!selectedSubUrl) {
      setCues([]);
      return;
    }
    let active = true;
    const loadSub = async () => {
      try {
        const fetchUrl =
          selectedSubUrl.startsWith('blob:') || selectedSubUrl.startsWith('/api/')
            ? selectedSubUrl
            : api.getSubtitleProxyUrl(selectedSubUrl);
        const res = await fetch(fetchUrl);
        const text = await res.text();
        if (active) {
          setCues(parseSubtitlesToCues(text));
          const subObj = allSubtitles.find((s) => s.url === selectedSubUrl);
          showBanner(
            'Legendas carregadas',
            subObj?.isEmbedded
              ? `Embutida • ${subObj.label}`
              : `${subObj?.label || 'Legenda'} • ${subObj?.addonName || 'Local'}`
          );
        }
      } catch {
        if (active) toast('Não foi possível carregar esta legenda.', 'error');
      }
    };
    loadSub();
    return () => {
      active = false;
    };
  }, [selectedSubUrl, allSubtitles, showBanner, toast]);

  // Salvamento automático de progresso a cada 5s
  useEffect(() => {
    if (!onProgress) return;
    const timer = window.setInterval(() => {
      if (displayDuration <= 0 || displayTime < 2) return;
      onProgress(displayTime, displayDuration, displayTime / displayDuration >= 0.92);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [onProgress, displayTime, displayDuration]);

  // Próximo episódio countdown
  useEffect(() => {
    if (!state.settings.autoplayNext || !nextEpisode || dismissedNextEp || !displayDuration) {
      setNextEpCountdown(null);
      return;
    }
    const remaining = displayDuration - displayTime;
    if (remaining > 0 && remaining <= 15) setNextEpCountdown(Math.ceil(remaining));
    else if (remaining > 15) setNextEpCountdown(null);
  }, [displayTime, displayDuration, nextEpisode, dismissedNextEp, state.settings.autoplayNext]);

  const seekToTime = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, displayDuration > 0 ? Math.min(displayDuration, targetSec) : targetSec);
      if (isUsingFfmpeg) {
        startEngine(engineMode, clamped, { notify: false });
        return;
      }
      if (videoRef.current) videoRef.current.currentTime = clamped;
    },
    [displayDuration, engineMode, isUsingFfmpeg, startEngine]
  );

  // Atalhos de teclado
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      const video = videoRef.current;
      if (!video) return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          if (video.paused) video.play().catch(() => {});
          else video.pause();
          showControls();
          break;
        case 'arrowleft':
          e.preventDefault();
          seekToTime(displayTime - 10);
          showControls();
          break;
        case 'arrowright':
          e.preventDefault();
          seekToTime(displayTime + 10);
          showControls();
          break;
        case 'arrowup':
          e.preventDefault();
          {
            const next = Math.min(1, Number((video.volume + 0.1).toFixed(2)));
            video.volume = next;
            setVolume(next);
            setMuted(false);
          }
          showControls();
          break;
        case 'arrowdown':
          e.preventDefault();
          {
            const next = Math.max(0, Number((video.volume - 0.1).toFixed(2)));
            video.volume = next;
            setVolume(next);
          }
          showControls();
          break;
        case 'm':
          video.muted = !video.muted;
          setMuted(video.muted);
          showControls();
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'c':
          userTouchedSubRef.current = true;
          if (selectedSubUrl) {
            setSelectedSubUrl('');
            if (metaId) saveSeriesMediaPref(metaId, { subtitleLang: 'off' });
          } else if (allSubtitles[0]) {
            setSelectedSubLangKey((allSubtitles[0].lang || 'und').toLowerCase());
            setSelectedSubUrl(allSubtitles[0].url);
            if (metaId) {
              saveSeriesMediaPref(metaId, { subtitleLang: normalizeMediaLang(allSubtitles[0].lang) });
            }
          }
          showControls();
          break;
        case 'n':
          if (nextEpisode && onSelectEpisode) onSelectEpisode(nextEpisode);
          break;
        case 'escape':
          if (popover) setPopover(null);
          else onBack();
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allSubtitles, displayTime, nextEpisode, onBack, onSelectEpisode, popover, seekToTime, selectedSubUrl, showControls]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
    showControls();
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) rootRef.current?.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  };

  const togglePiP = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      toast('Picture-in-Picture não disponível.', 'info');
    }
  };

  // Auto-fallback em cascata: direct -> proxy -> remux -> transcode (GPU) -> transcode (CPU)
  const handleVideoError = () => {
    const video = videoRef.current;
    if (!video || resolvedSource.isBlob) {
      setBuffering(false);
      setErrorMsg('Este arquivo não pôde ser reproduzido.');
      return;
    }

    if (
      engineMode === 'direct' &&
      !resolvedSource.isTorrent &&
      !resolvedSource.isHls &&
      !proxyTriedRef.current &&
      resolvedSource.rawUrl.startsWith('http')
    ) {
      proxyTriedRef.current = true;
      video.src = api.getStreamProxyUrl(resolvedSource.rawUrl, stream.behaviorHints?.proxyHeaders?.request);
      video.load();
      video.play().catch(() => {});
      return;
    }

    if (engineMode === 'direct' && !remuxTriedRef.current && !resolvedSource.isHls) {
      startEngine('remux', displayTime > 2 ? displayTime : 0, { notify: true });
      return;
    }

    if ((engineMode === 'direct' || engineMode === 'remux') && !transcodeGpuTriedRef.current) {
      startEngine('transcode', displayTime > 2 ? displayTime : 0, { forceCpu: false, notify: true });
      return;
    }

    if (engineMode === 'transcode' && !forceCpuFlag && !transcodeCpuTriedRef.current) {
      startEngine('transcode', displayTime > 2 ? displayTime : 0, { forceCpu: true, notify: true });
      return;
    }

    setBuffering(false);
    setErrorMsg(
      resolvedSource.isTorrent
        ? 'Não foi possível iniciar o stream deste torrent (verifique se há peers ativos) ou tente outra fonte.'
        : 'Não foi possível decodificar ou alcançar esta fonte agora. Tente outra fonte.'
    );
  };

  const getProgressPosFromClientX = (clientX: number) => {
    const el = progressWrapRef.current;
    if (!el || !displayDuration) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return { ratio, time: ratio * displayDuration };
  };

  const handleProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !displayDuration) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = getProgressPosFromClientX(e.clientX);
    if (!pos) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    isScrubbingRef.current = true;
    scrubTimeRef.current = pos.time;
    setScrubTime(pos.time);
    setHoverInfo({ pct: pos.ratio * 100, time: pos.time });
    showControls();
  };

  const handleProgressPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pos = getProgressPosFromClientX(e.clientX);
    if (!pos) return;
    setHoverInfo({ pct: pos.ratio * 100, time: pos.time });
    if (isScrubbingRef.current) {
      scrubTimeRef.current = pos.time;
      setScrubTime(pos.time);
      showControls();
    }
  };

  const finishProgressScrub = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    if (!isScrubbingRef.current) return;
    isScrubbingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const finalTime = getProgressPosFromClientX(e.clientX)?.time ?? scrubTimeRef.current;
    scrubTimeRef.current = null;
    setScrubTime(null);
    if (commit && finalTime !== null) {
      seekToTime(finalTime);
    }
  };

  const handleProgressPointerLeave = () => {
    if (!isScrubbingRef.current) {
      setHoverInfo(null);
    }
  };

  const handleLocalSubtitleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const item: SubtitleItem = {
      id: `local_${Date.now()}`,
      url,
      lang: 'pob',
      label: file.name,
      addonName: 'Local',
      isLocal: true,
    };
    userTouchedSubRef.current = true;
    setUploadedSubtitles((prev) => [item, ...prev]);
    setSelectedSubLangKey('pob');
    setSelectedSubUrl(url);
    if (metaId) saveSeriesMediaPref(metaId, { subtitleLang: 'por' });
  };

  const handleCopyHash = async () => {
    const text = infoHash || resolvedSource.rawUrl;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      toast('Não foi possível copiar.', 'error');
    }
  };

  const togglePopover = (target: PlayerPopover) => {
    setPopover((prev) => (prev === target ? null : target));
    showControls();
  };

  const activeCueText = useMemo(() => {
    if (!selectedSubUrl || cues.length === 0) return '';
    const adjusted = displayTime - subOffset;
    return cues
      .filter((c) => adjusted >= c.start && adjusted <= c.end)
      .map((c) => c.text)
      .join('\n');
  }, [cues, displayTime, selectedSubUrl, subOffset]);

  const shownTime = scrubTime !== null ? scrubTime : displayTime;
  const progressPct = displayDuration > 0 ? Math.min(100, (shownTime / displayDuration) * 100) : 0;
  const bufferedPct =
    displayDuration > 0
      ? Math.min(100, ((isUsingFfmpeg ? engineOffset + bufferedEnd : bufferedEnd) / displayDuration) * 100)
      : 0;
  const effectiveVolume = muted ? 0 : volume;
  const backdropUrl = background || poster;
  const showCinematicLoader = (!hasFirstFrame || buffering) && !errorMsg;
  const displayLogoName = rawTitle || title;
  const subVerticalPos = state.settings.subtitleVerticalPos ?? 5;

  const yearLabel = releaseInfo || '';
  const seasonIdx = seasons.indexOf(sidebarSeason);

  return (
    <div
      ref={rootRef}
      className={`player-root${isElectron ? ' is-electron' : ''}${isFullscreen ? ' is-fullscreen' : ''}${controlsVisible || !hasFirstFrame || popover || scrubTime !== null ? '' : ' controls-hidden'}`}
      onMouseMove={showControls}
      onClick={(e) => {
        if (e.target === videoRef.current) {
          if (popover) setPopover(null);
          else togglePlay();
        }
      }}
    >
      <video
        ref={videoRef}
        className="player-video"
        playsInline
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onWaiting={() => setBuffering(true)}
        onLoadedData={(e) => {
          if (e.currentTarget.readyState >= 2) {
            setHasFirstFrame(true);
            setLoadPct(100);
          }
        }}
        onPlaying={() => {
          setHasFirstFrame(true);
          setBuffering(false);
          setLoadPct(100);
          runProbeOnce();
        }}
        onCanPlay={() => setBuffering(false)}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrentTime(v.currentTime);
          if (v.buffered.length > 0) setBufferedEnd(v.buffered.end(v.buffered.length - 1));
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onEnded={() => {
          if (isUsingFfmpeg) return;
          if (onProgress && displayDuration > 0) onProgress(displayDuration, displayDuration, true);
          if (state.settings.autoplayNext && nextEpisode && onSelectEpisode) onSelectEpisode(nextEpisode);
        }}
        onError={handleVideoError}
      />

      {/* Tela cinemática de carregamento */}
      {showCinematicLoader && (
        <div className={`player-loading-backdrop${hasFirstFrame ? ' rebuffer-only' : ''}`}>
          {!hasFirstFrame && (backdropUrl || poster) && (
            <SmartImage sources={[backdropUrl, poster]} alt="" className="player-loading-bg-img" />
          )}
          {!hasFirstFrame && <div className="player-loading-vignette" />}

          <div className="player-logo-stage">
            {logo && !logoImgError ? (
              <div className="player-logo-loader">
                <img
                  src={logo}
                  alt={displayLogoName}
                  className="player-logo-base"
                  onError={() => setLogoImgError(true)}
                />
                <img
                  src={logo}
                  alt=""
                  aria-hidden="true"
                  className="player-logo-fill"
                  style={{ clipPath: `inset(0 ${Math.max(0, 100 - loadPct)}% 0 0)` }}
                />
              </div>
            ) : (
              <div className="player-title-loader" aria-label={displayLogoName}>
                <span className="player-title-base">{displayLogoName}</span>
                <span
                  className="player-title-fill"
                  style={{ clipPath: `inset(0 ${Math.max(0, 100 - loadPct)}% 0 0)` }}
                >
                  {displayLogoName}
                </span>
              </div>
            )}

            <div className="player-loading-caption">
              {resolvedSource.isTorrent && torrentStats && (torrentStats.downloaded || 0) > 0 ? (
                <>
                  {Math.min(torrentStats.downloaded || 0, realBufferTargetBytes) / 1024 / 1024 < 0.05
                    ? '0.0'
                    : (Math.min(torrentStats.downloaded || 0, realBufferTargetBytes) / 1024 / 1024).toFixed(1)}{' '}
                  / {(realBufferTargetBytes / 1024 / 1024).toFixed(1)} MB • {torrentStats.peers || 0} peers •{' '}
                  {((torrentStats.downloadSpeed || 0) / 1024 / 1024).toFixed(2)} MB/s • {Math.round(loadPct)}%
                </>
              ) : resolvedSource.isTorrent ? (
                <>
                  Conectando peers ({torrentStats?.peers || 0})... {Math.round(loadPct)}%
                </>
              ) : (
                <>Carregando buffer... {Math.round(loadPct)}%</>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Legenda customizada com posição vertical ajustável */}
      {activeCueText && (
        <div
          className="player-subtitle-overlay"
          style={{
            bottom: `calc(${subVerticalPos}% + ${controlsVisible || popover ? '86px' : '18px'})`,
          }}
        >
          <span
            className="player-subtitle-text"
            style={{
              fontSize: `${(state.settings.subtitleSize / 100) * 24}px`,
              color: state.settings.subtitleColor,
              backgroundColor: hexToRgba('#000000', state.settings.subtitleBgOpacity),
            }}
          >
            {activeCueText}
          </span>
        </div>
      )}

      {/* Toast flutuante (canto superior direito) */}
      {playerBanner && (
        <div className="player-stremio-toast">
          <Check size={18} color="#22b365" strokeWidth={2.6} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="player-stremio-toast-title">{playerBanner.title}</div>
            <div className="player-stremio-toast-sub">{playerBanner.subtitle}</div>
          </div>
          <button
            type="button"
            className="player-stremio-toast-close"
            onClick={() => setPlayerBanner(null)}
            aria-label="Fechar aviso"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Erro */}
      {errorMsg && (
        <div className="player-status-overlay">
          <div style={{ fontSize: 17, fontWeight: 700, color: '#ffb2b0', maxWidth: 520 }}>{errorMsg}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {!resolvedSource.isBlob && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => startEngine('transcode', displayTime > 2 ? displayTime : 0, { forceCpu: true, notify: true })}
              >
                <Cpu size={16} /> Forçar Motor Interno CPU
              </button>
            )}
            {streamsList.length > 1 && (
              <button type="button" className="btn" onClick={() => setPopover('streams')}>
                Trocar de Fonte
              </button>
            )}
            <button type="button" className="btn" onClick={onBack}>
              Voltar
            </button>
          </div>
        </div>
      )}

      {/* Próximo episódio */}
      {nextEpCountdown !== null && nextEpisode && onSelectEpisode && (
        <div className="next-ep-card">
          <div style={{ fontSize: 11.5, color: '#f3d69d', fontWeight: 700, marginBottom: 4 }}>
            PRÓXIMO EPISÓDIO EM {nextEpCountdown}s
          </div>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>
            T{nextEpisode.season}:E{nextEpisode.episode} • {nextEpisode.title || nextEpisode.name}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onSelectEpisode(nextEpisode)}>
              <Play size={14} fill="currentColor" /> Reproduzir agora
            </button>
            <button type="button" className="btn btn-sm" onClick={() => { setDismissedNextEp(true); setNextEpCountdown(null); }}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Aba meia-lua direita */}
      {(episodes.length > 0 || streamsList.length > 1) && popover !== 'episodes' && (
        <button
          type="button"
          className={`player-edge-tab${controlsVisible || !hasFirstFrame ? '' : ' hidden'}`}
          title={episodes.length > 0 ? 'Episódios' : 'Fontes'}
          onClick={() => togglePopover(episodes.length > 0 ? 'episodes' : 'streams')}
        >
          <ChevronLeft size={20} />
        </button>
      )}

      {/* === POPOVER: STATISTICS (Foto 1) === */}
      {popover === 'stats' && (
        <div className="player-popover stats-popover" onClick={(e) => e.stopPropagation()}>
          <div className="popover-heading">Statistics</div>
          <div className="stats-grid">
            <div>
              <div className="stats-label">Peers</div>
              <div className="stats-value">{torrentStats?.peers ?? (resolvedSource.isTorrent ? 0 : '—')}</div>
            </div>
            <div>
              <div className="stats-label">Speed</div>
              <div className="stats-value">
                {torrentStats ? `${((torrentStats.downloadSpeed || 0) / 1024 / 1024).toFixed(2)} MB/s` : '—'}
              </div>
            </div>
            <div>
              <div className="stats-label">Completed</div>
              <div className="stats-value">
                {torrentStats ? `${(torrentStats.progress || 0).toFixed(1)} %` : resolvedSource.isTorrent ? '0.0 %' : 'Direto'}
              </div>
            </div>
          </div>

          <div className="stats-label" style={{ marginTop: 18, marginBottom: 8 }}>
            {infoHash ? 'Info hash' : 'Fonte'}
          </div>
          <div className="stats-hash-box">
            <span className="stats-hash-text">{infoHash || resolvedSource.rawUrl}</span>
            <button type="button" className="stats-copy-btn" onClick={handleCopyHash}>
              {copiedHash ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {/* === POPOVER: SUBTITLES 3 COLUNAS (Foto 2) === */}
      {popover === 'subs' && (
        <div className="player-popover subs-popover" onClick={(e) => e.stopPropagation()}>
          <div className="subs-col">
            <div className="popover-heading">Subtitles Languages</div>
            <div className="subs-scroll">
              <button
                type="button"
                className={`popover-option${selectedSubUrl === '' ? ' active' : ''}`}
                onClick={() => {
                  userTouchedSubRef.current = true;
                  setSelectedSubUrl('');
                  if (metaId) saveSeriesMediaPref(metaId, { subtitleLang: 'off' });
                }}
              >
                <span>OFF</span>
                {selectedSubUrl === '' && <span className="stremio-dot-active" />}
              </button>

              {languageGroups.map((group) => {
                const isSelectedLang = selectedSubLangKey === group.key;
                const hasActiveSub = group.items.some((i) => i.url === selectedSubUrl);
                return (
                  <button
                    key={group.key}
                    type="button"
                    className={`popover-option${isSelectedLang ? ' active' : ''}`}
                    onClick={() => setSelectedSubLangKey(group.key)}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {group.name}
                    </span>
                    {hasActiveSub && <span className="stremio-dot-active" />}
                  </button>
                );
              })}

              {languageGroups.length === 0 && (
                <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.55)', padding: '10px 6px' }}>
                  Nenhuma legenda encontrada ainda.
                </div>
              )}
            </div>
          </div>

          <div className="subs-col">
            <div className="popover-heading">Subtitles Variants</div>
            <div className="subs-scroll">
              {activeVariants.map((sub) => {
                const isCurrent = selectedSubUrl === sub.url;
                return (
                  <button
                    key={sub.id + sub.url}
                    type="button"
                    className={`popover-option variant${isCurrent ? ' active' : ''}`}
                    onClick={() => {
                      userTouchedSubRef.current = true;
                      setSelectedSubUrl(sub.url);
                      if (metaId) saveSeriesMediaPref(metaId, { subtitleLang: normalizeMediaLang(sub.lang) });
                    }}
                  >
                    <div style={{ minWidth: 0, textAlign: 'left' }}>
                      <div className="popover-variant-lang">
                        {sub.isEmbedded ? sub.lang : sub.label || sub.lang}
                      </div>
                      <div className="popover-variant-src">
                        {sub.addonName || (sub.isLocal ? 'Local' : 'Addon')}
                      </div>
                    </div>
                    {isCurrent && <span className="stremio-dot-active" />}
                  </button>
                );
              })}
              {activeVariants.length === 0 && (
                <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.55)', padding: '10px 6px' }}>
                  Selecione um idioma à esquerda.
                </div>
              )}
            </div>
          </div>

          <div className="subs-col">
            <div className="popover-heading">Subtitles Settings</div>

            <div className="stepper-block">
              <div className="stepper-label">Delay</div>
              <div className="stepper-pill">
                <button
                  type="button"
                  onClick={() => {
                    const v = Number((subOffset - 0.5).toFixed(1));
                    setSubOffset(v);
                    updateSettings({ subtitleOffset: v });
                  }}
                >
                  −
                </button>
                <span>{subOffset === 0 ? '--' : `${subOffset > 0 ? '+' : ''}${subOffset.toFixed(1)}s`}</span>
                <button
                  type="button"
                  onClick={() => {
                    const v = Number((subOffset + 0.5).toFixed(1));
                    setSubOffset(v);
                    updateSettings({ subtitleOffset: v });
                  }}
                >
                  +
                </button>
              </div>
            </div>

            <div className="stepper-block">
              <div className="stepper-label">Size</div>
              <div className="stepper-pill">
                <button
                  type="button"
                  onClick={() => updateSettings({ subtitleSize: Math.max(70, state.settings.subtitleSize - 10) })}
                >
                  −
                </button>
                <span>{state.settings.subtitleSize}%</span>
                <button
                  type="button"
                  onClick={() => updateSettings({ subtitleSize: Math.min(180, state.settings.subtitleSize + 10) })}
                >
                  +
                </button>
              </div>
            </div>

            <div className="stepper-block">
              <div className="stepper-label">Vertical Position</div>
              <div className="stepper-pill">
                <button
                  type="button"
                  onClick={() => updateSettings({ subtitleVerticalPos: Math.max(0, subVerticalPos - 2) })}
                >
                  −
                </button>
                <span>{subVerticalPos}%</span>
                <button
                  type="button"
                  onClick={() => updateSettings({ subtitleVerticalPos: Math.min(40, subVerticalPos + 2) })}
                >
                  +
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 'auto' }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: '100%' }}
                onClick={() => {
                  onRefreshSubtitles?.();
                  probeAttemptsRef.current = 0;
                  runProbe(true);
                  showBanner('Buscando legendas', 'Verificando addons e faixas embutidas...');
                }}
              >
                <RefreshCw size={13} /> Atualizar legendas
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: '100%' }}
                onClick={() => localFileInputRef.current?.click()}
              >
                <Upload size={13} /> Carregar .srt / .vtt
              </button>
            </div>
            <input
              ref={localFileInputRef}
              type="file"
              accept=".srt,.vtt"
              style={{ display: 'none' }}
              onChange={handleLocalSubtitleUpload}
            />
          </div>
        </div>
      )}

      {/* === POPOVER: AUDIO TRACKS (Foto 3) === */}
      {popover === 'audio' && (
        <div className="player-popover audio-popover" onClick={(e) => e.stopPropagation()}>
          <div className="popover-heading">Audio Tracks</div>

          <div className="audio-list">
            {audioTracks.length > 0 ? (
              audioTracks.map((track) => {
                const isSelected = selectedAudioOrder === track.audioOrder;
                return (
                  <button
                    key={track.streamIndex}
                    type="button"
                    className={`popover-option variant${isSelected ? ' active' : ''}`}
                    onClick={() => {
                      setSelectedAudioOrder(track.audioOrder);
                      if (metaId) {
                        saveSeriesMediaPref(metaId, {
                          audioLang: normalizeMediaLang(track.lang || track.title),
                        });
                      }
                      if (!resolvedSource.isBlob) {
                        const targetEngine: PlaybackEngine = isUsingFfmpeg ? engineMode : 'remux';
                        startEngine(targetEngine, displayTime, { audioOrder: track.audioOrder, notify: true });
                      }
                    }}
                  >
                    <div style={{ minWidth: 0, textAlign: 'left' }}>
                      <div className="popover-variant-lang">
                        {track.title || formatSubtitleLang(track.lang)}
                      </div>
                      <div className="popover-variant-src">
                        {track.channels} • {track.codec.toUpperCase()}
                      </div>
                    </div>
                    {isSelected && <span className="stremio-dot-active" />}
                  </button>
                );
              })
            ) : (
              <div className="popover-option variant active" style={{ cursor: 'default' }}>
                <div>
                  <div className="popover-variant-lang">Faixa Principal</div>
                  <div className="popover-variant-src">Stereo</div>
                </div>
                <span className="stremio-dot-active" />
              </div>
            )}
          </div>

          <div className="stepper-block" style={{ marginTop: 14 }}>
            <div className="stepper-label">Delay</div>
            <div className="stepper-pill">
              <button
                type="button"
                onClick={() => {
                  const v = Number((audioDelay - 0.5).toFixed(1));
                  setAudioDelay(v);
                  if (!resolvedSource.isBlob) {
                    startEngine(isUsingFfmpeg ? engineMode : 'remux', displayTime, { audioDelay: v, notify: false });
                  }
                }}
              >
                −
              </button>
              <span>{audioDelay === 0 ? '0s' : `${audioDelay > 0 ? '+' : ''}${audioDelay.toFixed(1)}s`}</span>
              <button
                type="button"
                onClick={() => {
                  const v = Number((audioDelay + 0.5).toFixed(1));
                  setAudioDelay(v);
                  if (!resolvedSource.isBlob) {
                    startEngine(isUsingFfmpeg ? engineMode : 'remux', displayTime, { audioDelay: v, notify: false });
                  }
                }}
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === SIDEBAR: EPISODES (Foto 4 — estilo VIGIL) === */}
      {popover === 'episodes' && (
        <aside className="episodes-sidebar" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="episodes-sidebar-close"
            onClick={() => setPopover(null)}
            title="Fechar"
          >
            <ChevronRight size={20} />
          </button>

          <div className="episodes-sidebar-brand">
            {logo && !logoImgError ? (
              <img src={logo} alt={displayLogoName} onError={() => setLogoImgError(true)} />
            ) : (
              <h2>{displayLogoName}</h2>
            )}
          </div>

          {(yearLabel || runtime) && (
            <div className="episodes-sidebar-meta">
              <span>{yearLabel}</span>
              <span>{runtime}</span>
            </div>
          )}

          {description && <p className="episodes-sidebar-desc">{description}</p>}

          {seasons.length > 0 && (
            <div className="episodes-season-picker">
              <button
                type="button"
                className="season-circle-btn"
                disabled={seasonIdx <= 0}
                onClick={() => setSidebarSeason(seasons[Math.max(0, seasonIdx - 1)])}
              >
                <ChevronLeft size={16} />
              </button>
              <select
                className="season-pill-select"
                value={sidebarSeason}
                onChange={(e) => setSidebarSeason(Number(e.target.value))}
              >
                {seasons.map((s) => (
                  <option key={s} value={s}>
                    Season {s}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="season-circle-btn"
                disabled={seasonIdx >= seasons.length - 1}
                onClick={() => setSidebarSeason(seasons[Math.min(seasons.length - 1, seasonIdx + 1)])}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          <div className="episodes-sidebar-list">
            {seasonEpisodes.map((ep) => {
              const active = ep.id === activeVideoId;
              const watched = isVideoWatched ? isVideoWatched(ep.id) : false;
              const progEntry = Object.values(progressMap).find((p) => p.videoId === ep.id);
              const pct =
                progEntry && progEntry.duration > 0
                  ? Math.min(100, (progEntry.currentTime / progEntry.duration) * 100)
                  : active && displayDuration > 0
                  ? progressPct
                  : 0;

              return (
                <button
                  key={ep.id}
                  type="button"
                  className={`episodes-sidebar-item${active ? ' active' : ''}`}
                  onClick={() => {
                    onSelectEpisode?.(ep);
                    setPopover(null);
                  }}
                >
                  <div className="episodes-sidebar-thumb">
                    <SmartImage
                      sources={[ep.thumbnail, backdropUrl, poster]}
                      alt=""
                      loading="lazy"
                      fallback={<div className="episodes-thumb-fallback">{ep.episode ?? ep.number}</div>}
                    />
                    {watched && (
                      <span className="ep-check-badge">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                    {pct > 2 && !watched && (
                      <div className="ep-progress-track">
                        <div className="ep-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="episodes-sidebar-body">
                    <div className="episodes-sidebar-title">
                      {ep.episode ?? ep.number}. {ep.title || ep.name || 'Episódio'}
                    </div>
                    {ep.released && (
                      <div className="episodes-sidebar-date">{formatEpisodeDate(ep.released)}</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* === POPOVER: SPEED === */}
      {popover === 'speed' && (
        <div className="player-popover compact-popover" onClick={(e) => e.stopPropagation()}>
          <div className="popover-heading">Velocidade</div>
          {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
            <button
              key={r}
              type="button"
              className={`popover-option${playbackRate === r ? ' active' : ''}`}
              onClick={() => {
                setPlaybackRate(r);
                if (videoRef.current) videoRef.current.playbackRate = r;
                updateSettings({ playbackRate: r });
                setPopover(null);
              }}
            >
              <span>{r === 1 ? 'Normal (1x)' : `${r}x`}</span>
              {playbackRate === r && <span className="stremio-dot-active" />}
            </button>
          ))}
        </div>
      )}

      {/* === POPOVER: STREAMS === */}
      {popover === 'streams' && (
        <div className="player-popover streams-popover" onClick={(e) => e.stopPropagation()}>
          <div className="popover-heading">Fontes disponíveis</div>
          <div className="subs-scroll">
            {streamsList.map((item, idx) => {
              const isCurrent = item.url === stream.url && item.infoHash === stream.infoHash;
              return (
                <button
                  key={`${item.url || item.infoHash || idx}`}
                  type="button"
                  className={`popover-option variant${isCurrent ? ' active' : ''}`}
                  onClick={() => {
                    onSelectStream?.(item);
                    setPopover(null);
                  }}
                >
                  <div style={{ minWidth: 0, textAlign: 'left' }}>
                    <div className="popover-variant-lang">{item.name || item.addonName || 'Stream'}</div>
                    <div className="popover-variant-src" style={{ whiteSpace: 'normal', lineHeight: 1.3 }}>
                      {item.title || item.description || item.url}
                    </div>
                  </div>
                  {isCurrent && <span className="stremio-dot-active" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* === POPOVER: MORE === */}
      {popover === 'more' && (
        <div className="player-popover compact-popover" onClick={(e) => e.stopPropagation()}>
          <div className="popover-heading">Motor de Reprodução</div>
          {!resolvedSource.isBlob && (
            <>
              <button
                type="button"
                className={`popover-option${engineMode === 'remux' ? ' active' : ''}`}
                onClick={() => {
                  startEngine('remux', displayTime, { notify: true });
                  setPopover(null);
                }}
              >
                <span>Remux Rápido (-c:v copy)</span>
                {engineMode === 'remux' && <span className="stremio-dot-active" />}
              </button>
              <button
                type="button"
                className={`popover-option${engineMode === 'transcode' && !forceCpuFlag ? ' active' : ''}`}
                onClick={() => {
                  startEngine('transcode', displayTime, { forceCpu: false, notify: true });
                  setPopover(null);
                }}
              >
                <span>Transcode HD (GPU / Auto)</span>
                {engineMode === 'transcode' && !forceCpuFlag && <span className="stremio-dot-active" />}
              </button>
              <button
                type="button"
                className={`popover-option${engineMode === 'transcode' && forceCpuFlag ? ' active' : ''}`}
                onClick={() => {
                  startEngine('transcode', displayTime, { forceCpu: true, notify: true });
                  setPopover(null);
                }}
              >
                <span>Transcode CPU (WebM)</span>
                {engineMode === 'transcode' && forceCpuFlag && <span className="stremio-dot-active" />}
              </button>
            </>
          )}
          {hlsLevels.length > 0 && !isUsingFfmpeg && (
            <div className="stepper-block" style={{ marginTop: 10 }}>
              <div className="stepper-label">Qualidade HLS</div>
              <select
                className="select-field"
                style={{ width: '100%', height: 34 }}
                value={activeHlsLevel}
                onChange={(e) => {
                  if (hlsRef.current) {
                    const lvl = Number(e.target.value);
                    hlsRef.current.currentLevel = lvl;
                    setActiveHlsLevel(lvl);
                  }
                }}
              >
                <option value={-1}>Automática</option>
                {hlsLevels.map((lvl) => (
                  <option key={lvl.index} value={lvl.index}>{lvl.label}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* === OSD CONTROLS === */}
      <div className={`player-osd${controlsVisible || !hasFirstFrame || popover || scrubTime !== null ? '' : ' hidden'}`}>
        <div className="player-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
            <button
              type="button"
              className="player-btn"
              onClick={() => {
                if (onProgress && displayDuration > 0) {
                  onProgress(displayTime, displayDuration, displayTime / displayDuration >= 0.92);
                }
                onBack();
              }}
              title="Voltar (Esc)"
            >
              <ChevronLeft size={24} strokeWidth={2} />
            </button>
            <div className="player-title-inline" title={title}>
              {title}
            </div>
          </div>

          <button type="button" className="player-btn" onClick={toggleFullscreen} title="Tela cheia (F)">
            {isFullscreen ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
          </button>
        </div>

        <div className="player-bottom">
          <div className="player-seek-row">
            <span className="player-time-edge">{formatTimeHMS(shownTime)}</span>

            <div
              ref={progressWrapRef}
              className={`player-progress-wrap${scrubTime !== null ? ' scrubbing' : ''}`}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleProgressPointerDown}
              onPointerMove={handleProgressPointerMove}
              onPointerUp={(e) => finishProgressScrub(e, true)}
              onPointerCancel={(e) => finishProgressScrub(e, false)}
              onPointerLeave={handleProgressPointerLeave}
            >
              {hoverInfo && (
                <div className="player-hover-tooltip" style={{ left: `${hoverInfo.pct}%` }}>
                  {formatTimeHMS(hoverInfo.time)}
                </div>
              )}
              <div className="player-progress-bg">
                <div className="player-progress-buffer" style={{ width: `${bufferedPct}%` }} />
                <div className="player-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="player-progress-thumb" style={{ left: `${progressPct}%` }} />
            </div>

            <span className="player-time-edge">
              {displayDuration > 0 ? formatTimeHMS(displayDuration) : '--:--:--'}
            </span>
          </div>

          <div className="player-controls-row">
            <div className="player-controls-group">
              <button type="button" className="player-btn" onClick={togglePlay} title="Play/Pause (Espaço)">
                {playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
              </button>

              {nextEpisode && onSelectEpisode ? (
                <button type="button" className="player-btn" onClick={() => onSelectEpisode(nextEpisode)} title="Próximo episódio (N)">
                  <SkipForward size={20} strokeWidth={1.8} />
                </button>
              ) : (
                <button type="button" className="player-btn" onClick={() => seekToTime(displayTime + 10)} title="Avançar 10s">
                  <SkipForward size={20} strokeWidth={1.8} />
                </button>
              )}

              <button
                type="button"
                className="player-btn"
                onClick={() => {
                  if (!videoRef.current) return;
                  videoRef.current.muted = !videoRef.current.muted;
                  setMuted(videoRef.current.muted);
                }}
                title="Mudo (M)"
              >
                {muted || volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
              </button>

              <input
                type="range"
                className="player-volume-slider"
                min={0}
                max={1}
                step={0.02}
                value={effectiveVolume}
                style={{
                  background: `linear-gradient(90deg, #f7f4ee 0%, #e88459 ${effectiveVolume * 100}%, rgba(255,255,255,0.22) ${effectiveVolume * 100}%)`,
                }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setMuted(v === 0);
                  if (videoRef.current) {
                    videoRef.current.volume = v;
                    videoRef.current.muted = v === 0;
                  }
                }}
              />
            </div>

            <div className="player-controls-group">
              <button type="button" className="player-btn" onClick={togglePiP} title="Picture-in-Picture">
                <PictureInPicture2 size={19} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className={`player-btn${popover === 'stats' ? ' popover-open' : ''}`}
                onClick={() => togglePopover('stats')}
                title="Estatísticas (Peers / Speed / Info Hash)"
              >
                <Globe size={19} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className={`player-btn${popover === 'speed' ? ' popover-open' : ''}`}
                onClick={() => togglePopover('speed')}
                title="Velocidade"
              >
                <Gauge size={19} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className={`player-btn${popover === 'subs' ? ' popover-open' : selectedSubUrl ? ' active' : ''}`}
                onClick={() => togglePopover('subs')}
                title="Legendas (C)"
              >
                <Subtitles size={19} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className={`player-btn${popover === 'audio' ? ' popover-open' : ''}`}
                onClick={() => togglePopover('audio')}
                title="Faixas de Áudio"
              >
                <AudioWaveform size={19} strokeWidth={1.7} />
              </button>

              {episodes.length > 0 && (
                <button
                  type="button"
                  className={`player-btn${popover === 'episodes' ? ' popover-open' : ''}`}
                  onClick={() => togglePopover('episodes')}
                  title="Episódios"
                >
                  <ListVideo size={19} strokeWidth={1.7} />
                </button>
              )}

              <button
                type="button"
                className={`player-btn${popover === 'streams' ? ' popover-open' : ''}`}
                onClick={() => togglePopover('streams')}
                title="Trocar Fonte"
              >
                <TvMinimalPlay size={19} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className={`player-btn${popover === 'more' ? ' popover-open' : ''}`}
                onClick={() => togglePopover('more')}
                title="Mais opções / Motor"
              >
                <MoreHorizontal size={20} strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
