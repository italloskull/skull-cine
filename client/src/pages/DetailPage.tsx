import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ExternalLink,
  Film,
  Link2,
  Play,
  Star,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SmartImage } from '../components/SmartImage';
import {
  detectStreamQuality,
  extractInfoHashFromMagnet,
  fetchMeta,
  fetchStreamsFromAllAddons,
  isMagnetUrl,
  sortStreamsByPreferredQuality,
  type StreamQualityTier,
} from '../services/addonClient';
import type {
  AddonStreamGroup,
  MetaDetail,
  PlayerLaunchState,
  StreamItem,
  VideoEpisode,
} from '../types/stremio';

export const DetailPage: React.FC = () => {
  const { type = 'movie', id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { state, isInLibrary, toggleLibrary, isWatched, toggleWatched, toast } = useApp();

  const decodedId = decodeURIComponent(id);
  const initialVideo = searchParams.get('video') || '';

  const [meta, setMeta] = useState<MetaDetail | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaErrors, setMetaErrors] = useState<string[]>([]);

  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [activeVideoId, setActiveVideoId] = useState<string>(initialVideo || decodedId);

  const [streamGroups, setStreamGroups] = useState<AddonStreamGroup[]>([]);
  const [streamsLoading, setStreamsLoading] = useState(false);
  const [addonFilter, setAddonFilter] = useState<string>('all');
  const [qualityFilter, setQualityFilter] = useState<'smart' | '1080p' | '720p' | '4k' | 'all'>('smart');

  const [trailerOpen, setTrailerOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualLink, setManualLink] = useState('');
  const [showAllCast, setShowAllCast] = useState(false);
  const [logoIdx, setLogoIdx] = useState(0);

  useEffect(() => {
    let active = true;
    setMetaLoading(true);
    setMetaErrors([]);
    setShowAllCast(false);
    setLogoIdx(0);
    fetchMeta(state.addons, type, decodedId)
      .then((res) => {
        if (!active) return;
        setMeta(res.meta);
        setMetaErrors(res.errors);
        if (res.meta?.videos?.length) {
          const matched = initialVideo ? res.meta.videos.find((v) => v.id === initialVideo) : null;
          const firstRegular = res.meta.videos.find((v) => (v.season ?? 1) > 0);
          const first = matched || firstRegular || res.meta.videos[0];
          setSelectedSeason(first.season ?? 1);
          setActiveVideoId(first.id);
        } else {
          setActiveVideoId(decodedId);
        }
      })
      .finally(() => {
        if (active) setMetaLoading(false);
      });

    return () => {
      active = false;
    };
  }, [type, decodedId, state.addons, initialVideo]);

  useEffect(() => {
    if (!activeVideoId) return;
    let active = true;
    setStreamsLoading(true);
    fetchStreamsFromAllAddons(state.addons, type, activeVideoId)
      .then((groups) => {
        if (active) setStreamGroups(groups);
      })
      .finally(() => {
        if (active) setStreamsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [type, activeVideoId, state.addons]);

  const seasons = useMemo(() => {
    if (!meta?.videos?.length) return [];
    const set = new Set<number>();
    for (const v of meta.videos) set.add(v.season ?? 1);
    return Array.from(set).sort((a, b) => a - b);
  }, [meta]);

  const seasonEpisodes = useMemo(() => {
    if (!meta?.videos?.length) return [];
    return meta.videos
      .filter((v) => (v.season ?? 1) === selectedSeason)
      .sort((a, b) => (a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0));
  }, [meta, selectedSeason]);

  const activeEpisode: VideoEpisode | undefined = useMemo(
    () => meta?.videos?.find((v) => v.id === activeVideoId),
    [meta, activeVideoId]
  );

  const { directors, castList, writers } = useMemo(() => {
    const dedupe = (list: string[]): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const raw of list) {
        const clean = raw.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
      }
      return out;
    };

    const links = meta?.links || [];
    const linkNames = (pattern: RegExp) =>
      links.filter((l) => l?.name && pattern.test(l.category || '')).map((l) => l.name);

    const dir = dedupe(meta?.director?.length ? meta.director : linkNames(/director/i));
    const cast = dedupe(meta?.cast?.length ? meta.cast : linkNames(/cast|actor/i));
    const wr = dedupe(meta?.writer?.length ? meta.writer : linkNames(/writer/i));
    return { directors: dir, castList: cast, writers: wr };
  }, [meta]);

  const visibleCast = showAllCast ? castList : castList.slice(0, 10);
  const hiddenCastCount = Math.max(0, castList.length - visibleCast.length);

  const preferredQuality = state.settings.preferredQuality || '1080p';

  const allUnfilteredStreams = useMemo(() => {
    const out: StreamItem[] = [];
    for (const g of streamGroups) {
      if (addonFilter !== 'all' && g.addonId !== addonFilter) continue;
      out.push(...g.streams);
    }
    return sortStreamsByPreferredQuality(out, preferredQuality);
  }, [streamGroups, addonFilter, preferredQuality]);

  const qualityCounts = useMemo(() => {
    const counts: Record<StreamQualityTier, number> = { '1080p': 0, '720p': 0, '4k': 0, sd: 0, unknown: 0 };
    for (const s of allUnfilteredStreams) {
      counts[detectStreamQuality(s)] += 1;
    }
    return counts;
  }, [allUnfilteredStreams]);

  const flatStreams = useMemo(() => {
    if (qualityFilter === 'smart' || qualityFilter === 'all') return allUnfilteredStreams;
    return allUnfilteredStreams.filter((s) => detectStreamQuality(s) === qualityFilter);
  }, [allUnfilteredStreams, qualityFilter]);

  const launchStream = (stream: StreamItem) => {
    if (stream.externalUrl && !stream.url && !stream.infoHash) {
      window.open(stream.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    const savedProgress = state.progress[decodedId];
    const startTime =
      savedProgress && savedProgress.videoId === activeVideoId ? savedProgress.currentTime : 0;

    const launch: PlayerLaunchState = {
      stream,
      metaId: decodedId,
      metaType: type,
      metaName: meta?.name || decodedId,
      poster: meta?.poster,
      background:
        meta?.background ||
        (decodedId.startsWith('tt') ? `https://images.metahub.space/background/medium/${decodedId}/img` : undefined),
      logo:
        meta?.logo ||
        (decodedId.startsWith('tt') ? `https://images.metahub.space/logo/medium/${decodedId}/img` : undefined),
      releaseInfo: meta?.releaseInfo,
      runtime: meta?.runtime,
      description: meta?.description,
      videoId: activeVideoId,
      season: activeEpisode?.season,
      episode: activeEpisode?.episode ?? activeEpisode?.number,
      episodeTitle: activeEpisode?.title || activeEpisode?.name,
      startTime,
      allStreams: flatStreams,
    };

    navigate('/player', { state: launch });
  };

  const handleManualPlay = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualLink.trim();
    if (!raw) return;
    if (isMagnetUrl(raw)) {
      launchStream({
        name: 'Magnet Manual',
        title: raw,
        infoHash: extractInfoHashFromMagnet(raw),
      });
      setManualModalOpen(false);
      return;
    }
    if (/^https?:\/\//i.test(raw)) {
      launchStream({
        name: 'URL Manual',
        title: raw,
        url: raw,
      });
      setManualModalOpen(false);
      return;
    }
    toast('Cole um link http(s):// ou magnet:? válido.', 'error');
  };

  if (metaLoading) {
    return (
      <div className="page-content">
        <div className="skeleton" style={{ height: 340, width: '100%', borderRadius: 18 }} />
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="page-content">
        <div className="empty-state">
          <Film size={42} />
          <h3>Não foi possível carregar este título</h3>
          <p>{metaErrors.join(' • ') || 'Nenhum addon retornou metadados para este ID.'}</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate(-1)}>
            Voltar
          </button>
        </div>
      </div>
    );
  }

  const trailerKey = meta.trailers?.[0]?.source;
  const metahubBg = decodedId.startsWith('tt')
    ? `https://images.metahub.space/background/medium/${decodedId}/img`
    : undefined;
  const metahubPoster = decodedId.startsWith('tt')
    ? `https://images.metahub.space/poster/medium/${decodedId}/img`
    : undefined;
  const logoCandidates: string[] = [];
  if (meta.logo) logoCandidates.push(meta.logo);
  if (decodedId.startsWith('tt')) {
    const metahubLogo = `https://images.metahub.space/logo/medium/${decodedId}/img`;
    if (!logoCandidates.includes(metahubLogo)) logoCandidates.push(metahubLogo);
  }
  const activeLogoUrl = logoCandidates[logoIdx];

  return (
    <div className="detail-page">
      {(meta.poster || metahubPoster || meta.background || metahubBg) && (
        <div className="detail-backdrop">
          <SmartImage sources={[meta.poster, metahubPoster, meta.background, metahubBg]} alt="" />
        </div>
      )}

      <div className="detail-grid">
        <div className="detail-left">
          <div className="detail-hero">
            <div className="detail-poster">
              <SmartImage
                sources={[meta.poster, metahubPoster]}
                alt={meta.name}
                fallback={<div className="poster-fallback">{meta.name}</div>}
              />
            </div>

            <div className="detail-info">
              {activeLogoUrl ? (
                <div className="detail-logo-wrap">
                  <img
                    key={activeLogoUrl}
                    className="detail-logo-img"
                    src={activeLogoUrl}
                    alt={meta.name}
                    referrerPolicy="no-referrer"
                    onError={() => setLogoIdx((i) => i + 1)}
                    onLoad={(e) => {
                      if (e.currentTarget.naturalWidth < 10) setLogoIdx((i) => i + 1);
                    }}
                  />
                </div>
              ) : (
                <h1>{meta.name}</h1>
              )}

              <div className="detail-meta-row">
                {meta.imdbRating && (
                  <span className="hero-rating">
                    <Star size={14} fill="currentColor" />
                    {meta.imdbRating}
                  </span>
                )}
                {meta.releaseInfo && <span>{meta.releaseInfo}</span>}
                {meta.runtime && <span>{meta.runtime}</span>}
                {meta.country && <span>{meta.country}</span>}
              </div>

              {meta.genres && meta.genres.length > 0 && (
                <div className="detail-genres">
                  {meta.genres.map((g) => (
                    <button
                      key={g}
                      type="button"
                      className="chip"
                      onClick={() => navigate(`/discover?type=${encodeURIComponent(type)}&genre=${encodeURIComponent(g)}`)}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}

              {meta.description && <p className="detail-desc">{meta.description}</p>}

              <div className="detail-credits">
                {directors.length > 0 && (
                  <div className="detail-credits-row">
                    <strong className="detail-credits-label">Direção:</strong>
                    <div className="detail-credits-list">
                      {directors.map((person) => (
                        <button
                          key={person}
                          type="button"
                          className="credit-person-btn"
                          title={`Ver filmes e séries de ${person}`}
                          onClick={() => navigate(`/person/${encodeURIComponent(person)}?role=director`)}
                        >
                          {person}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {writers.length > 0 && (
                  <div className="detail-credits-row">
                    <strong className="detail-credits-label">Roteiro:</strong>
                    <div className="detail-credits-list">
                      {writers.map((person) => (
                        <button
                          key={person}
                          type="button"
                          className="credit-person-btn"
                          title={`Ver filmes e séries de ${person}`}
                          onClick={() => navigate(`/person/${encodeURIComponent(person)}?role=writer`)}
                        >
                          {person}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {castList.length > 0 && (
                  <div className="detail-credits-row">
                    <strong className="detail-credits-label">Elenco:</strong>
                    <div className="detail-credits-list">
                      {visibleCast.map((person) => (
                        <button
                          key={person}
                          type="button"
                          className="credit-person-btn"
                          title={`Ver filmes e séries de ${person}`}
                          onClick={() => navigate(`/person/${encodeURIComponent(person)}?role=cast`)}
                        >
                          {person}
                        </button>
                      ))}
                      {castList.length > 10 && (
                        <button
                          type="button"
                          className="credit-person-btn credit-person-btn--more"
                          onClick={() => setShowAllCast((prev) => !prev)}
                        >
                          {showAllCast ? 'Mostrar menos' : `+${hiddenCastCount} mais`}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="detail-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    toggleLibrary({
                      id: meta.id,
                      type: meta.type,
                      name: meta.name,
                      poster: meta.poster,
                      background: meta.background,
                      releaseInfo: meta.releaseInfo,
                      imdbRating: meta.imdbRating,
                    })
                  }
                >
                  {isInLibrary(meta.id) ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
                  {isInLibrary(meta.id) ? 'Na Biblioteca' : 'Adicionar à Biblioteca'}
                </button>

                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    toggleWatched(activeVideoId, {
                      id: meta.id,
                      type: meta.type,
                      name: meta.name,
                      poster: meta.poster,
                      background: meta.background,
                      releaseInfo: meta.releaseInfo,
                      imdbRating: meta.imdbRating,
                    })
                  }
                >
                  <Check size={16} />
                  {isWatched(activeVideoId) ? 'Assistido' : 'Marcar assistido'}
                </button>

                {trailerKey && (
                  <button type="button" className="btn" onClick={() => setTrailerOpen(true)}>
                    <Play size={15} /> Trailer
                  </button>
                )}
              </div>
            </div>
          </div>

          {meta.videos && meta.videos.length > 0 && (
            <section className="episodes-panel">
              <div className="season-tabs">
                {seasons.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`chip${selectedSeason === s ? ' active' : ''}`}
                    onClick={() => setSelectedSeason(s)}
                  >
                    Temporada {s}
                  </button>
                ))}
              </div>

              <div className="episode-list">
                {seasonEpisodes.map((ep) => {
                  const watched = isWatched(ep.id);
                  return (
                    <div
                      key={ep.id}
                      className={`episode-item${ep.id === activeVideoId ? ' active' : ''}`}
                      onClick={() => setActiveVideoId(ep.id)}
                    >
                      <div className="episode-thumb">
                        <SmartImage
                          sources={[ep.thumbnail, meta.background, metahubBg, meta.poster, metahubPoster]}
                          alt=""
                          loading="lazy"
                          fallback={
                            <div className="episode-thumb-fallback">
                              E{ep.episode ?? ep.number ?? '?'}
                            </div>
                          }
                        />
                      </div>
                      <div className="episode-body">
                        <div className="episode-title">
                          {ep.episode ?? ep.number}. {ep.title || ep.name || 'Episódio'}
                          {watched && (
                            <span className="badge badge-green" style={{ marginLeft: 8 }}>
                              Assistido
                            </span>
                          )}
                        </div>
                        {(ep.overview || ep.description) && (
                          <div className="episode-overview">{ep.overview || ep.description}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Painel direito de Streams */}
        <aside className="streams-panel">
          <h2>
            <span>Streams disponíveis</span>
            <button type="button" className="btn btn-sm" onClick={() => setManualModalOpen(true)}>
              <Link2 size={13} /> Link / Magnet
            </button>
          </h2>

          {activeEpisode && (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              T{activeEpisode.season}:E{activeEpisode.episode ?? activeEpisode.number} • {activeEpisode.title || activeEpisode.name}
            </div>
          )}

          {streamGroups.length > 1 && (
            <div className="chip-group">
              <button
                type="button"
                className={`chip${addonFilter === 'all' ? ' active' : ''}`}
                onClick={() => setAddonFilter('all')}
              >
                Todos
              </button>
              {streamGroups.map((g) => (
                <button
                  key={g.addonId}
                  type="button"
                  className={`chip${addonFilter === g.addonId ? ' active' : ''}`}
                  onClick={() => setAddonFilter(g.addonId)}
                >
                  {g.addonName} ({g.streams.length})
                </button>
              ))}
            </div>
          )}

          {allUnfilteredStreams.length > 0 && (
            <div className="chip-group">
              <button
                type="button"
                className={`chip${qualityFilter === 'smart' ? ' active' : ''}`}
                onClick={() => setQualityFilter('smart')}
              >
                {preferredQuality === '1080p' ? '1080p 1º' : preferredQuality === '720p' ? '720p 1º' : preferredQuality === '4k' ? '4K 1º' : 'Ordenado'}
              </button>
              {qualityCounts['1080p'] > 0 && (
                <button
                  type="button"
                  className={`chip${qualityFilter === '1080p' ? ' active' : ''}`}
                  onClick={() => setQualityFilter('1080p')}
                >
                  1080p ({qualityCounts['1080p']})
                </button>
              )}
              {qualityCounts['720p'] > 0 && (
                <button
                  type="button"
                  className={`chip${qualityFilter === '720p' ? ' active' : ''}`}
                  onClick={() => setQualityFilter('720p')}
                >
                  720p ({qualityCounts['720p']})
                </button>
              )}
              {qualityCounts['4k'] > 0 && (
                <button
                  type="button"
                  className={`chip${qualityFilter === '4k' ? ' active' : ''}`}
                  onClick={() => setQualityFilter('4k')}
                >
                  4K ({qualityCounts['4k']})
                </button>
              )}
              <button
                type="button"
                className={`chip${qualityFilter === 'all' ? ' active' : ''}`}
                onClick={() => setQualityFilter('all')}
              >
                Todos ({allUnfilteredStreams.length})
              </button>
            </div>
          )}

          <div className="streams-list">
            {streamsLoading ? (
              <>
                <div className="skeleton" style={{ height: 74 }} />
                <div className="skeleton" style={{ height: 74 }} />
              </>
            ) : flatStreams.length === 0 ? (
              <div className="empty-state" style={{ padding: '28px 16px' }}>
                <p style={{ margin: '0 0 12px', fontSize: 13 }}>
                  Nenhum stream encontrado nos addons instalados para este filtro.
                </p>
                {qualityFilter !== 'all' ? (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => setQualityFilter('all')}>
                    Mostrar todas as resoluções
                  </button>
                ) : (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => navigate('/addons')}>
                    Gerenciar / Instalar Addons
                  </button>
                )}
              </div>
            ) : (
              flatStreams.map((stream, idx) => {
                const isTorrent = Boolean(stream.infoHash);
                const isHls = Boolean(stream.url && /\.m3u8(\?|$)/i.test(stream.url));
                const isExternal = Boolean(stream.externalUrl && !stream.url && !stream.infoHash);
                const q = detectStreamQuality(stream);
                return (
                  <button
                    key={`${stream.addonId}:${idx}`}
                    type="button"
                    className="stream-card"
                    onClick={() => launchStream(stream)}
                  >
                    <div className="stream-source">{stream.name || stream.addonName || 'Stream'}</div>
                    <div className="stream-info">
                      <div className="stream-title">{stream.title || stream.description || stream.url}</div>
                      <div className="stream-badges">
                        {q === '1080p' && <span className="badge badge-green">1080p</span>}
                        {q === '720p' && <span className="badge badge-purple">720p</span>}
                        {q === '4k' && <span className="badge badge-amber">4K</span>}
                        {q === 'sd' && <span className="badge">SD</span>}
                        {isTorrent && <span className="badge badge-purple">Torrent P2P</span>}
                        {isHls && <span className="badge badge-amber">HLS .m3u8</span>}
                        {!isTorrent && !isHls && !isExternal && <span className="badge badge-green">HTTP Direto</span>}
                        {isExternal && (
                          <span className="badge">
                            <ExternalLink size={10} /> Externo
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* Modal Trailer */}
      {trailerOpen && trailerKey && (
        <div className="modal-backdrop" onClick={() => setTrailerOpen(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Trailer — {meta.name}</h3>
              <button type="button" className="icon-btn" onClick={() => setTrailerOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden' }}>
              <iframe
                src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1`}
                title={`Trailer de ${meta.name}`}
                allow="autoplay; encrypted-media; fullscreen"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Link / Magnet manual */}
      {manualModalOpen && (
        <div className="modal-backdrop" onClick={() => setManualModalOpen(false)}>
          <form className="modal-card" onSubmit={handleManualPlay} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Reproduzir link direto ou Magnet</h3>
              <button type="button" className="icon-btn" onClick={() => setManualModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
              Cole uma URL MP4/HLS (.m3u8) ou um link <code>magnet:?</code> para assistir imediatamente vinculado a este título.
            </p>
            <input
              type="text"
              className="text-field"
              style={{ width: '100%', marginBottom: 16 }}
              placeholder="https://... ou magnet:?xt=urn:btih:..."
              value={manualLink}
              onChange={(e) => setManualLink(e.target.value)}
              autoFocus
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn" onClick={() => setManualModalOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                <Play size={15} fill="currentColor" /> Reproduzir
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
