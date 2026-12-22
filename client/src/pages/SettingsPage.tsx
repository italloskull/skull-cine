import React, { useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, Server, Sparkles, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { UpdateStatusPayload } from '../types/electron';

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
    a.download = `stremio-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
              <option value="por">Português (por/pob)</option>
              <option value="eng">Inglês (eng)</option>
              <option value="spa">Espanhol (spa)</option>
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
            <span className={`badge ${serverHealth.ffmpegSupport ? 'badge-green' : ''}`}>
              {serverHealth.ffmpegSupport
                ? serverHealth.gpuEncoder
                  ? `Ativo • GPU (${serverHealth.gpuEncoder})`
                  : 'Ativo • Remux + CPU'
                : 'Indisponível'}
            </span>
          </div>
          <div className="setting-row">
            <span>Torrents ativos</span>
            <span>{serverHealth.activeTorrents?.length || 0}</span>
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
                toast('Torrents ativos encerrados.', 'info');
              }}
            >
              Limpar torrents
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
              v{updateStatus?.currentVersion || serverHealth.version || '1.9.0'}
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
