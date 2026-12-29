import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import {
  extractInfoHashFromMagnet,
  fetchMeta,
  fetchStreamsFromAllAddons,
  fetchSubtitlesFromAllAddons,
  formatSubtitleLang,
  sortStreamsByPreferredQuality,
} from '../services/addonClient';
import { VideoPlayer } from '../components/VideoPlayer';
import type { PlayerLaunchState, StreamItem, SubtitleItem, VideoEpisode } from '../types/stremio';

export const PlayerPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { state, updateProgress, isWatched, toast } = useApp();

  const initialLaunch = location.state as PlayerLaunchState | null;
  const queryUrl = searchParams.get('url') || undefined;
  const queryMagnet = searchParams.get('magnet') || undefined;

  const [currentStream, setCurrentStream] = useState<StreamItem | null>(() => {
    if (initialLaunch?.stream) return initialLaunch.stream;
    if (queryMagnet) {
      return { name: 'Magnet', title: queryMagnet, infoHash: extractInfoHashFromMagnet(queryMagnet) };
    }
    if (queryUrl) {
      return { name: 'URL Direta', title: queryUrl, url: queryUrl };
    }
    return null;
  });

  const metaId = initialLaunch?.metaId;
  const metaType = initialLaunch?.metaType;
  const metaName = initialLaunch?.metaName || (queryMagnet ? 'Stream Magnet' : 'Reprodução');

  const [activeVideoId, setActiveVideoId] = useState<string | undefined>(initialLaunch?.videoId);
  const [activeEpisodeTitle, setActiveEpisodeTitle] = useState<string | undefined>(initialLaunch?.episodeTitle);
  const [activeSeason, setActiveSeason] = useState<number | undefined>(initialLaunch?.season);
  const [activeEpisode, setActiveEpisode] = useState<number | undefined>(initialLaunch?.episode);
  const [streamsList, setStreamsList] = useState<StreamItem[]>(initialLaunch?.allStreams || []);
  const [episodes, setEpisodes] = useState<VideoEpisode[]>([]);
  const [addonSubtitles, setAddonSubtitles] = useState<SubtitleItem[]>([]);

  const [metaLogo, setMetaLogo] = useState<string | undefined>(() => {
    if (initialLaunch?.logo) return initialLaunch.logo;
    if (metaId && metaId.startsWith('tt')) return `https://images.metahub.space/logo/medium/${metaId}/img`;
    return undefined;
  });

  const [metaBackground, setMetaBackground] = useState<string | undefined>(() => {
    if (initialLaunch?.background) return initialLaunch.background;
    if (metaId && metaId.startsWith('tt')) return `https://images.metahub.space/background/medium/${metaId}/img`;
    return initialLaunch?.poster;
  });

  const [metaReleaseInfo, setMetaReleaseInfo] = useState<string | undefined>(initialLaunch?.releaseInfo);
  const [metaRuntime, setMetaRuntime] = useState<string | undefined>(initialLaunch?.runtime);
  const [metaDescription, setMetaDescription] = useState<string | undefined>(initialLaunch?.description);

  // Carrega metadata (episódios, logo, backdrop, ano, duração, sinopse)
  useEffect(() => {
    if (!metaId || !metaType) return;
    fetchMeta(state.addons, metaType, metaId)
      .then((res) => {
        if (res.meta?.videos) setEpisodes(res.meta.videos);
        if (res.meta?.logo) setMetaLogo(res.meta.logo);
        if (res.meta?.background) setMetaBackground(res.meta.background);
        if (res.meta?.releaseInfo) setMetaReleaseInfo(res.meta.releaseInfo);
        if (res.meta?.runtime) setMetaRuntime(res.meta.runtime);
        if (res.meta?.description) setMetaDescription(res.meta.description);
      })
      .catch(() => {});
  }, [metaId, metaType, state.addons]);

  // Carrega TODAS as legendas de todos os addons de legenda
  const refreshAddonSubtitles = useCallback(async () => {
    if (!metaType || !activeVideoId) {
      setAddonSubtitles([]);
      return;
    }
    const remote = await fetchSubtitlesFromAllAddons(state.addons, metaType, activeVideoId, state.settings.subtitleLang);
    setAddonSubtitles(remote);
  }, [metaType, activeVideoId, state.addons, state.settings.subtitleLang]);

  useEffect(() => {
    if (!metaType || !activeVideoId) {
      setAddonSubtitles([]);
      return;
    }
    let active = true;
    fetchSubtitlesFromAllAddons(state.addons, metaType, activeVideoId, state.settings.subtitleLang).then((remote) => {
      if (active) setAddonSubtitles(remote);
    });
    return () => {
      active = false;
    };
  }, [metaType, activeVideoId, state.addons, state.settings.subtitleLang]);

  const mergedSubtitles = useMemo(() => {
    const localSubs = initialLaunch?.localSubtitles || [];
    const streamSubs: SubtitleItem[] = (currentStream?.subtitles || []).map((s, idx) => ({
      ...s,
      id: s.id || `stream_sub_${idx}`,
      lang: (s.lang || 'und').toLowerCase(),
      addonName: s.addonName || currentStream?.addonName || 'Stream',
      label: formatSubtitleLang(s.lang || 'und'),
    }));

    const seen = new Set<string>();
    const out: SubtitleItem[] = [];
    for (const s of [...localSubs, ...streamSubs, ...addonSubtitles]) {
      if (!s.url || seen.has(s.url)) continue;
      seen.add(s.url);
      out.push(s);
    }
    return out;
  }, [initialLaunch?.localSubtitles, currentStream, addonSubtitles]);

  // Carrega streams em segundo plano quando o player abre via retomada rápida (1 clique)
  useEffect(() => {
    if (streamsList.length > 0 || !metaType) return;
    const targetId = activeVideoId || metaId;
    if (!targetId) return;
    let active = true;
    fetchStreamsFromAllAddons(state.addons, metaType, targetId)
      .then((groups) => {
        if (!active) return;
        const flat = sortStreamsByPreferredQuality(
          groups.flatMap((g) => g.streams),
          state.settings.preferredQuality || '1080p'
        );
        if (flat.length > 0) setStreamsList(flat);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [streamsList.length, metaType, activeVideoId, metaId, state.addons, state.settings.preferredQuality]);

  const handleProgress = useCallback(
    (currentTime: number, duration: number, watched?: boolean) => {
      if (!metaId || !metaType) return;
      updateProgress({
        metaId,
        videoId: activeVideoId || metaId,
        type: metaType,
        name: metaName,
        poster: initialLaunch?.poster,
        background: metaBackground,
        season: activeSeason,
        episode: activeEpisode,
        episodeTitle: activeEpisodeTitle,
        currentTime,
        duration,
        updatedAt: new Date().toISOString(),
        watched,
        lastStream: currentStream || undefined,
      });
    },
    [metaId, metaType, activeVideoId, metaName, initialLaunch?.poster, metaBackground, activeSeason, activeEpisode, activeEpisodeTitle, currentStream, updateProgress]
  );

  const handleSelectEpisode = useCallback(
    async (ep: VideoEpisode) => {
      if (!metaType) return;
      toast(`Carregando T${ep.season}:E${ep.episode}...`, 'info');
      const groups = await fetchStreamsFromAllAddons(state.addons, metaType, ep.id);
      const flat = sortStreamsByPreferredQuality(
        groups.flatMap((g) => g.streams),
        state.settings.preferredQuality || '1080p'
      );
      if (flat.length === 0) {
        toast('Nenhum stream encontrado para este episódio.', 'error');
        return;
      }
      setActiveVideoId(ep.id);
      setActiveSeason(ep.season);
      setActiveEpisode(ep.episode ?? ep.number);
      setActiveEpisodeTitle(ep.title || ep.name);
      setStreamsList(flat);
      setCurrentStream(flat[0]);
    },
    [metaType, state.addons, state.settings.preferredQuality, toast]
  );

  const formattedTitle = useMemo(() => {
    if (activeSeason && activeEpisode) {
      const epLabel = activeEpisodeTitle || `Episode ${activeEpisode}`;
      return `${metaName} - ${epLabel} (${activeSeason}x${activeEpisode})`;
    }
    return metaName;
  }, [metaName, activeSeason, activeEpisode, activeEpisodeTitle]);

  if (!currentStream) {
    return (
      <div className="page-content">
        <div className="empty-state">
          <h3>Nenhum stream selecionado</h3>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
            Voltar ao Início
          </button>
        </div>
      </div>
    );
  }

  return (
    <VideoPlayer
      metaId={metaId}
      title={formattedTitle}
      rawTitle={metaName}
      background={metaBackground}
      poster={initialLaunch?.poster}
      logo={metaLogo}
      releaseInfo={metaReleaseInfo}
      runtime={metaRuntime}
      description={metaDescription}
      stream={currentStream}
      magnetOverride={queryMagnet}
      startTime={initialLaunch?.startTime || 0}
      subtitles={mergedSubtitles}
      episodes={episodes}
      activeVideoId={activeVideoId}
      isVideoWatched={isWatched}
      progressMap={state.progress}
      streamsList={streamsList}
      onBack={() => navigate(-1)}
      onProgress={handleProgress}
      onSelectEpisode={handleSelectEpisode}
      onSelectStream={(s) => setCurrentStream(s)}
      onRefreshSubtitles={refreshAddonSubtitles}
    />
  );
};
