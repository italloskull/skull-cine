import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Play,
  Star,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchCatalog } from '../services/addonClient';
import { CarouselRow } from '../components/CarouselRow';
import { PosterCard } from '../components/PosterCard';
import { SmartImage } from '../components/SmartImage';
import type {
  AddonDescriptor,
  CatalogDefinition,
  MetaPreview,
  PlayerLaunchState,
} from '../types/stremio';

interface CatalogRowData {
  key: string;
  addon: AddonDescriptor;
  catalog: CatalogDefinition;
  title: string;
  items: MetaPreview[];
  loading: boolean;
  error?: string;
}

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { state, isWatched, removeProgress, toggleLibrary, isInLibrary } = useApp();
  const [rows, setRows] = useState<CatalogRowData[]>([]);
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [failedHeroLogos, setFailedHeroLogos] = useState<Record<string, boolean>>({});

  const catalogTargets = useMemo(() => {
    const targets: Array<{ addon: AddonDescriptor; catalog: CatalogDefinition }> = [];
    for (const addon of state.addons) {
      if (!addon.enabled) continue;
      if (addon.manifest.id === 'org.stremio.opencinema') continue;
      for (const catalog of addon.manifest.catalogs || []) {
        if (catalog.id === 'year') continue;
        targets.push({ addon, catalog });
      }
    }
    return targets.slice(0, 6);
  }, [state.addons]);

  useEffect(() => {
    let active = true;
    const initial: CatalogRowData[] = catalogTargets.map(({ addon, catalog }) => ({
      key: `${addon.manifest.id}:${catalog.type}:${catalog.id}`,
      addon,
      catalog,
      title: catalog.name || `${addon.manifest.name} • ${catalog.type === 'series' ? 'Séries' : 'Filmes'}`,
      items: [],
      loading: true,
    }));
    setRows(initial);

    catalogTargets.forEach(async ({ addon, catalog }) => {
      const key = `${addon.manifest.id}:${catalog.type}:${catalog.id}`;
      try {
        const items = await fetchCatalog(addon, catalog.type, catalog.id);
        if (!active) return;
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, items, loading: false } : r)));
      } catch (err) {
        if (!active) return;
        setRows((prev) =>
          prev.map((r) =>
            r.key === key
              ? { ...r, loading: false, error: err instanceof Error ? err.message : 'Indisponível' }
              : r
          )
        );
      }
    });

    return () => {
      active = false;
    };
  }, [catalogTargets]);

  const heroItems = useMemo(() => {
    const picked: MetaPreview[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      for (const item of row.items) {
        const key = `${item.type}:${item.id}`;
        if (seen.has(key)) continue;
        if (!item.background && !item.poster) continue;
        seen.add(key);
        picked.push(item);
        if (picked.length >= 5) return picked;
      }
    }
    return picked;
  }, [rows]);

  useEffect(() => {
    if (heroItems.length <= 1 || heroPaused) return;
    const timer = window.setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % heroItems.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [heroItems.length, heroPaused]);

  useEffect(() => {
    if (heroItems.length > 0 && heroIdx >= heroItems.length) {
      setHeroIdx(0);
    }
  }, [heroItems.length, heroIdx]);

  const activeHero = heroItems[heroIdx] || null;
  const heroIsLoading = rows.some((r) => r.loading) && heroItems.length === 0;
  const heroMetahubBg =
    activeHero && activeHero.id.startsWith('tt')
      ? `https://images.metahub.space/background/medium/${activeHero.id}/img`
      : undefined;
  const heroLogoUrl = activeHero
    ? activeHero.logo ||
      (activeHero.id.startsWith('tt')
        ? `https://images.metahub.space/logo/medium/${activeHero.id}/img`
        : undefined)
    : undefined;
  const heroInLib = activeHero ? isInLibrary(activeHero.id) : false;

  const continueWatching = useMemo(() => {
    return Object.values(state.progress)
      .filter((p) => p.currentTime > 5 && (!p.duration || p.currentTime / p.duration < 0.96))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [state.progress]);

  const offlineRows = rows.filter((r) => !r.loading && r.error);

  return (
    <div className="page-content home-clean">
      {heroIsLoading ? (
        <div className="home-hero-skeleton skeleton" />
      ) : activeHero ? (
        <section
          className="home-hero"
          aria-label="Destaque"
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
        >
          <div className="home-hero-bg" key={activeHero.id}>
            <SmartImage
              sources={[activeHero.background, heroMetahubBg, activeHero.poster]}
              alt=""
              loading="eager"
            />
          </div>
          <div className="home-hero-scrim" />

          <div className="home-hero-content">
            <div className="home-hero-meta">
              <span className="badge badge-purple">
                {activeHero.type === 'series' ? 'Série em destaque' : 'Filme em destaque'}
              </span>
              {activeHero.imdbRating && (
                <span className="hero-rating">
                  <Star size={13} fill="currentColor" />
                  {activeHero.imdbRating}
                </span>
              )}
              {activeHero.releaseInfo && (
                <span className="home-hero-year">{activeHero.releaseInfo}</span>
              )}
              {(activeHero.genres || []).slice(0, 3).map((g) => (
                <span key={g} className="home-hero-genre">
                  {g}
                </span>
              ))}
            </div>

            {heroLogoUrl && !failedHeroLogos[activeHero.id] ? (
              <div className="home-hero-logo-wrap">
                <img
                  key={heroLogoUrl}
                  src={heroLogoUrl}
                  alt={activeHero.name}
                  className="home-hero-logo"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedHeroLogos((prev) => ({ ...prev, [activeHero.id]: true }))
                  }
                  onLoad={(e) => {
                    if (e.currentTarget.naturalWidth < 10) {
                      setFailedHeroLogos((prev) => ({ ...prev, [activeHero.id]: true }));
                    }
                  }}
                />
              </div>
            ) : (
              <h1 className="home-hero-title">{activeHero.name}</h1>
            )}

            {activeHero.description && (
              <p className="home-hero-desc">{activeHero.description}</p>
            )}

            <div className="home-hero-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  navigate(`/detail/${activeHero.type}/${encodeURIComponent(activeHero.id)}`)
                }
              >
                <Play size={16} fill="currentColor" /> Assistir
              </button>
              <button
                type="button"
                className={`btn${heroInLib ? ' btn-green' : ''}`}
                onClick={() =>
                  toggleLibrary({
                    id: activeHero.id,
                    type: activeHero.type,
                    name: activeHero.name,
                    poster: activeHero.poster,
                    background: activeHero.background,
                    releaseInfo: activeHero.releaseInfo,
                    imdbRating: activeHero.imdbRating,
                  })
                }
              >
                {heroInLib ? <Check size={16} /> : <Bookmark size={16} />}
                {heroInLib ? 'Na Biblioteca' : '+ Biblioteca'}
              </button>
            </div>
          </div>

          {heroItems.length > 1 && (
            <>
              <div className="home-hero-nav">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Destaque anterior"
                  onClick={() =>
                    setHeroIdx((prev) => (prev - 1 + heroItems.length) % heroItems.length)
                  }
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Próximo destaque"
                  onClick={() => setHeroIdx((prev) => (prev + 1) % heroItems.length)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="home-hero-dots" role="tablist" aria-label="Selecionar destaque">
                {heroItems.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={i === heroIdx}
                    aria-label={item.name}
                    className={`home-hero-dot${i === heroIdx ? ' active' : ''}`}
                    onClick={() => setHeroIdx(i)}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      ) : null}

      {continueWatching.length > 0 && (
        <CarouselRow title="Continuar assistindo">
          {continueWatching.map((entry) => {
            const pct = entry.duration > 0 ? (entry.currentTime / entry.duration) * 100 : 16;
            const epBadge =
              entry.season && entry.episode ? `T${entry.season}:E${entry.episode}` : undefined;
            const handleQuickResume = entry.lastStream
              ? () => {
                  const launch: PlayerLaunchState = {
                    metaId: entry.metaId,
                    metaType: entry.type,
                    metaName: entry.name,
                    poster: entry.poster,
                    background: entry.background,
                    videoId: entry.videoId,
                    season: entry.season,
                    episode: entry.episode,
                    episodeTitle: entry.episodeTitle,
                    startTime: entry.currentTime,
                    stream: entry.lastStream!,
                  };
                  navigate('/player', { state: launch });
                }
              : undefined;

            return (
              <PosterCard
                key={entry.metaId}
                id={entry.metaId}
                type={entry.type}
                name={entry.name}
                poster={entry.poster}
                episodeBadge={epBadge}
                progressPercent={pct}
                isContinue
                onQuickPlay={handleQuickResume}
                quickPlayTitle="Retomar de onde parou"
                onClick={() =>
                  navigate(
                    `/detail/${entry.type}/${encodeURIComponent(entry.metaId)}${
                      entry.videoId && entry.videoId !== entry.metaId
                        ? `?video=${encodeURIComponent(entry.videoId)}`
                        : ''
                    }`
                  )
                }
                onRemove={() => removeProgress(entry.metaId)}
              />
            );
          })}
        </CarouselRow>
      )}

      {rows.map((row) => {
        if (!row.loading && row.items.length === 0) return null;
        return (
          <CarouselRow
            key={row.key}
            title={row.title}
            moreLink={`/discover?type=${encodeURIComponent(row.catalog.type)}&catalog=${encodeURIComponent(row.catalog.id)}`}
          >
            {row.loading
              ? Array.from({ length: 9 }).map((_, i) => (
                  <div key={i} className="skeleton" style={{ flex: '0 0 164px', height: 244 }} />
                ))
              : row.items.slice(0, 22).map((item) => (
                  <PosterCard
                    key={`${row.key}:${item.id}`}
                    id={item.id}
                    type={item.type}
                    name={item.name}
                    poster={item.poster}
                    watched={isWatched(item.id)}
                    onClick={() => navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)}
                  />
                ))}
          </CarouselRow>
        );
      })}

      {offlineRows.length > 0 && (
        <div className="notice-banner" style={{ marginTop: 12 }}>
          <AlertCircle size={17} />
          <span>
            Alguns catálogos externos não responderam ({offlineRows.map((r) => r.addon.manifest.name).join(', ')}).
            Verifique sua conexão ou gerencie seus catálogos na aba <strong>Addons</strong>.
          </span>
        </div>
      )}
    </div>
  );
};
