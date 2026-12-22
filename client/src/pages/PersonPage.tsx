import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Film, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { searchAcrossAddons } from '../services/addonClient';
import { getWatchedMetaIdSet } from '../utils/watched';
import { PosterCard } from '../components/PosterCard';
import type { MetaPreview } from '../types/stremio';

type CreditRole = 'Direção' | 'Elenco' | 'Roteiro';

interface FilmographyItem extends MetaPreview {
  matchedRole?: CreditRole;
  orderIndex: number;
  yearNum: number;
  ratingNum: number;
}

function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseYear(raw?: string | number): number {
  if (raw === undefined || raw === null) return 0;
  const m = String(raw).match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : 0;
}

function parseRating(raw?: string | number): number {
  if (raw === undefined || raw === null) return 0;
  const parsed = parseFloat(String(raw).replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function detectMatchedRole(item: MetaPreview, normalizedPerson: string): CreditRole | undefined {
  if (!normalizedPerson) return undefined;
  const matches = (names?: string[]) =>
    (names || []).some((n) => {
      const clean = normalizeName(n);
      return clean === normalizedPerson || clean.includes(normalizedPerson) || normalizedPerson.includes(clean);
    });

  if (matches(item.director)) return 'Direção';
  if (matches(item.cast)) return 'Elenco';
  if (matches(item.writer)) return 'Roteiro';
  return undefined;
}

function getRoleLabel(roleParam: string | null): string {
  if (roleParam === 'director') return 'Direção';
  if (roleParam === 'cast') return 'Elenco';
  if (roleParam === 'writer') return 'Roteiro';
  return 'Filmografia';
}

export const PersonPage: React.FC = () => {
  const { name = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useApp();

  const personName = useMemo(() => {
    try {
      return decodeURIComponent(name).trim();
    } catch {
      return name.trim();
    }
  }, [name]);

  const roleLabel = getRoleLabel(searchParams.get('role'));
  const normalizedPerson = useMemo(() => normalizeName(personName), [personName]);
  const watchedIdSet = useMemo(() => getWatchedMetaIdSet(state), [state]);

  const [items, setItems] = useState<FilmographyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'relevance' | 'year' | 'rating' | 'alpha'>('relevance');

  useEffect(() => {
    if (!personName) {
      setItems([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setTypeFilter('all');
    setSearch('');

    searchAcrossAddons(state.addons, personName)
      .then((groups) => {
        if (cancelled) return;
        const map = new Map<string, MetaPreview & { orderIndex: number }>();
        let orderCounter = 0;

        for (const group of groups) {
          for (const rawItem of group.items) {
            if (!rawItem || !rawItem.id || !rawItem.name) continue;
            const key = `${rawItem.type}:${rawItem.id}`;
            const existing = map.get(key);
            if (!existing) {
              map.set(key, { ...rawItem, orderIndex: orderCounter++ });
            } else {
              map.set(key, {
                ...existing,
                poster: existing.poster || rawItem.poster,
                background: existing.background || rawItem.background,
                releaseInfo: existing.releaseInfo || rawItem.releaseInfo,
                imdbRating: existing.imdbRating ?? rawItem.imdbRating,
                director: existing.director?.length ? existing.director : rawItem.director,
                cast: existing.cast?.length ? existing.cast : rawItem.cast,
                writer: existing.writer?.length ? existing.writer : rawItem.writer,
              });
            }
          }
        }

        const merged: FilmographyItem[] = Array.from(map.values()).map((entry) => ({
          ...entry,
          matchedRole: detectMatchedRole(entry, normalizedPerson),
          yearNum: parseYear(entry.releaseInfo || entry.year),
          ratingNum: parseRating(entry.imdbRating),
        }));

        setItems(merged);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [personName, normalizedPerson, state.addons]);

  const counts = useMemo(() => {
    let movies = 0;
    let series = 0;
    for (const item of items) {
      if (item.type === 'series') series += 1;
      else if (item.type === 'movie') movies += 1;
    }
    return { all: items.length, movie: movies, series };
  }, [items]);

  const filteredItems = useMemo(() => {
    let list = [...items];
    if (typeFilter !== 'all') {
      list = list.filter((item) => item.type === typeFilter);
    }
    if (search.trim()) {
      const q = normalizeName(search);
      list = list.filter((item) => normalizeName(item.name).includes(q));
    }

    if (sort === 'year') {
      list.sort((a, b) => b.yearNum - a.yearNum || a.orderIndex - b.orderIndex);
    } else if (sort === 'rating') {
      list.sort((a, b) => b.ratingNum - a.ratingNum || a.orderIndex - b.orderIndex);
    } else if (sort === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    } else {
      list.sort((a, b) => {
        const aConfirmed = a.matchedRole ? 1 : 0;
        const bConfirmed = b.matchedRole ? 1 : 0;
        if (bConfirmed !== aConfirmed) return bConfirmed - aConfirmed;
        return a.orderIndex - b.orderIndex;
      });
    }

    return list;
  }, [items, typeFilter, search, sort]);

  return (
    <div className="page-content">
      <button type="button" className="person-back-btn" onClick={() => navigate(-1)}>
        <ArrowLeft size={16} />
        Voltar
      </button>

      <div className="page-header">
        <div className="person-header-row">
          <div className="person-avatar" aria-hidden="true">
            <User size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="page-title">{personName || 'Pessoa'}</h1>
              <span className="badge badge-purple">{roleLabel}</span>
            </div>
            <p className="page-subtitle">
              {loading
                ? 'Buscando filmes e séries nos catálogos instalados...'
                : `${counts.all} título(s) encontrados (${counts.movie} filme(s) • ${counts.series} série(s)).`}
            </p>
          </div>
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
          placeholder="Filtrar filmografia..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          className="select-field"
          value={sort}
          onChange={(e) =>
            setSort(e.target.value as 'relevance' | 'year' | 'rating' | 'alpha')
          }
        >
          <option value="relevance">Mais relevantes</option>
          <option value="year">Mais recentes</option>
          <option value="rating">Melhor nota IMDb</option>
          <option value="alpha">Ordem alfabética (A–Z)</option>
        </select>
      </div>

      {loading ? (
        <div className="poster-grid">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="skeleton"
              style={{ width: '100%', aspectRatio: '2 / 3', borderRadius: 11 }}
            />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="empty-state">
          <Film size={40} />
          <h3>
            {items.length === 0
              ? `Nenhum título encontrado para "${personName}"`
              : 'Nenhum título encontrado para este filtro'}
          </h3>
          <p>
            {items.length === 0
              ? 'Verifique sua conexão ou instale mais addons de catálogo para ampliar a busca.'
              : 'Tente alternar entre Filmes e Séries ou limpar o campo de busca.'}
          </p>
          {items.length === 0 ? (
            <button type="button" className="btn btn-primary" onClick={() => navigate(-1)}>
              Voltar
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
          {filteredItems.map((item) => {
            const subParts: string[] = [];
            if (item.matchedRole) subParts.push(item.matchedRole);
            if (item.releaseInfo) subParts.push(String(item.releaseInfo));
            const metaLine = subParts.join(' • ');

            return (
              <div key={`${item.type}:${item.id}`} className="rec-card-wrap">
                <PosterCard
                  id={item.id}
                  type={item.type}
                  name={item.name}
                  poster={item.poster}
                  releaseInfo={item.releaseInfo}
                  imdbRating={item.imdbRating}
                  watched={watchedIdSet.has(item.id)}
                  onClick={() =>
                    navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)
                  }
                />
                {metaLine && (
                  <div className="rec-card-reason" title={metaLine}>
                    <span>{metaLine}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
