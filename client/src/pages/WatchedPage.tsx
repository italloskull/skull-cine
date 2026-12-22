import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchMeta } from '../services/addonClient';
import { PosterCard } from '../components/PosterCard';
import { consolidateWatchedItems } from '../utils/watched';
import type { ContentType, WatchedItem } from '../types/stremio';

export const WatchedPage: React.FC = () => {
  const navigate = useNavigate();
  const { state, removeWatchedItem, toast } = useApp();
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'alpha'>('recent');
  const [resolvedMeta, setResolvedMeta] = useState<Record<string, Partial<WatchedItem>>>({});
  const attemptedRef = useRef<Set<string>>(new Set());

  const allItems = useMemo(
    () => consolidateWatchedItems(state, resolvedMeta),
    [state, resolvedMeta]
  );

  // Busca metadados automaticamente para IDs legados sem poster ou nome real
  useEffect(() => {
    const missing = allItems.filter(
      (item) => (!item.poster || item.name === item.id) && !attemptedRef.current.has(item.id)
    );
    if (missing.length === 0) return;

    let cancelled = false;
    for (const item of missing) {
      attemptedRef.current.add(item.id);
      (async () => {
        let res = await fetchMeta(state.addons, item.type, item.id);
        if (!res.meta && item.inferred) {
          const fallbackType: ContentType = item.type === 'series' ? 'movie' : 'series';
          res = await fetchMeta(state.addons, fallbackType, item.id);
        }
        if (cancelled || !res.meta) return;
        const m = res.meta;
        setResolvedMeta((prev) => ({
          ...prev,
          [item.id]: {
            id: m.id,
            type: m.type,
            name: m.name,
            poster: m.poster,
            background: m.background,
            releaseInfo: m.releaseInfo,
            imdbRating: m.imdbRating,
          },
        }));
      })().catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [allItems, state.addons]);

  const counts = useMemo(() => {
    let movies = 0;
    let series = 0;
    for (const item of allItems) {
      if (item.type === 'series') series += 1;
      else if (item.type === 'movie') movies += 1;
    }
    return { all: allItems.length, movie: movies, series };
  }, [allItems]);

  const filteredItems = useMemo(() => {
    let list = [...allItems];
    if (typeFilter !== 'all') {
      list = list.filter((item) => item.type === typeFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((item) => item.name.toLowerCase().includes(q));
    }

    if (sort === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    } else {
      list.sort((a, b) => {
        const ta = a.watchedAt ? new Date(a.watchedAt).getTime() : 0;
        const tb = b.watchedAt ? new Date(b.watchedAt).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
    }
    return list;
  }, [allItems, typeFilter, search, sort]);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Assistidos</h1>
          <p className="page-subtitle">
            {counts.all} título(s) assistidos ({counts.movie} filme(s) • {counts.series} série(s)).
          </p>
        </div>
      </div>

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
          placeholder="Filtrar nos assistidos..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          className="select-field"
          value={sort}
          onChange={(e) => setSort(e.target.value as 'recent' | 'alpha')}
        >
          <option value="recent">Assistidos recentemente</option>
          <option value="alpha">Ordem alfabética (A–Z)</option>
        </select>
      </div>

      {filteredItems.length === 0 ? (
        <div className="empty-state">
          <CheckCircle2 size={40} />
          <h3>
            {allItems.length === 0
              ? 'Nenhum título assistido ainda'
              : 'Nenhum título encontrado para este filtro'}
          </h3>
          <p>
            {allItems.length === 0
              ? 'Filmes e séries concluídos ou marcados como assistidos aparecerão automaticamente aqui.'
              : 'Tente mudar o filtro de Filme/Série ou limpar o campo de busca.'}
          </p>
          {allItems.length === 0 ? (
            <button type="button" className="btn btn-primary" onClick={() => navigate('/discover')}>
              Descobrir títulos
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setTypeFilter('all');
                setSearch('');
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="poster-grid">
          {filteredItems.map((item) => (
            <div key={`${item.type}:${item.id}`} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <PosterCard
                id={item.id}
                type={item.type}
                name={item.name}
                poster={item.poster}
                releaseInfo={item.releaseInfo}
                imdbRating={item.imdbRating}
                watched={true}
                onClick={() => navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)}
                onRemove={() => {
                  removeWatchedItem(item.id);
                  toast(`"${item.name}" removido dos Assistidos.`, 'info');
                }}
              />
              {item.type === 'series' && item.episodeCount > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', paddingLeft: 2, marginTop: -2 }}>
                  {item.episodeCount} episódio(s) assistido(s)
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
