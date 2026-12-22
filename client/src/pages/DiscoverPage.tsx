import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Clapperboard, Compass, Eye, Play, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SmartImage } from '../components/SmartImage';
import { fetchCatalog, fetchMeta, getCatalogGenreOptions } from '../services/addonClient';
import { PosterCard } from '../components/PosterCard';
import type { AddonDescriptor, CatalogDefinition, MetaDetail, MetaPreview } from '../types/stremio';

interface CatalogOption {
  value: string;
  addon: AddonDescriptor;
  catalog: CatalogDefinition;
  label: string;
}

export const DiscoverPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, isInLibrary, toggleLibrary, isWatched, toggleWatched } = useApp();

  const allCatalogs = useMemo<CatalogOption[]>(() => {
    const list: CatalogOption[] = [];
    for (const addon of state.addons) {
      if (!addon.enabled) continue;
      for (const catalog of addon.manifest.catalogs || []) {
        list.push({
          value: `${addon.manifest.id}::${catalog.type}::${catalog.id}`,
          addon,
          catalog,
          label: `${catalog.name || catalog.id}`,
        });
      }
    }
    return list;
  }, [state.addons]);

  const types = useMemo(() => Array.from(new Set(allCatalogs.map((c) => c.catalog.type))), [allCatalogs]);
  const selectedType = searchParams.get('type') || types[0] || 'movie';
  const filteredCatalogs = useMemo(
    () => allCatalogs.filter((c) => c.catalog.type === selectedType),
    [allCatalogs, selectedType]
  );

  const catalogParam = searchParams.get('catalog') || '';
  const activeOption =
    filteredCatalogs.find((c) => c.catalog.id === catalogParam || c.value === catalogParam) ||
    filteredCatalogs[0] ||
    null;

  const genreOptions = activeOption ? getCatalogGenreOptions(activeOption.catalog) : [];
  const selectedGenre = searchParams.get('genre') || '';

  const [items, setItems] = useState<MetaPreview[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);
  const itemsRef = useRef<MetaPreview[]>([]);
  const skipRef = useRef(0);
  const consecutiveEmptyRef = useRef(0);
  const catalogSessionRef = useRef(0);

  const [selectedItem, setSelectedItem] = useState<MetaPreview | null>(null);
  const [previewMeta, setPreviewMeta] = useState<MetaDetail | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [logoIdx, setLogoIdx] = useState(0);

  useEffect(() => {
    setLogoIdx(0);
  }, [selectedItem?.id]);

  useEffect(() => {
    catalogSessionRef.current += 1;
    const session = catalogSessionRef.current;

    skipRef.current = 0;
    itemsRef.current = [];
    consecutiveEmptyRef.current = 0;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoadMoreError(null);

    if (!activeOption) {
      setItems([]);
      setSelectedItem(null);
      setHasMore(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    fetchCatalog(activeOption.addon, activeOption.catalog.type, activeOption.catalog.id, {
      genre: selectedGenre || undefined,
      skip: 0,
    })
      .then((res) => {
        if (!active || session !== catalogSessionRef.current) return;
        const seen = new Set<string>();
        const uniqueInitial = res.filter((item) => {
          const key = `${item.type}:${item.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        itemsRef.current = uniqueInitial;
        skipRef.current = res.length;
        setItems(uniqueInitial);
        setSelectedItem(uniqueInitial[0] || null);
        setHasMore(res.length > 0);
      })
      .catch((err) => {
        if (!active || session !== catalogSessionRef.current) return;
        itemsRef.current = [];
        skipRef.current = 0;
        setItems([]);
        setSelectedItem(null);
        setHasMore(false);
        setError(err instanceof Error ? err.message : 'Catálogo indisponível no momento.');
      })
      .finally(() => {
        if (active && session === catalogSessionRef.current) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeOption, selectedGenre]);

  useEffect(() => {
    if (!selectedItem) {
      setPreviewMeta(null);
      return;
    }
    let active = true;
    setPreviewMeta(null);
    fetchMeta(state.addons, selectedItem.type, selectedItem.id)
      .then((res) => {
        if (active && res.meta) setPreviewMeta(res.meta);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedItem, state.addons]);

  const handleLoadMore = useCallback(async () => {
    if (!activeOption || loadingMoreRef.current || !hasMore) return;
    const session = catalogSessionRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const more = await fetchCatalog(activeOption.addon, activeOption.catalog.type, activeOption.catalog.id, {
        genre: selectedGenre || undefined,
        skip: skipRef.current,
      });
      if (session !== catalogSessionRef.current) return;
      if (more.length === 0) {
        setHasMore(false);
        return;
      }

      skipRef.current += more.length;

      const seen = new Set(itemsRef.current.map((item) => `${item.type}:${item.id}`));
      const uniqueNew = more.filter((item) => {
        const key = `${item.type}:${item.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      if (uniqueNew.length > 0) {
        consecutiveEmptyRef.current = 0;
        const next = [...itemsRef.current, ...uniqueNew];
        itemsRef.current = next;
        setItems(next);
        setHasMore(true);
      } else {
        consecutiveEmptyRef.current += 1;
        if (consecutiveEmptyRef.current >= 2) {
          setHasMore(false);
        }
      }
    } catch {
      if (session !== catalogSessionRef.current) return;
      setLoadMoreError('Não foi possível carregar mais títulos.');
    } finally {
      if (session === catalogSessionRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [activeOption, hasMore, selectedGenre]);

  useEffect(() => {
    if (!hasMore || loading || loadingMore || loadMoreError) return;

    const checkNearBottom = () => {
      const distance =
        document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      if (distance < 900) {
        handleLoadMore();
      }
    };

    const el = sentinelRef.current;
    const observer = el
      ? new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              handleLoadMore();
            }
          },
          { rootMargin: '800px' }
        )
      : null;

    if (el && observer) {
      observer.observe(el);
    }

    window.addEventListener('scroll', checkNearBottom, { passive: true });
    // Se já estiver perto do final após um lote terminar, busca o próximo automaticamente
    checkNearBottom();

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', checkNearBottom);
    };
  }, [handleLoadMore, hasMore, loading, loadingMore, loadMoreError, items.length]);

  const updateParams = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setSearchParams(next);
  };

  const activePreview: MetaDetail | MetaPreview | null = previewMeta || selectedItem;
  const trailerKey = previewMeta?.trailers?.[0]?.source;
  const previewMetahubBg = activePreview?.id?.startsWith('tt')
    ? `https://images.metahub.space/background/medium/${activePreview.id}/img`
    : undefined;
  const previewMetahubPoster = activePreview?.id?.startsWith('tt')
    ? `https://images.metahub.space/poster/medium/${activePreview.id}/img`
    : undefined;
  const previewLogoCandidates: string[] = [];
  if (previewMeta?.logo) previewLogoCandidates.push(previewMeta.logo);
  if (activePreview?.logo && !previewLogoCandidates.includes(activePreview.logo)) {
    previewLogoCandidates.push(activePreview.logo);
  }
  if (activePreview?.id?.startsWith('tt')) {
    const metahubLogo = `https://images.metahub.space/logo/medium/${activePreview.id}/img`;
    if (!previewLogoCandidates.includes(metahubLogo)) {
      previewLogoCandidates.push(metahubLogo);
    }
  }
  const activePreviewLogo = previewLogoCandidates[logoIdx];

  return (
    <div className="discover-split">
      <div className="discover-left">
        <div className="discover-pill-filters">
          <select
            className="pill-select"
            value={selectedType}
            onChange={(e) => updateParams({ type: e.target.value, catalog: '', genre: '' })}
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t === 'movie' ? 'Filmes' : t === 'series' ? 'Séries' : t}
              </option>
            ))}
          </select>

          <select
            className="pill-select"
            value={activeOption?.value || ''}
            onChange={(e) => updateParams({ catalog: e.target.value, genre: '' })}
          >
            {filteredCatalogs.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {genreOptions.length > 0 && (
            <select
              className="pill-select"
              value={selectedGenre}
              onChange={(e) => updateParams({ genre: e.target.value })}
            >
              <option value="">Gênero</option>
              {genreOptions.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
        </div>

        {error && (
          <div className="notice-banner">
            <span>{error} — tente selecionar o catálogo "Cinema Livre HD".</span>
          </div>
        )}

        {loading ? (
          <div className="poster-grid discover-grid">
            {Array.from({ length: 14 }).map((_, i) => (
              <div key={i} className="skeleton" style={{ aspectRatio: '2/3' }} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <Compass size={40} />
            <h3>Nenhum título encontrado</h3>
            <p>Ajuste os filtros ou verifique se os addons externos estão acessíveis.</p>
          </div>
        ) : (
          <>
            <div className="poster-grid discover-grid">
              {items.map((item) => (
                <PosterCard
                  key={`${item.type}:${item.id}`}
                  id={item.id}
                  type={item.type}
                  name={item.name}
                  poster={item.poster}
                  watched={isWatched(item.id)}
                  selected={selectedItem?.id === item.id}
                  onClick={() => setSelectedItem(item)}
                  onDoubleClick={() => navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)}
                />
              ))}
              {loadingMore &&
                Array.from({ length: 6 }).map((_, i) => (
                  <div key={`loading-more-${i}`} className="skeleton" style={{ aspectRatio: '2/3' }} />
                ))}
            </div>

            {loadMoreError && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 22 }}>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{loadMoreError}</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setLoadMoreError(null);
                    handleLoadMore();
                  }}
                >
                  Tentar novamente
                </button>
              </div>
            )}

            {hasMore && !loadMoreError && <div ref={sentinelRef} style={{ height: 4 }} />}
          </>
        )}
      </div>

      {/* Painel direito de Preview estilo Stremio 5 */}
      {activePreview && (
        <aside className="discover-preview-panel">
          <SmartImage
            sources={[
              activePreview?.poster,
              selectedItem?.poster,
              previewMetahubPoster,
              activePreview?.background,
              selectedItem?.background,
              previewMetahubBg,
            ]}
            alt=""
            className="preview-bg-img"
          />
          <div className="preview-scrim" />

          <div className="preview-content">
            {activePreviewLogo ? (
              <div className="preview-logo-wrap">
                <img
                  key={activePreviewLogo}
                  className="preview-logo-img"
                  src={activePreviewLogo}
                  alt={activePreview.name}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoIdx((i) => i + 1)}
                  onLoad={(e) => {
                    if (e.currentTarget.naturalWidth < 10) setLogoIdx((i) => i + 1);
                  }}
                />
              </div>
            ) : (
              <h2 className="preview-title">{activePreview.name}</h2>
            )}

            <div className="preview-meta-row">
              {activePreview.releaseInfo && <span>{activePreview.releaseInfo}</span>}
              {previewMeta?.runtime && <span>{previewMeta.runtime}</span>}
              {activePreview.imdbRating && (
                <span className="preview-imdb">
                  <span>{activePreview.imdbRating}</span>
                  <span className="imdb-tag">IMDb</span>
                </span>
              )}
            </div>

            {activePreview.description && (
              <p className="preview-desc">{activePreview.description}</p>
            )}

            {activePreview.genres && activePreview.genres.length > 0 && (
              <div className="preview-group">
                <div className="preview-label">GÊNEROS</div>
                <div className="preview-chips">
                  {activePreview.genres.map((g) => (
                    <span key={g} className="preview-chip">{g}</span>
                  ))}
                </div>
              </div>
            )}

            {previewMeta?.cast && previewMeta.cast.length > 0 && (
              <div className="preview-group">
                <div className="preview-label">ELENCO</div>
                <div className="preview-chips">
                  {previewMeta.cast.slice(0, 4).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="preview-chip preview-chip--clickable"
                      title={`Ver filmes e séries de ${c}`}
                      onClick={() => navigate(`/person/${encodeURIComponent(c)}?role=cast`)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {previewMeta?.director && previewMeta.director.length > 0 && (
              <div className="preview-group">
                <div className="preview-label">DIREÇÃO</div>
                <div className="preview-chips">
                  {previewMeta.director.slice(0, 3).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className="preview-chip preview-chip--clickable"
                      title={`Ver filmes e séries de ${d}`}
                      onClick={() => navigate(`/person/${encodeURIComponent(d)}?role=director`)}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="preview-actions">
              <button
                type="button"
                className="preview-icon-btn"
                title={trailerKey ? 'Ver trailer' : 'Trailer indisponível'}
                disabled={!trailerKey}
                onClick={() => setTrailerOpen(true)}
              >
                <Clapperboard size={18} />
              </button>
              <button
                type="button"
                className={`preview-icon-btn${isInLibrary(activePreview.id) ? ' active' : ''}`}
                title={isInLibrary(activePreview.id) ? 'Remover da Biblioteca' : 'Adicionar à Biblioteca'}
                onClick={() =>
                  toggleLibrary({
                    id: activePreview.id,
                    type: activePreview.type,
                    name: activePreview.name,
                    poster: activePreview.poster,
                    background: activePreview.background,
                    releaseInfo: activePreview.releaseInfo,
                    imdbRating: activePreview.imdbRating,
                  })
                }
              >
                {isInLibrary(activePreview.id) ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
              </button>
              <button
                type="button"
                className={`preview-icon-btn${isWatched(activePreview.id) ? ' active' : ''}`}
                title="Marcar como assistido"
                onClick={() =>
                  toggleWatched(activePreview.id, {
                    id: activePreview.id,
                    type: activePreview.type,
                    name: activePreview.name,
                    poster: activePreview.poster,
                    background: activePreview.background,
                    releaseInfo: activePreview.releaseInfo,
                    imdbRating: activePreview.imdbRating,
                  })
                }
              >
                <Eye size={18} />
              </button>
              <button
                type="button"
                className="preview-show-btn"
                onClick={() => navigate(`/detail/${activePreview.type}/${encodeURIComponent(activePreview.id)}`)}
              >
                <Play size={15} fill="currentColor" /> Abrir
              </button>
            </div>
          </div>
        </aside>
      )}

      {trailerOpen && trailerKey && activePreview && (
        <div className="modal-backdrop" onClick={() => setTrailerOpen(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Trailer — {activePreview.name}</h3>
              <button type="button" className="icon-btn" onClick={() => setTrailerOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ position: 'relative', paddingTop: '56.25%', borderRadius: 12, overflow: 'hidden' }}>
              <iframe
                src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1`}
                title={`Trailer de ${activePreview.name}`}
                allow="autoplay; encrypted-media; fullscreen"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
