import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Info,
  Plus,
  Power,
  Puzzle,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SmartImage } from '../components/SmartImage';
import { fetchManifest } from '../services/addonClient';
import {
  buildAddonPackShareText,
  buildSingleAddonShareText,
  encodeAddonPack,
  isShareableAddonUrl,
  parseSharedAddonsInput,
} from '../utils/addonShare';
import type { AddonDescriptor, AddonManifest } from '../types/stremio';

const SUGGESTED_ADDONS = [
  {
    name: 'Cinemeta',
    url: 'https://v3-cinemeta.strem.io/manifest.json',
    description: 'Catálogo de filmes e séries com metadados completos do IMDb.',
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
  const [packPreviews, setPackPreviews] = useState<Array<{ transportUrl: string; manifest: AddonManifest }>>([]);
  const [packErrors, setPackErrors] = useState<Array<{ url: string; error: string }>>([]);
  const [installError, setInstallError] = useState<string | null>(null);
  const [inspectAddon, setInspectAddon] = useState<AddonDescriptor | null>(null);
  const [shareAddon, setShareAddon] = useState<AddonDescriptor | null>(null);
  const [sharePackOpen, setSharePackOpen] = useState(false);
  const [selectedShareUrls, setSelectedShareUrls] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const shareableInstalledAddons = useMemo(
    () => state.addons.filter((a) => isShareableAddonUrl(a.transportUrl)),
    [state.addons]
  );

  const selectedShareAddons = useMemo(
    () => shareableInstalledAddons.filter((a) => selectedShareUrls.includes(a.transportUrl)),
    [shareableInstalledAddons, selectedShareUrls]
  );

  const packCode = useMemo(
    () => encodeAddonPack(selectedShareAddons.map((a) => a.transportUrl)),
    [selectedShareAddons]
  );

  const packShareText = useMemo(
    () =>
      selectedShareAddons.length > 0
        ? buildAddonPackShareText(
            selectedShareAddons.map((a) => ({
              name: a.manifest.name,
              transportUrl: a.transportUrl,
            }))
          )
        : '',
    [selectedShareAddons]
  );

  const copyText = useCallback(
    async (key: string, value: string, successMessage: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        toast(successMessage, 'success');
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 2000);
      } catch {
        toast('Não foi possível copiar para a área de transferência.', 'error');
      }
    },
    [toast]
  );

  const loadAddonInput = useCallback(async (rawInput: string) => {
    const urls = parseSharedAddonsInput(rawInput);
    setFetching(true);
    setInstallError(null);
    setPreview(null);
    setPackPreviews([]);
    setPackErrors([]);

    if (urls.length === 0) {
      setFetching(false);
      setInstallError('Cole uma URL válida de manifest.json, uma lista de URLs ou um código skullcine-pack:...');
      return;
    }

    try {
      if (urls.length === 1) {
        const result = await fetchManifest(urls[0]);
        setPreview(result);
      } else {
        const settled = await Promise.allSettled(urls.map((u) => fetchManifest(u)));
        const ok: Array<{ transportUrl: string; manifest: AddonManifest }> = [];
        const failed: Array<{ url: string; error: string }> = [];
        settled.forEach((res, index) => {
          if (res.status === 'fulfilled') {
            ok.push(res.value);
          } else {
            failed.push({
              url: urls[index],
              error: res.reason instanceof Error ? res.reason.message : 'Erro ao buscar manifesto.',
            });
          }
        });
        setPackPreviews(ok);
        setPackErrors(failed);
        if (ok.length === 0) {
          setInstallError('Nenhum addon pôde ser carregado a partir das URLs informadas.');
        }
      }
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : 'Erro ao buscar manifesto.');
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    const installParam = searchParams.get('install');
    if (!installParam) return;
    setInstallOpen(true);
    setAddonUrl(installParam);
    loadAddonInput(installParam);

    const next = new URLSearchParams(searchParams);
    next.delete('install');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loadAddonInput]);

  const handleLoadManifest = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadAddonInput(addonUrl);
  };

  const handleQuickInstall = async (url: string) => {
    try {
      const result = await fetchManifest(url);
      installAddon(result.transportUrl, result.manifest);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao instalar addon.', 'error');
    }
  };

  const openSharePack = () => {
    setSelectedShareUrls(shareableInstalledAddons.map((a) => a.transportUrl));
    setCopiedKey(null);
    setSharePackOpen(true);
  };

  const toggleShareUrl = (url: string) => {
    setSelectedShareUrls((prev) =>
      prev.includes(url) ? prev.filter((item) => item !== url) : [...prev, url]
    );
  };

  const handleInstallAllPack = () => {
    packPreviews.forEach((item) => {
      installAddon(item.transportUrl, item.manifest);
    });
    toast(
      `${packPreviews.length} addon${packPreviews.length === 1 ? '' : 's'} importado${packPreviews.length === 1 ? '' : 's'}!`,
      'success'
    );
    setInstallOpen(false);
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Addons</h1>
          <p className="page-subtitle">
            Instale extensões compatíveis via <code>manifest.json</code> para catálogos, streams e legendas.
          </p>
        </div>

        <div className="addon-header-actions">
          <button
            type="button"
            className="btn"
            onClick={openSharePack}
            title="Gerar link ou código para compartilhar seus addons"
          >
            <Share2 size={16} /> Compartilhar Addons
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setInstallOpen(true);
              setAddonUrl('');
              setPreview(null);
              setPackPreviews([]);
              setPackErrors([]);
              setInstallError(null);
            }}
          >
            <Plus size={16} /> Instalar Addon por URL
          </button>
        </div>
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
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setCopiedKey(null);
                        setShareAddon(addon);
                      }}
                      title="Compartilhar addon"
                    >
                      <Share2 size={14} />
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
              Você pode instalar qualquer addon compatível colando a URL do <code>manifest.json</code> ou um código <code>skullcine-pack:...</code> no botão <strong>+ Instalar Addon por URL</strong>.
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

      {/* Modal Instalar Addon por URL / Pacote */}
      {installOpen && (
        <div className="modal-backdrop" onClick={() => setInstallOpen(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Instalar Addon</h3>
              <button type="button" className="icon-btn" onClick={() => setInstallOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleLoadManifest} style={{ display: 'flex', gap: 8, marginBottom: 16, alignItems: 'flex-start' }}>
              <textarea
                rows={2}
                className="text-field"
                style={{ flex: 1, resize: 'vertical', minHeight: 54, paddingTop: 10, paddingBottom: 10, fontFamily: 'inherit' }}
                placeholder="Cole uma URL manifest.json, várias URLs ou código skullcine-pack:..."
                value={addonUrl}
                onChange={(e) => setAddonUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    loadAddonInput(addonUrl);
                  }
                }}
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

            {packPreviews.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                  {packPreviews.length} addon{packPreviews.length === 1 ? '' : 's'} encontrado{packPreviews.length === 1 ? '' : 's'}
                </div>
                <div className="share-pack-list">
                  {packPreviews.map((item) => {
                    const alreadyInstalled = state.addons.some(
                      (a) => a.manifest.id === item.manifest.id || a.transportUrl === item.transportUrl
                    );
                    return (
                      <div key={item.transportUrl} className="share-pack-row">
                        <div className="addon-icon" style={{ width: 38, height: 38, borderRadius: 10 }}>
                          <SmartImage sources={[item.manifest.logo]} alt="" fallback={<Puzzle size={18} />} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {item.manifest.name}{' '}
                            <span style={{ fontSize: 11.5, color: 'var(--text-dim)', fontWeight: 500 }}>
                              v{item.manifest.version}
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.transportUrl}
                          </div>
                        </div>
                        <span className={`badge${alreadyInstalled ? ' badge-green' : ' badge-purple'}`}>
                          {alreadyInstalled ? 'Já instalado' : 'Novo'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {packErrors.length > 0 && (
                  <div className="notice-banner" style={{ fontSize: 12 }}>
                    <span>
                      {packErrors.length} URL{packErrors.length === 1 ? '' : 's'} não respondeu:{' '}
                      {packErrors.map((e) => e.url).join(', ')}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn" onClick={() => setInstallOpen(false)}>
                    Cancelar
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleInstallAllPack}>
                    Instalar todos ({packPreviews.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Compartilhar Addon individual */}
      {shareAddon && (
        <div className="modal-backdrop" onClick={() => setShareAddon(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Compartilhar Addon</h3>
              <button type="button" className="icon-btn" onClick={() => setShareAddon(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="addon-card-head" style={{ marginBottom: 14 }}>
              <div className="addon-icon">
                <SmartImage sources={[shareAddon.manifest.logo]} alt="" fallback={<Puzzle size={22} />} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15.5 }}>
                  {shareAddon.manifest.name}{' '}
                  <span style={{ fontSize: 12, color: 'var(--text-dim)', fontWeight: 500 }}>
                    v{shareAddon.manifest.version}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{shareAddon.manifest.id}</div>
              </div>
            </div>

            {!isShareableAddonUrl(shareAddon.transportUrl) && (
              <div className="notice-banner" style={{ marginBottom: 14 }}>
                <Info size={16} />
                <span>
                  Este addon é <strong>local</strong> (funciona apenas neste computador) e não pode ser aberto em outro PC.
                </span>
              </div>
            )}

            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
              URL do manifesto
            </div>
            <div className="share-code-box" style={{ marginBottom: 14 }}>
              <span className="share-code-text">{shareAddon.transportUrl}</span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => copyText('single-url', shareAddon.transportUrl, 'URL do addon copiada!')}
              >
                {copiedKey === 'single-url' ? <Check size={14} /> : <Copy size={14} />}
                {copiedKey === 'single-url' ? 'Copiado' : 'Copiar URL'}
              </button>
            </div>

            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
              Mensagem pronta para enviar
            </div>
            <pre className="share-preview-box">
              {buildSingleAddonShareText({
                name: shareAddon.manifest.name,
                transportUrl: shareAddon.transportUrl,
              })}
            </pre>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    navigator
                      .share({
                        title: `Addon ${shareAddon.manifest.name} — Skull Cine`,
                        text: buildSingleAddonShareText({
                          name: shareAddon.manifest.name,
                          transportUrl: shareAddon.transportUrl,
                        }),
                      })
                      .catch(() => {});
                  }}
                >
                  <Share2 size={14} /> Compartilhar...
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  copyText(
                    'single-msg',
                    buildSingleAddonShareText({
                      name: shareAddon.manifest.name,
                      transportUrl: shareAddon.transportUrl,
                    }),
                    'Mensagem de compartilhamento copiada!'
                  )
                }
              >
                {copiedKey === 'single-msg' ? <Check size={14} /> : <Copy size={14} />}
                {copiedKey === 'single-msg' ? 'Mensagem copiada' : 'Copiar mensagem'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Compartilhar Lista / Pacote de Addons */}
      {sharePackOpen && (
        <div className="modal-backdrop" onClick={() => setSharePackOpen(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Compartilhar Addons</h3>
              <button type="button" className="icon-btn" onClick={() => setSharePackOpen(false)}>
                <X size={16} />
              </button>
            </div>

            {shareableInstalledAddons.length === 0 ? (
              <div className="notice-banner">
                <Info size={16} />
                <span>
                  Você ainda não tem addons externos instalados para compartilhar (addons locais funcionam apenas neste computador).
                </span>
              </div>
            ) : (
              <>
                <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
                  Escolha os addons que deseja enviar. Quem receber pode colar o código <code>skullcine-pack:...</code> ou as URLs em <strong>Addons → Instalar Addon por URL</strong> (ou direto na barra de busca).
                </p>

                <div className="share-pack-list" style={{ marginBottom: 14 }}>
                  {shareableInstalledAddons.map((addon) => {
                    const checked = selectedShareUrls.includes(addon.transportUrl);
                    return (
                      <label key={addon.transportUrl} className="share-pack-row" style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleShareUrl(addon.transportUrl)}
                        />
                        <div className="addon-icon" style={{ width: 34, height: 34, borderRadius: 9 }}>
                          <SmartImage sources={[addon.manifest.logo]} alt="" fallback={<Puzzle size={16} />} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5 }}>{addon.manifest.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {addon.transportUrl}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Código compacto ({selectedShareAddons.length} selecionado{selectedShareAddons.length === 1 ? '' : 's'})
                </div>
                <div className="share-code-box" style={{ marginBottom: 14 }}>
                  <span className="share-code-text">
                    {packCode || 'Selecione ao menos um addon acima.'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={!packCode}
                    onClick={() => copyText('pack-code', packCode, 'Código do pacote copiado!')}
                  >
                    {copiedKey === 'pack-code' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedKey === 'pack-code' ? 'Copiado' : 'Copiar código'}
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={selectedShareAddons.length === 0}
                    onClick={() =>
                      copyText(
                        'pack-urls',
                        selectedShareAddons.map((a) => a.transportUrl).join('\n'),
                        'URLs copiadas!'
                      )
                    }
                  >
                    {copiedKey === 'pack-urls' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedKey === 'pack-urls' ? 'URLs copiadas' : 'Copiar só as URLs'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!packShareText}
                    onClick={() => copyText('pack-msg', packShareText, 'Mensagem completa copiada!')}
                  >
                    {copiedKey === 'pack-msg' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedKey === 'pack-msg' ? 'Mensagem copiada' : 'Copiar mensagem completa'}
                  </button>
                </div>
              </>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const target = inspectAddon;
                    setInspectAddon(null);
                    setCopiedKey(null);
                    setShareAddon(target);
                  }}
                >
                  <Share2 size={14} /> Compartilhar
                </button>
                <button type="button" className="icon-btn" onClick={() => setInspectAddon(null)}>
                  <X size={16} />
                </button>
              </div>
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
