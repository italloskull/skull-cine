import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Info,
  Plus,
  Power,
  Puzzle,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SmartImage } from '../components/SmartImage';
import { fetchManifest } from '../services/addonClient';
import type { AddonDescriptor, AddonManifest } from '../types/stremio';

const SUGGESTED_ADDONS = [
  {
    name: 'Cinemeta',
    url: 'https://v3-cinemeta.strem.io/manifest.json',
    description: 'Catálogo oficial de filmes e séries do Stremio com metadados do IMDb.',
  },
  {
    name: 'OpenSubtitles v3',
    url: 'https://opensubtitles-v3.strem.io/manifest.json',
    description: 'Legendas oficiais do OpenSubtitles em português, inglês e outros idiomas.',
  },
  {
    name: 'WatchHub',
    url: 'https://watchhub.strem.io/manifest.json',
    description: 'Exibe onde assistir filmes e séries em serviços oficiais de streaming.',
  },
  {
    name: 'Open Cinema (Local)',
    url: 'http://localhost:3001/addon/open-cinema/manifest.json',
    description: 'Filmes e séries de licença aberta/domínio público em HD prontos para assistir.',
  },
];

function getResourceNames(manifest: AddonManifest): string[] {
  return (manifest.resources || []).map((r) => (typeof r === 'string' ? r : r.name));
}

export const AddonsPage: React.FC = () => {
  const { state, installAddon, uninstallAddon, toggleAddon, moveAddon, toast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'installed' | 'catalog'>('installed');
  const [installOpen, setInstallOpen] = useState(false);
  const [addonUrl, setAddonUrl] = useState('');
  const [fetching, setFetching] = useState(false);
  const [preview, setPreview] = useState<{ transportUrl: string; manifest: AddonManifest } | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [inspectAddon, setInspectAddon] = useState<AddonDescriptor | null>(null);

  useEffect(() => {
    const installParam = searchParams.get('install');
    if (!installParam) return;
    setInstallOpen(true);
    setAddonUrl(installParam);
    setFetching(true);
    setInstallError(null);
    setPreview(null);
    fetchManifest(installParam)
      .then((result) => setPreview(result))
      .catch((err) => setInstallError(err instanceof Error ? err.message : 'Erro ao buscar manifesto.'))
      .finally(() => setFetching(false));

    const next = new URLSearchParams(searchParams);
    next.delete('install');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleLoadManifest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFetching(true);
    setInstallError(null);
    setPreview(null);
    try {
      const result = await fetchManifest(addonUrl);
      setPreview(result);
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : 'Erro ao buscar manifesto.');
    } finally {
      setFetching(false);
    }
  };

  const handleQuickInstall = async (url: string) => {
    try {
      const result = await fetchManifest(url);
      installAddon(result.transportUrl, result.manifest);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao instalar addon.', 'error');
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Addons</h1>
          <p className="page-subtitle">
            Compatível com o protocolo oficial de Addons do Stremio (<code>manifest.json</code> e links <code>stremio://</code>).
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setInstallOpen(true);
            setAddonUrl('');
            setPreview(null);
            setInstallError(null);
          }}
        >
          <Plus size={16} /> Instalar Addon por URL
        </button>
      </div>

      <div className="chip-group" style={{ marginBottom: 22 }}>
        <button type="button" className={`chip${tab === 'installed' ? ' active' : ''}`} onClick={() => setTab('installed')}>
          Meus Addons ({state.addons.length})
        </button>
        <button type="button" className={`chip${tab === 'catalog' ? ' active' : ''}`} onClick={() => setTab('catalog')}>
          Catálogo Sugerido
        </button>
      </div>

      {tab === 'installed' ? (
        <div className="addon-grid">
          {state.addons.map((addon, idx) => {
            const resources = getResourceNames(addon.manifest);
            return (
              <div
                key={addon.manifest.id + addon.transportUrl}
                className="addon-card"
                style={{ opacity: addon.enabled ? 1 : 0.6 }}
              >
                <div className="addon-card-head">
                  <div className="addon-icon">
                    <SmartImage sources={[addon.manifest.logo]} alt="" fallback={<Puzzle size={24} />} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      {addon.manifest.name}{' '}
                      <span style={{ fontSize: 12, color: 'var(--text-dim)', fontWeight: 500 }}>
                        v{addon.manifest.version}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                      {resources.map((r) => (
                        <span key={r} className="badge badge-purple">
                          {r}
                        </span>
                      ))}
                      {addon.manifest.types?.map((t) => (
                        <span key={t} className="badge">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {addon.manifest.description && <p className="addon-desc">{addon.manifest.description}</p>}

                <div className="addon-actions">
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={idx === 0}
                      onClick={() => moveAddon(addon.manifest.id, 'up')}
                      title="Aumentar prioridade"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={idx === state.addons.length - 1}
                      onClick={() => moveAddon(addon.manifest.id, 'down')}
                      title="Diminuir prioridade"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setInspectAddon(addon)}
                      title="Ver detalhes do manifesto"
                    >
                      <Info size={14} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm${addon.enabled ? ' btn-green' : ''}`}
                      onClick={() => toggleAddon(addon.manifest.id)}
                    >
                      <Power size={14} /> {addon.enabled ? 'Ativo' : 'Desativado'}
                    </button>
                    {!addon.protected && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => uninstallAddon(addon.manifest.id)}
                        title="Desinstalar addon"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className="notice-banner" style={{ borderColor: 'rgba(123,91,245,0.4)', background: 'rgba(123,91,245,0.1)', color: '#ded6ff' }}>
            <Info size={18} />
            <span>
              Você pode instalar qualquer addon oficial ou comunitário do Stremio colando a URL do <code>manifest.json</code> (ou link <code>stremio://</code>) no botão <strong>+ Instalar Addon por URL</strong>.
            </span>
          </div>

          <div className="addon-grid">
            {SUGGESTED_ADDONS.map((sug) => {
              const installed = state.addons.some((a) => a.transportUrl === sug.url);
              return (
                <div key={sug.url} className="addon-card">
                  <div className="addon-card-head">
                    <div className="addon-icon">
                      <Puzzle size={24} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16 }}>{sug.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-dim)', wordBreak: 'break-all' }}>{sug.url}</div>
                    </div>
                  </div>
                  <p className="addon-desc">{sug.description}</p>
                  <div className="addon-actions">
                    <span className="badge">{installed ? 'Instalado' : 'Disponível'}</span>
                    <button
                      type="button"
                      className={`btn btn-sm${installed ? '' : ' btn-primary'}`}
                      onClick={() => handleQuickInstall(sug.url)}
                    >
                      {installed ? 'Reinstalar / Atualizar' : 'Instalar'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal Instalar Addon por URL */}
      {installOpen && (
        <div className="modal-backdrop" onClick={() => setInstallOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Instalar Addon do Stremio</h3>
              <button type="button" className="icon-btn" onClick={() => setInstallOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleLoadManifest} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input
                type="text"
                className="text-field"
                style={{ flex: 1 }}
                placeholder="https://exemplo.com/manifest.json ou stremio://..."
                value={addonUrl}
                onChange={(e) => setAddonUrl(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-primary" disabled={fetching}>
                {fetching ? 'Lendo...' : 'Carregar'}
              </button>
            </form>

            {installError && (
              <div className="notice-banner" style={{ marginBottom: 12 }}>
                <span>{installError}</span>
              </div>
            )}

            {preview && (
              <div className="addon-card" style={{ marginBottom: 16 }}>
                <div className="addon-card-head">
                  <div className="addon-icon">
                    <SmartImage sources={[preview.manifest.logo]} alt="" fallback={<Puzzle size={22} />} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {preview.manifest.name} v{preview.manifest.version}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{preview.manifest.id}</div>
                  </div>
                </div>
                {preview.manifest.description && <p className="addon-desc">{preview.manifest.description}</p>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {getResourceNames(preview.manifest).map((r) => (
                    <span key={r} className="badge badge-purple">{r}</span>
                  ))}
                  {preview.manifest.types.map((t) => (
                    <span key={t} className="badge">{t}</span>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn" onClick={() => setInstallOpen(false)}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      installAddon(preview.transportUrl, preview.manifest);
                      setInstallOpen(false);
                    }}
                  >
                    Instalar Addon
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Detalhes do Manifesto */}
      {inspectAddon && (
        <div className="modal-backdrop" onClick={() => setInspectAddon(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Manifesto — {inspectAddon.manifest.name}</h3>
              <button type="button" className="icon-btn" onClick={() => setInspectAddon(null)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', wordBreak: 'break-all', marginTop: 0 }}>
              URL: {inspectAddon.transportUrl}
            </p>
            <pre
              style={{
                background: '#0d0b18',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 14,
                maxHeight: 380,
                overflow: 'auto',
                fontSize: 12,
                margin: 0,
              }}
            >
              {JSON.stringify(inspectAddon.manifest, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
