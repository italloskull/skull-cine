import type { LocalVideoFile, MediaProbeResult, ServerHealth, TorrentStats, UserState } from '../types/stremio';

export const api = {
  async getHealth(): Promise<ServerHealth> {
    const res = await fetch('/api/health');
    if (!res.ok) throw new Error('Servidor local indisponível');
    return res.json();
  },

  async getState(): Promise<UserState> {
    const res = await fetch('/api/state');
    if (!res.ok) throw new Error('Falha ao carregar estado');
    return res.json();
  },

  async saveState(state: UserState): Promise<void> {
    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
    if (!res.ok) throw new Error('Falha ao salvar estado');
  },

  async proxyJson<T = unknown>(url: string, signal?: AbortSignal): Promise<T> {
    const isLocalAddon = url.startsWith(`http://localhost`) || url.startsWith(`http://127.0.0.1`) || url.startsWith('/addon/');
    const endpoint = isLocalAddon && url.startsWith('/addon/')
      ? url
      : `/api/proxy?url=${encodeURIComponent(url)}`;
    const res = await fetch(endpoint, { signal });
    if (!res.ok) {
      let message = `Erro HTTP ${res.status}`;
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch {
        // keep default message
      }
      throw new Error(message);
    }
    return res.json() as Promise<T>;
  },

  getStreamProxyUrl(url: string, proxyHeaders?: Record<string, string>): string {
    const params = new URLSearchParams({ url });
    if (proxyHeaders && Object.keys(proxyHeaders).length > 0) {
      params.set('headers', JSON.stringify(proxyHeaders));
    }
    return `/api/stream-proxy?${params.toString()}`;
  },

  getSubtitleProxyUrl(url: string): string {
    return `/api/subtitles?url=${encodeURIComponent(url)}`;
  },

  getTorrentStreamUrl(opts: { infoHash?: string; fileIdx?: number; magnet?: string; sources?: string[] }): string {
    const params = new URLSearchParams();
    if (opts.infoHash) params.set('infoHash', opts.infoHash);
    if (opts.fileIdx !== undefined && opts.fileIdx !== null) params.set('fileIdx', String(opts.fileIdx));
    if (opts.magnet) params.set('magnet', opts.magnet);
    if (opts.sources && opts.sources.length > 0) params.set('sources', opts.sources.join(','));
    return `/api/torrent/stream?${params.toString()}`;
  },

  async getTorrentStats(infoHash: string): Promise<TorrentStats & { active: boolean }> {
    const res = await fetch(`/api/torrent/stats/${encodeURIComponent(infoHash)}`);
    if (!res.ok) return { active: false, infoHash };
    return res.json();
  },

  async clearTorrents(): Promise<void> {
    await fetch('/api/torrent/clear', { method: 'POST' });
  },

  releaseTorrent(infoHash: string): void {
    if (!infoHash) return;
    const url = `/api/torrent/release?infoHash=${encodeURIComponent(infoHash)}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        if (navigator.sendBeacon(url)) return;
      }
    } catch {
      // fallback abaixo
    }
    fetch(url, { method: 'POST', keepalive: true }).catch(() => {});
  },

  async clearCache(): Promise<void> {
    await fetch('/api/cache/clear', { method: 'POST' });
  },

  async scanLocalFolder(folderPath: string): Promise<{ folderPath: string; videos: LocalVideoFile[] }> {
    const res = await fetch('/api/local/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderPath }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Falha ao escanear pasta');
    return data;
  },

  getLocalStreamUrl(filePath: string): string {
    return `/api/local/stream?path=${encodeURIComponent(filePath)}`;
  },

  getLocalSubtitleUrl(filePath: string): string {
    return `/api/local/subtitle?path=${encodeURIComponent(filePath)}`;
  },

  async probeMedia(url: string): Promise<MediaProbeResult> {
    const res = await fetch(`/api/probe?url=${encodeURIComponent(url)}`);
    if (!res.ok) {
      return {
        duration: 0,
        videoCodec: null,
        audioCodec: null,
        needsTranscode: false,
        audioTracks: [],
        subtitleTracks: [],
      };
    }
    return res.json();
  },

  getEmbeddedSubtitleUrl(url: string, streamIndex: number): string {
    return `/api/embedded-subtitle?url=${encodeURIComponent(url)}&streamIdx=${encodeURIComponent(String(streamIndex))}`;
  },

  getTranscodeUrl(
    url: string,
    startSec = 0,
    mode: 'remux' | 'transcode' = 'transcode',
    opts?: { audioOrder?: number; audioDelay?: number; forceCpu?: boolean }
  ): string {
    const params = new URLSearchParams({ url, mode });
    if (startSec > 0) params.set('t', String(Math.floor(startSec)));
    if (opts?.audioOrder && opts.audioOrder > 0) params.set('audioOrder', String(opts.audioOrder));
    if (opts?.audioDelay && opts.audioDelay !== 0) params.set('audioDelay', String(opts.audioDelay));
    if (opts?.forceCpu) params.set('forceCpu', '1');
    return `/api/transcode?${params.toString()}`;
  },

  async createAuthSession(): Promise<{ nonce: string; authUrl: string }> {
    const res = await fetch('/api/auth/session', { method: 'POST' });
    if (!res.ok) throw new Error('Falha ao iniciar sessão de login.');
    return res.json();
  },

  async pollAuthSession(nonce: string): Promise<{ ready: boolean; expired?: boolean; googleIdToken?: string }> {
    const res = await fetch(`/api/auth/poll?nonce=${encodeURIComponent(nonce)}`, { cache: 'no-store' });
    if (res.status === 404) return { ready: false, expired: true };
    if (!res.ok) throw new Error('Falha ao verificar login.');
    return res.json();
  },
};
