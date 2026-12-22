import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Play, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  extractInfoHashFromMagnet,
  isDirectVideoUrl,
  isMagnetUrl,
  searchAcrossAddons,
  type SearchGroup,
} from '../services/addonClient';
import { PosterCard } from '../components/PosterCard';
import type { PlayerLaunchState } from '../types/stremio';

export const SearchPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { state } = useApp();
  const query = (searchParams.get('q') || '').trim();

  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(false);

  const isMagnet = isMagnetUrl(query);
  const isUrl = isDirectVideoUrl(query);

  useEffect(() => {
    if (!query || isMagnet || isUrl) {
      setGroups([]);
      return;
    }
    let active = true;
    setLoading(true);
    searchAcrossAddons(state.addons, query)
      .then((res) => {
        if (active) setGroups(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, state.addons, isMagnet, isUrl]);

  const handlePlayDirect = () => {
    const launch: PlayerLaunchState = {
      metaName: isMagnet ? 'Stream Magnet / Torrent' : 'Stream Direto (URL)',
      stream: isMagnet
        ? { name: 'Magnet', title: query, infoHash: extractInfoHashFromMagnet(query) }
        : { name: 'URL Direta', title: query, url: query },
    };
    navigate(isMagnet ? `/player?magnet=${encodeURIComponent(query)}` : `/player?url=${encodeURIComponent(query)}`, {
      state: launch,
    });
  };

  const nonEmpty = groups.filter((g) => g.items.length > 0);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Busca: {query || '—'}</h1>
          <p className="page-subtitle">Resultados em paralelo de todos os catálogos pesquisáveis instalados.</p>
        </div>
      </div>

      {(isMagnet || isUrl) && (
        <div className="addon-card" style={{ marginBottom: 24, borderColor: 'var(--primary)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {isMagnet ? 'Link Magnet / Torrent detectado!' : 'URL de vídeo detectada!'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', wordBreak: 'break-all', marginTop: 4 }}>
                {query}
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={handlePlayDirect}>
              <Play size={16} fill="currentColor" /> Reproduzir agora
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="poster-grid">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ aspectRatio: '2/3' }} />
          ))}
        </div>
      ) : nonEmpty.length === 0 ? (
        <div className="empty-state">
          <Search size={40} />
          <h3>Nenhum resultado para "{query}"</h3>
          <p>Tente outro termo, verifique sua conexão ou instale mais addons de catálogo.</p>
        </div>
      ) : (
        nonEmpty.map((group) => (
          <section key={`${group.addonId}:${group.type}:${group.catalogId}`} style={{ marginBottom: 34 }}>
            <h2 style={{ fontSize: 19, margin: '0 0 14px' }}>
              {group.catalogName}{' '}
              <span style={{ fontSize: 12.5, color: 'var(--text-dim)', fontWeight: 600 }}>
                • {group.addonName} ({group.items.length})
              </span>
            </h2>
            <div className="poster-grid">
              {group.items.map((item) => (
                <PosterCard
                  key={`${group.addonId}:${item.id}`}
                  id={item.id}
                  type={item.type}
                  name={item.name}
                  poster={item.poster}
                  releaseInfo={item.releaseInfo}
                  imdbRating={item.imdbRating}
                  onClick={() => navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`)}
                />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
};
