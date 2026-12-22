import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Film, FolderPlus, Play, Subtitles, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { LocalVideoFile, PlayerLaunchState, SubtitleItem } from '../types/stremio';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i >= 2 ? 2 : 0)} ${units[i]}`;
}

export const LocalMediaPage: React.FC = () => {
  const navigate = useNavigate();
  const { state, addLocalFolder, removeLocalFolder, toast } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);

  const [dragging, setDragging] = useState(false);
  const [selectedSubUrl, setSelectedSubUrl] = useState<string | null>(null);
  const [selectedSubName, setSelectedSubName] = useState<string>('');

  const [folderInput, setFolderInput] = useState('');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [videos, setVideos] = useState<LocalVideoFile[]>([]);
  const [scanning, setScanning] = useState(false);

  const openLocalFile = (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    const localSubs: SubtitleItem[] = selectedSubUrl
      ? [{ id: 'local_manual', url: selectedSubUrl, lang: 'por', label: selectedSubName || 'Legenda Local', isLocal: true }]
      : [];
    const launch: PlayerLaunchState = {
      metaName: file.name.replace(/\.[^.]+$/, ''),
      stream: {
        name: 'Arquivo Local',
        title: file.name,
        url: objectUrl,
      },
      localSubtitles: localSubs,
    };
    navigate('/player', { state: launch });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) openLocalFile(file);
  };

  const handleScanFolder = async (folderPath: string) => {
    const clean = folderPath.trim();
    if (!clean) return;
    setScanning(true);
    try {
      const res = await api.scanLocalFolder(clean);
      setActiveFolder(res.folderPath);
      setVideos(res.videos);
      addLocalFolder(res.folderPath);
      setFolderInput('');
      toast(`${res.videos.length} vídeo(s) encontrados na pasta.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao ler pasta.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const isElectron = Boolean(window.electronAPI?.pickFolder);

  const handlePickNativeFolder = async () => {
    if (!window.electronAPI?.pickFolder) return;
    const picked = await window.electronAPI.pickFolder();
    if (picked) {
      await handleScanFolder(picked);
    }
  };

  const handlePlayScannedVideo = (video: LocalVideoFile) => {
    const localSubtitles: SubtitleItem[] = video.subtitles.map((s, idx) => ({
      id: `local_${idx}`,
      url: api.getLocalSubtitleUrl(s.path),
      lang: 'por',
      label: s.name,
      isLocal: true,
    }));

    const launch: PlayerLaunchState = {
      metaName: video.title,
      stream: {
        name: 'Disco Local',
        title: video.path,
        url: api.getLocalStreamUrl(video.path),
      },
      localSubtitles,
    };
    navigate('/player', { state: launch });
  };

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Arquivos Locais</h1>
          <p className="page-subtitle">Reproduza vídeos do seu computador com detecção automática de legendas .srt e .vtt.</p>
        </div>
      </div>

      <div
        className={`dropzone${dragging ? ' dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <Upload size={34} color="#a68dff" />
        <h3 style={{ margin: '12px 0 6px' }}>Arraste um vídeo aqui ou clique para escolher</h3>
        <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)' }}>
          Suporta MP4, WebM, MKV, MOV, AVI e M4V
        </p>

        <div style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => fileInputRef.current?.click()}>
            <Film size={14} /> Selecionar Vídeo
          </button>
          <button type="button" className="btn btn-sm" onClick={() => subInputRef.current?.click()}>
            <Subtitles size={14} /> {selectedSubName ? `Legenda: ${selectedSubName}` : 'Anexar Legenda (.srt/.vtt)'}
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,.mkv,.avi,.mov,.m4v"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) openLocalFile(f);
          }}
        />
        <input
          ref={subInputRef}
          type="file"
          accept=".srt,.vtt"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              setSelectedSubUrl(URL.createObjectURL(f));
              setSelectedSubName(f.name);
              toast(`Legenda "${f.name}" anexada!`, 'success');
            }
          }}
        />
      </div>

      <section className="settings-card">
        <h2>Pastas do computador</h2>
        <form
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
          onSubmit={(e) => {
            e.preventDefault();
            handleScanFolder(folderInput);
          }}
        >
          <input
            type="text"
            className="text-field"
            style={{ flex: 1, minWidth: 260 }}
            placeholder="Ex: C:\Users\seu-usuario\Videos"
            value={folderInput}
            onChange={(e) => setFolderInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={scanning}>
            <FolderPlus size={16} /> {scanning ? 'Escaneando...' : 'Adicionar / Escanear'}
          </button>
          {isElectron && (
            <button type="button" className="btn" onClick={handlePickNativeFolder} disabled={scanning}>
              Escolher pasta (Windows)
            </button>
          )}
        </form>

        {state.localFolders.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {state.localFolders.map((folder) => (
              <div key={folder} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className={`chip${activeFolder === folder ? ' active' : ''}`}
                  onClick={() => handleScanFolder(folder)}
                >
                  {folder}
                </button>
                <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => removeLocalFolder(folder)}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeFolder && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10 }}>
              {videos.length} vídeo(s) em <strong>{activeFolder}</strong>
            </div>
            {videos.length === 0 ? (
              <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>Nenhum arquivo de vídeo encontrado nesta pasta.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {videos.map((v) => (
                  <div key={v.path} className="episode-item" onClick={() => handlePlayScannedVideo(v)}>
                    <Film size={20} color="#b2a0ff" />
                    <div className="episode-body">
                      <div className="episode-title">{v.title}</div>
                      <div className="episode-overview">
                        {formatBytes(v.size)} • {v.ext.toUpperCase()}
                        {v.subtitles.length > 0 ? ` • ${v.subtitles.length} legenda(s) detectada(s)` : ''}
                      </div>
                    </div>
                    <button type="button" className="btn btn-sm btn-primary">
                      <Play size={13} fill="currentColor" /> Assistir
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
