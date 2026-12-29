import React, { useEffect, useRef, useState } from 'react';
import { Cloud, Download, LogOut, RefreshCw, Server, Sparkles, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { UpdateStatusPayload } from '../types/electron';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2).replace('.', ',')} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`;
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2) || '00', 16);
  const g = Number.parseInt(clean.slice(2, 4) || '00', 16);
  const b = Number.parseInt(clean.slice(4, 6) || '00', 16);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

export const SettingsPage: React.FC = () => {
  const {
    state,
    serverHealth,
    user,
    authBusy,
    syncStatus,
    lastSyncedAt,
    signInWithGoogle,
    cancelSignIn,
    signOutUser,
    syncNow,
    refreshHealth,
    updateSettings,
    exportBackup,
    importBackup,
    resetDefaults,
    toast,
  } = useApp();
  const importRef = useRef<HTMLInputElement>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatusPayload | null>(null);

  useEffect(() => {
    const electron = window.electronAPI;
    if (!electron?.getUpdateStatus) return;
    electron.getUpdateStatus().then(setUpdateStatus).catch(() => {});
    return electron.onUpdateStatus?.(setUpdateStatus);
  }, []);

  useEffect(() => {
    if (serverHealth.ffmpegSupport || serverHealth.ffmpegDownload?.state !== 'downloading') {
      return;
    }
    const timer = window.setInterval(() => {
      refreshHealth().catch(() => {});
    }, 2000);
    return () => window.clearInterval(timer);
  }, [serverHealth.ffmpegSupport, serverHealth.ffmpegDownload?.state, refreshHealth]);

  const handleCheckUpdates = async () => {
    const electron = window.electronAPI;
    if (!electron?.checkForUpdates) {
      toast('Verificação automática disponível no app instalado.', 'info');
      return;
    }
    const next = await electron.checkForUpdates();
    setUpdateStatus(next);
    if (next.status === 'up-to-date') toast('Você já está na versão mais recente.', 'success');
    if (next.status === 'dev-mode') toast('Updates automáticos rodam no aplicativo compilado.', 'info');
  };

  const handleExport = () => {
    const json = exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `skull-cine-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    toast('Backup exportado!', 'success');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importBackup(text);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Backup inválido.', 'error');
    }
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Configurações</h1>
          <p className="page-subtitle">Personalize o player, legendas, servidor local e backups.</p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="settings-card">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cloud size={18} /> Conta Google & Nuvem
          </h2>
          {user ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--border-strong)' }}
                  />
                ) : (
                  <span className="topbar-user-avatar topbar-user-initial" style={{ width: 42, height: 42, fontSize: 16 }}>
                    {(user.displayName || user.email || 'G').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>{user.displayName || 'Conta Google'}</div>
                  {user.email && (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', wordBreak: 'break-all' }}>{user.email}</div>
                  )}
                </div>
              </div>
              <div className="setting-row">
                <span>Sincronização</span>
                <span
                  className={`badge ${
                    syncStatus === 'synced'
                      ? 'badge-green'
                      : syncStatus === 'error'
                      ? 'badge-amber'
                      : 'badge-purple'
                  }`}
                >
                  {syncStatus === 'syncing'
                    ? 'Sincronizando...'
                    : syncStatus === 'synced'
                    ? 'Sincronizado'
                    : syncStatus === 'error'
                    ? 'Erro ao sincronizar'
                    : 'Ativa'}
                </span>
              </div>
              {lastSyncedAt && (
                <div className="setting-row">
                  <span>Última sincronização</span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {new Date(lastSyncedAt).toLocaleString('pt-BR')}
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={syncStatus === 'syncing'}
                  onClick={syncNow}
                >
                  <RefreshCw size={14} /> Sincronizar agora
                </button>
                <button type="button" className="btn btn-sm btn-danger" onClick={signOutUser}>
                  <LogOut size={14} /> Sair
                </button>
              </div>
            </>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55 }}>
                Login <strong>opcional</strong> — entre apenas com sua conta Google se quiser salvar e
                sincronizar sua biblioteca, assistidos, progresso, addons e ajustes na nuvem.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="settings-google-btn"
                  disabled={authBusy}
                  onClick={signInWithGoogle}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"/>
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.1-6.71-4.93H1.28v3.1A12 12 0 0 0 12 24z"/>
                    <path fill="#FBBC05" d="M5.29 14.32a7.2 7.2 0 0 1 0-4.64v-3.1H1.28a12 12 0 0 0 0 10.84l4.01-3.1z"/>
                    <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.58l4.01 3.1c.95-2.83 3.59-4.93 6.71-4.93z"/>
                  </svg>
                  <span>{authBusy ? 'Aguardando login no navegador...' : 'Entrar com Google'}</span>
                </button>
                {authBusy && (
                  <button type="button" className="btn btn-sm" onClick={cancelSignIn}>
                    Cancelar
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        <section className="settings-card">
          <h2>Geral & Player</h2>

          <div className="setting-row">
            <span>Idioma da interface</span>
            <select
              className="select-field"
              value={state.settings.language}
              onChange={(e) => updateSettings({ language: e.target.value })}
            >
              <option value="pt-BR">Português (Brasil)</option>
              <option value="en-US">English (US)</option>
            </select>
          </div>

          <div className="setting-row">
            <span>Reproduzir próximo episódio automaticamente</span>
            <input
              type="checkbox"
              checked={state.settings.autoplayNext}
              onChange={(e) => updateSettings({ autoplayNext: e.target.checked })}
            />
          </div>

          <div className="setting-row">
            <span>Volume padrão ({Math.round(state.settings.defaultVolume * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={state.settings.defaultVolume}
              onChange={(e) => updateSettings({ defaultVolume: Number(e.target.value) })}
            />
          </div>

          <div className="setting-row">
            <span>Qualidade preferida nos streams</span>
            <select
              className="select-field"
              value={state.settings.preferredQuality || '1080p'}
              onChange={(e) =>
                updateSettings({
                  preferredQuality: e.target.value as '1080p' | '720p' | '4k' | 'original',
                })
              }
            >
              <option value="1080p">1080p primeiro (Recomendado)</option>
              <option value="720p">720p primeiro</option>
              <option value="4k">4K primeiro</option>
              <option value="original">Ordem original do addon</option>
            </select>
          </div>

          <div className="setting-row">
            <span>Idioma de áudio preferencial</span>
            <select
              className="select-field"
              value={state.settings.audioLang || 'original'}
              onChange={(e) => updateSettings({ audioLang: e.target.value })}
            >
              <option value="original">Original da fonte</option>
              <option value="por">Português (Brasil)</option>
              <option value="eng">Inglês</option>
              <option value="spa">Espanhol</option>
              <option value="jpn">Japonês</option>
              <option value="fre">Francês</option>
            </select>
          </div>

          <div className="setting-row">
            <span>Velocidade padrão</span>
            <select
              className="select-field"
              value={state.settings.playbackRate}
              onChange={(e) => updateSettings({ playbackRate: Number(e.target.value) })}
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                <option key={r} value={r}>{r}x</option>
              ))}
            </select>
          </div>
        </section>

        <section className="settings-card">
          <h2>Legendas</h2>

          <div className="subtitle-preview-box">
            <span
              className="player-subtitle-text"
              style={{
                fontSize: `${(state.settings.subtitleSize / 100) * 20}px`,
                color: state.settings.subtitleColor,
                backgroundColor: hexToRgba('#000000', state.settings.subtitleBgOpacity),
              }}
            >
              Exemplo de legenda em Português!
            </span>
          </div>

          <div className="setting-row">
            <span>Idioma preferido</span>
            <select
              className="select-field"
              value={state.settings.subtitleLang}
              onChange={(e) => updateSettings({ subtitleLang: e.target.value })}
            >
              <option value="off">Desligada por padrão</option>
              <option value="por">Português (por/pob)</option>
              <option value="eng">Inglês (eng)</option>
              <option value="spa">Espanhol (spa)</option>
              <option value="jpn">Japonês (jpn)</option>
              <option value="fre">Francês (fre)</option>
            </select>
          </div>

          <div className="setting-row">
            <span>Tamanho ({state.settings.subtitleSize}%)</span>
            <input
              type="range"
              min={70}
              max={170}
              step={5}
              value={state.settings.subtitleSize}
              onChange={(e) => updateSettings({ subtitleSize: Number(e.target.value) })}
            />
          </div>

          <div className="setting-row">
            <span>Cor do texto</span>
            <input
              type="color"
              value={state.settings.subtitleColor}
              onChange={(e) => updateSettings({ subtitleColor: e.target.value })}
              style={{ width: 44, height: 32, border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </div>

          <div className="setting-row">
            <span>Opacidade do fundo ({Math.round(state.settings.subtitleBgOpacity * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={state.settings.subtitleBgOpacity}
              onChange={(e) => updateSettings({ subtitleBgOpacity: Number(e.target.value) })}
            />
          </div>
        </section>

        <section className="settings-card">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Server size={18} /> Servidor Local & Torrents
          </h2>
          <div className="setting-row">
            <span>Status</span>
            <span className={`badge ${serverHealth.ok ? 'badge-green' : 'badge-amber'}`}>
              {serverHealth.ok ? 'Online' : 'Offline'}
            </span>
          </div>
          <div className="setting-row">
            <span>Suporte a Torrent / Magnet</span>
            <span className={`badge ${serverHealth.torrentSupport ? 'badge-purple' : ''}`}>
              {serverHealth.torrentSupport ? 'Ativo (torrent-stream)' : 'Indisponível'}
            </span>
          </div>
          <div className="setting-row">
            <span>Decodificador Interno (FFmpeg)</span>
            <span
              className={`badge ${
                serverHealth.ffmpegSupport
                  ? 'badge-green'
                  : serverHealth.ffmpegDownload?.state === 'downloading'
                  ? 'badge-purple'
                  : serverHealth.ffmpegDownload?.state === 'error'
                  ? 'badge-amber'
                  : ''
              }`}
            >
              {serverHealth.ffmpegSupport
                ? serverHealth.gpuEncoder
                  ? `Ativo • GPU (${serverHealth.gpuEncoder})`
                  : 'Ativo • Remux + CPU'
                : serverHealth.ffmpegDownload?.state === 'downloading'
                ? `Baixando motor interno (${serverHealth.ffmpegDownload.percent ?? 0}%)`
                : serverHealth.ffmpegDownload?.state === 'error'
                ? 'Erro ao baixar (tentará ao reproduzir)'
                : 'Preparando...'}
            </span>
          </div>
          <div className="setting-row">
            <span>Torrents ativos</span>
            <span>{serverHealth.activeTorrents?.length || 0}</span>
          </div>
          <div className="setting-row">
            <span>Cache de torrents em disco</span>
            <span
              className={`badge ${
                serverHealth.torrentCache &&
                serverHealth.torrentCache.maxBytes > 0 &&
                serverHealth.torrentCache.usedBytes >= serverHealth.torrentCache.maxBytes * 0.85
                  ? 'badge-amber'
                  : 'badge-green'
              }`}
            >
              {serverHealth.torrentCache
                ? `${formatBytes(serverHealth.torrentCache.usedBytes)} / ${
                    serverHealth.torrentCache.maxSizeGB === 0
                      ? 'Sem cache'
                      : `${serverHealth.torrentCache.maxSizeGB} GB`
                  }`
                : '0 MB'}
            </span>
          </div>
          <div className="setting-row">
            <span>Limite máximo de cache</span>
            <select
              className="select-field"
              value={state.settings.cacheMaxSizeGB ?? 2}
              onChange={(e) => {
                updateSettings({ cacheMaxSizeGB: Number(e.target.value) });
                window.setTimeout(() => {
                  refreshHealth().catch(() => {});
                }, 800);
              }}
            >
              <option value={0}>Sem cache (apagar ao sair do filme)</option>
              <option value={2}>2 GB (Recomendado)</option>
              <option value={5}>5 GB</option>
              <option value={10}>10 GB</option>
            </select>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={refreshHealth}>
              <RefreshCw size={14} /> Atualizar status
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await api.clearCache();
                toast('Cache do proxy limpo.', 'success');
              }}
            >
              Limpar cache
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={async () => {
                await api.clearTorrents();
                await refreshHealth();
                toast('Cache de torrents em disco limpo.', 'info');
              }}
            >
              Limpar cache de torrents
            </button>
          </div>
        </section>

        <section className="settings-card">
          <h2>Dados & Backup</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Exporte ou importe seus addons instalados, biblioteca, histórico e ajustes em formato JSON.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleExport}>
              <Download size={14} /> Exportar Backup JSON
            </button>
            <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
              <Upload size={14} /> Importar Backup
            </button>
            <input ref={importRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleImport} />
            <button type="button" className="btn btn-sm btn-danger" onClick={resetDefaults}>
              <Trash2 size={14} /> Restaurar padrões
            </button>
          </div>
        </section>

        <section className="settings-card">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} /> Atualizações Automáticas
          </h2>
          <div className="setting-row">
            <span>Versão instalada</span>
            <span className="badge badge-purple">
              v{updateStatus?.currentVersion || serverHealth.version || '2.1.0'}
            </span>
          </div>
          <div className="setting-row">
            <span>Canal de atualização</span>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>GitHub Releases</span>
          </div>
          <div className="setting-row">
            <span>Status</span>
            <span
              className={`badge ${
                updateStatus?.status === 'downloaded'
                  ? 'badge-green'
                  : updateStatus?.status === 'error'
                  ? 'badge-amber'
                  : ''
              }`}
            >
              {updateStatus?.status === 'checking' && 'Verificando...'}
              {updateStatus?.status === 'downloading' && `Baixando v${updateStatus.version || ''} (${updateStatus.percent || 0}%)`}
              {updateStatus?.status === 'downloaded' && `Pronto: v${updateStatus.version || ''}`}
              {updateStatus?.status === 'up-to-date' && 'Atualizado'}
              {updateStatus?.status === 'dev-mode' && 'Modo desenvolvimento'}
              {updateStatus?.status === 'error' && 'Falha ao verificar'}
              {(!updateStatus || updateStatus.status === 'idle') && 'Automático ao abrir'}
            </span>
          </div>
          {updateStatus?.status === 'error' && updateStatus.error && (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-word' }}>
              {updateStatus.error}
            </p>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {updateStatus?.status === 'downloaded' ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => window.electronAPI?.installUpdate?.()}
              >
                <Download size={14} /> Reiniciar e atualizar
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                disabled={updateStatus?.status === 'checking' || updateStatus?.status === 'downloading'}
                onClick={handleCheckUpdates}
              >
                <RefreshCw size={14} /> Verificar atualizações
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const url = 'https://skull-cine-app.web.app';
                if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url);
                else window.open(url, '_blank', 'noopener,noreferrer');
              }}
            >
              Página de download
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
