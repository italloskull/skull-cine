import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchCatalog } from '../services/addonClient';
import { CarouselRow } from '../components/CarouselRow';
import { PosterCard } from '../components/PosterCard';
import type { AddonDescriptor, CatalogDefinition, MetaPreview } from '../types/stremio';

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
  const { state, isWatched, removeProgress } = useApp();
  const [rows, setRows] = useState<CatalogRowData[]>([]);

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

  const continueWatching = useMemo(() => {
    return Object.values(state.progress)
      .filter((p) => p.currentTime > 5 && (!p.duration || p.currentTime / p.duration < 0.96))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [state.progress]);

  const offlineRows = rows.filter((r) => !r.loading && r.error);

  return (
    <div className="page-content home-clean">
      {continueWatching.length > 0 && (
        <CarouselRow title="Continuar assistindo">
          {continueWatching.map((entry) => {
            const pct = entry.duration > 0 ? (entry.currentTime / entry.duration) * 100 : 16;
            return (
              <PosterCard
                key={entry.metaId}
                id={entry.metaId}
                type={entry.type}
                name={entry.name}
                poster={entry.poster}
                progressPercent={pct}
                isContinue
                onClick={() =>
                  navigate(
                    `/detail/${entry.type}/${encodeURIComponent(entry.metaId)}${
                      entry.videoId && entry.videoId !== entry.metaId ? `?video=${encodeURIComponent(entry.videoId)}` : ''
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
