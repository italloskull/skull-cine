import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CarouselRow } from '../components/CarouselRow';
import { PosterCard } from '../components/PosterCard';
import { consolidateWatchedItems } from '../utils/watched';
import {
  generateRecommendations,
  type RecommendationResult,
} from '../services/recommendations';

export const RecommendedPage: React.FC = () => {
  const navigate = useNavigate();
  const { state } = useApp();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'match' | 'rating' | 'year'>('match');
  const [refreshNonce, setRefreshNonce] = useState(0);

  const lastRefreshRef = useRef(0);

  const watchedList = useMemo(() => consolidateWatchedItems(state), [state]);

  const watchedKey = useMemo(
    () =>
      watchedList
        .slice(0, 15)
        .map((i) => `${i.type}:${i.id}`)
        .sort()
        .join('|'),
    [watchedList]
  );

  const addonsKey = useMemo(
    () =>
      state.addons
        .filter(
          (a) =>
            a.enabled &&
            (a.manifest.catalogs || []).some(
              (c) => c.type === 'movie' || c.type === 'series'
            )
        )
        .map((a) => `${a.manifest.id}:${(a.manifest.catalogs || []).length}`)
        .sort()
        .join(','),
    [state.addons]
  );

  useEffect(() => {
    if (!watchedKey) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }

    const forceRefresh = refreshNonce !== lastRefreshRef.current;
    lastRefreshRef.current = refreshNonce;

    let cancelled = false;
    setLoading(true);
    setError(null);

    generateRecommendations(state, { forceRefresh })
      .then((res) => {
        if (cancelled) return;
        setResult(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar recomendações agora.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // Dependências estáveis evitam recarregar a cada progresso de reprodução
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedKey, addonsKey, refreshNonce]);

  const genreScopedItems = useMemo(() => {
    const base = result?.items || [];
    if (genreFilter === 'all') return base;
    return base.filter((item) => item.canonicalGenres.includes(genreFilter));
  }, [result, genreFilter]);

  const counts = useMemo(() => {
    let movies = 0;
    let series = 0;
    for (const item of genreScopedItems) {
      if (item.type === 'series') series += 1;
      else if (item.type === 'movie') movies += 1;
    }
    return { all: genreScopedItems.length, movie: movies, series };
  }, [genreScopedItems]);

  const filteredItems = useMemo(() => {
    let list = [...genreScopedItems];
    if (typeFilter !== 'all') {
      list = list.filter((item) => item.type === typeFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.reason.toLowerCase().includes(q)
      );
    }

    if (sort === 'rating') {
      list.sort((a, b) => {
        const ra = parseFloat(String(a.imdbRating || 0)) || 0;
        const rb = parseFloat(String(b.imdbRating || 0)) || 0;
        return rb - ra || b.score - a.score;
      });
    } else if (sort === 'year') {
      list.sort((a, b) => (b.yearNum || 0) - (a.yearNum || 0) || b.score - a.score);
    } else {
      list.sort((a, b) => b.score - a.score);
    }

    return list;
  }, [genreScopedItems, typeFilter, search, sort]);

  const visibleSeedRows = useMemo(() => {
    if (!result?.seedRows?.length) return [];
    if (search.trim() || genreFilter !== 'all') return [];
    return result.seedRows
      .map((row) => ({
        ...row,
        items:
          typeFilter === 'all'
            ? row.items
            : row.items.filter((item) => item.type === typeFilter),
      }))
      .filter((row) => row.items.length >= 3);
  }, [result, search, genreFilter, typeFilter]);

  const seedCountLabel = result?.seedCount || watchedList.length;

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Recomendados</h1>
          <p className="page-subtitle">
            {watchedList.length === 0
              ? 'Sugestões personalizadas com base no que você assiste.'
              : `Recomendações geradas com base em ${seedCountLabel} título(s) assistidos.`}
          </p>
        </div>

        {watchedList.length > 0 && (
          <button
            type="button"
            className="btn"
            disabled={loading}
            onClick={() => setRefreshNonce((n) => n + 1)}
          >
            <RefreshCw size={15} className={loading ? 'spin' : undefined} />
            {loading ? 'Atualizando...' : 'Atualizar'}
          </button>
        )}
      </div>

      {watchedList.length === 0 ? (
        <div className="empty-state">
          <Sparkles size={40} />
          <h3>Ainda não temos base para recomendar</h3>
          <p>
            Assista ou marque filmes e séries como assistidos para receber
            recomendações parecidas com o seu gosto.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/discover')}
            >
              Descobrir títulos
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => navigate('/watched')}
            >
              Ver Assistidos
            </button>
          </div>
        </div>
      ) : (
        <>
          {result && result.topGenres.length > 0 && (
            <div className="rec-profile-strip">
              <span className="rec-profile-label">Seu perfil:</span>
              <button
                type="button"
                className={`chip${genreFilter === 'all' ? ' active' : ''}`}
                onClick={() => setGenreFilter('all')}
              >
                Todos os gêneros
              </button>
              {result.topGenres.map((genre) => (
                <button
                  key={genre.key}
                  type="button"
                  className={`chip${genreFilter === genre.key ? ' active' : ''}`}
                  onClick={() =>
                    setGenreFilter((prev) => (prev === genre.key ? 'all' : genre.key))
                  }
                >
                  {genre.label}
                </button>
              ))}
            </div>
          )}

          <div className="filter-bar">
            <div className="chip-group">
              <button
                type="button"
                className={`chip${typeFilter === 'all' ? ' active' : ''}`}
                onClick={() => setTypeFilter('all')}
              >
                Todos ({counts.all})
              </button>
              <button
                type="button"
                className={`chip${typeFilter === 'movie' ? ' active' : ''}`}
                onClick={() => setTypeFilter('movie')}
              >
                Filmes ({counts.movie})
              </button>
              <button
                type="button"
                className={`chip${typeFilter === 'series' ? ' active' : ''}`}
                onClick={() => setTypeFilter('series')}
              >
                Séries ({counts.series})
              </button>
            </div>

            <input
              type="text"
              className="text-field"
              placeholder="Filtrar recomendações..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <select
              className="select-field"
              value={sort}
              onChange={(e) => setSort(e.target.value as 'match' | 'rating' | 'year')}
            >
              <option value="match">Maior afinidade</option>
              <option value="rating">Melhor nota IMDb</option>
              <option value="year">Mais recentes</option>
            </select>
          </div>

          {error && (
            <div className="empty-state" style={{ marginBottom: 24 }}>
              <Sparkles size={36} />
              <h3>Erro ao carregar recomendações</h3>
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setRefreshNonce((n) => n + 1)}
              >
                Tentar novamente
              </button>
            </div>
          )}

          {loading && !result ? (
            <>
              <p style={{ color: 'var(--text-muted)', fontSize: 13.5, margin: '0 0 18px' }}>
                Analisando seus títulos assistidos e buscando obras semelhantes nos addons...
              </p>
              <div className="poster-grid">
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="skeleton"
                    style={{ width: '100%', aspectRatio: '2 / 3', borderRadius: 11 }}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              {visibleSeedRows.map((row) => (
                <CarouselRow
                  key={`${row.seedType}:${row.seedId}`}
                  title={`Porque você assistiu ${row.seedName}`}
                  subtitle={row.seedGenres.slice(0, 3).join(' • ')}
                >
                  {row.items.map((item) => (
                    <PosterCard
                      key={`${row.seedId}:${item.type}:${item.id}`}
                      id={item.id}
                      type={item.type}
                      name={item.name}
                      poster={item.poster}
                      releaseInfo={item.releaseInfo}
                      imdbRating={item.imdbRating}
                      onClick={() =>
                        navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)
                      }
                    />
                  ))}
                </CarouselRow>
              ))}

              <h2 className="rec-section-heading">
                <Sparkles size={18} style={{ color: '#f4d8a1' }} />
                {search.trim() || genreFilter !== 'all'
                  ? 'Resultados filtrados'
                  : 'Mais parecidos com o que você assiste'}
              </h2>

              {filteredItems.length === 0 ? (
                <div className="empty-state">
                  <Sparkles size={36} />
                  <h3>Nenhuma recomendação para este filtro</h3>
                  <p>
                    Tente escolher outro gênero, alternar entre Filmes e Séries ou
                    limpar a busca.
                  </p>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setTypeFilter('all');
                      setGenreFilter('all');
                      setSearch('');
                    }}
                  >
                    Limpar filtros
                  </button>
                </div>
              ) : (
                <div className="poster-grid">
                  {filteredItems.map((item) => (
                    <div key={`${item.type}:${item.id}`} className="rec-card-wrap">
                      <PosterCard
                        id={item.id}
                        type={item.type}
                        name={item.name}
                        poster={item.poster}
                        releaseInfo={item.releaseInfo}
                        imdbRating={item.imdbRating}
                        onClick={() =>
                          navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)
                        }
                      />
                      <div className="rec-card-reason" title={item.reason}>
                        <span className="rec-match-pill">{item.matchPercent}%</span>
                        <span>{item.reason}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
