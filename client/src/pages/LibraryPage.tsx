import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PosterCard } from '../components/PosterCard';

export const LibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const { state, toggleLibrary } = useApp();
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'alpha' | 'progress'>('recent');

  const items = useMemo(() => {
    let list = [...state.library];
    if (typeFilter !== 'all') list = list.filter((i) => i.type === typeFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((i) => i.name.toLowerCase().includes(q));
    }

    if (sort === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    } else if (sort === 'progress') {
      list.sort((a, b) => {
        const pa = state.progress[a.id]?.updatedAt || '';
        const pb = state.progress[b.id]?.updatedAt || '';
        return pb.localeCompare(pa);
      });
    } else {
      list.sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
    }
    return list;
  }, [state.library, state.progress, typeFilter, search, sort]);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Biblioteca</h1>
          <p className="page-subtitle">{state.library.length} título(s) salvos na sua coleção pessoal.</p>
        </div>
      </div>

      <div className="filter-bar">
        <div className="chip-group">
          <button type="button" className={`chip${typeFilter === 'all' ? ' active' : ''}`} onClick={() => setTypeFilter('all')}>
            Todos
          </button>
          <button type="button" className={`chip${typeFilter === 'movie' ? ' active' : ''}`} onClick={() => setTypeFilter('movie')}>
            Filmes
          </button>
          <button type="button" className={`chip${typeFilter === 'series' ? ' active' : ''}`} onClick={() => setTypeFilter('series')}>
            Séries
          </button>
        </div>

        <input
          type="text"
          className="text-field"
          placeholder="Filtrar na biblioteca..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select className="select-field" value={sort} onChange={(e) => setSort(e.target.value as 'recent' | 'alpha' | 'progress')}>
          <option value="recent">Adicionados recentemente</option>
          <option value="alpha">Ordem alfabética (A–Z)</option>
          <option value="progress">Em andamento</option>
        </select>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <Bookmark size={40} />
          <h3>Sua biblioteca está vazia</h3>
          <p>Adicione filmes e séries pelo botão "+ Biblioteca" na página de detalhes.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/discover')}>
            Descobrir títulos
          </button>
        </div>
      ) : (
        <div className="poster-grid">
          {items.map((item) => {
            const prog = state.progress[item.id];
            const pct = prog && prog.duration > 0 ? (prog.currentTime / prog.duration) * 100 : undefined;
            return (
              <PosterCard
                key={item.id}
                id={item.id}
                type={item.type}
                name={item.name}
                poster={item.poster}
                releaseInfo={item.releaseInfo}
                imdbRating={item.imdbRating}
                progressPercent={pct}
                onClick={() => navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)}
                onRemove={() => toggleLibrary(item)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
