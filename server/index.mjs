import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { loadState, saveState } from './stateStore.mjs';
import { convertSubtitleToVtt } from './subtitleUtils.mjs';
import { createOpenCinemaRouter } from './openCinemaAddon.mjs';
import {
  isTorrentSupported,
  handleTorrentStreamRequest,
  getEngineStats,
  listActiveTorrents,
  destroyAllTorrents,
  initTorrentCacheCleanup,
  setTorrentCacheLimitGB,
  releaseTorrent,
  getTorrentCacheStats,
  clearAllTorrentCache,
} from './torrentEngine.mjs';
import {
  isFfmpegSupported,
  detectGpuH264Encoder,
  resetFfmpegCache,
  probeMedia,
  handleEmbeddedSubtitleRequest,
  handleTranscodeRequest,
  killAllTranscodes,
} from './transcoder.mjs';
import { ensureFfmpeg, getManagedFfmpegPath } from './ffmpegManager.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let appVersion = '2.0.0';
try {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  if (pkgJson && typeof pkgJson.version === 'string' && pkgJson.version.trim()) {
    appVersion = pkgJson.version.trim();
  }
} catch {
  // mantém fallback
}

const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.ts']);
const SUB_EXTS = new Set(['.srt', '.vtt']);
const MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.ts': 'video/mp2t',
};

function getCacheTtl(urlStr) {
  if (urlStr.includes('/stream/')) return 30 * 1000;
  return 3 * 60 * 1000;
}

function isAllowedHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function startServer({
  port = Number.parseInt(process.env.PORT || '3001', 10),
  dataDir,
  clientDistDir = path.join(__dirname, '..', 'client', 'dist'),
  onAuthComplete,
} = {}) {
  if (dataDir) {
    process.env.STREMIO_DATA_DIR = dataDir;
  }

  let boundPort = port;
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: false }));

  const proxyCache = new Map();
  const pendingAuthSessions = new Map();
  const AUTH_SESSION_TTL_MS = 5 * 60 * 1000;
  const ALLOWED_AUTH_ORIGINS = new Set([
    'https://skull-cine-app.web.app',
    'https://skull-cine-app.firebaseapp.com',
  ]);

  function pruneAuthSessions() {
    const now = Date.now();
    for (const [k, v] of pendingAuthSessions.entries()) {
      if (now - v.createdAt > AUTH_SESSION_TTL_MS) pendingAuthSessions.delete(k);
    }
  }

  function applyAuthCors(req, res) {
    const origin = req.headers.origin;
    if (origin && ALLOWED_AUTH_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }

  app.post('/api/auth/session', (_req, res) => {
    pruneAuthSessions();
    const nonce = crypto.randomBytes(32).toString('hex');
    pendingAuthSessions.set(nonce, { createdAt: Date.now(), googleIdToken: null });
    const authUrl = `https://skull-cine-app.web.app/auth.html?port=${encodeURIComponent(String(boundPort))}&nonce=${encodeURIComponent(nonce)}`;
    res.json({ nonce, authUrl });
  });

  app.options('/api/auth/callback', (req, res) => {
    applyAuthCors(req, res);
    res.sendStatus(204);
  });

  app.post('/api/auth/callback', (req, res) => {
    applyAuthCors(req, res);
    pruneAuthSessions();
    const nonce = String(req.body?.nonce || '').trim();
    const googleIdToken = String(req.body?.googleIdToken || '').trim();
    const session = pendingAuthSessions.get(nonce);
    if (!session || !googleIdToken) {
      return res.status(400).json({ ok: false, error: 'Sessão de login inválida ou expirada.' });
    }
    session.googleIdToken = googleIdToken;
    try {
      onAuthComplete?.();
    } catch {
      // ignora erro ao focar janela
    }
    return res.json({ ok: true });
  });

  app.post('/api/auth/complete', (req, res) => {
    pruneAuthSessions();
    const nonce = String(req.body?.nonce || '').trim();
    const googleIdToken = String(req.body?.googleIdToken || '').trim();
    const session = pendingAuthSessions.get(nonce);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!session || !googleIdToken) {
      return res.status(400).send(
        '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Skull Cine</title></head><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0c0b16;color:#f4f4fa;font-family:system-ui,sans-serif"><div style="text-align:center;padding:32px"><h2 style="color:#ff8e8b">Sessão expirada</h2><p style="color:#9e9bb8">Feche esta aba e tente entrar novamente pelo Skull Cine.</p></div></body></html>'
      );
    }
    session.googleIdToken = googleIdToken;
    try {
      onAuthComplete?.();
    } catch {
      // ignora erro ao focar janela
    }
    return res.send(
      '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Skull Cine</title></head><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0c0b16;color:#f4f4fa;font-family:system-ui,sans-serif"><div style="text-align:center;padding:32px;border:1px solid rgba(255,255,255,0.1);border-radius:18px;background:#151326"><h2 style="color:#6ee7a8;margin-top:0">Login concluído!</h2><p style="color:#dcd9ee;margin-bottom:0">Você já pode fechar esta aba e voltar para o Skull Cine.</p></div></body></html>'
    );
  });

  app.get('/api/auth/poll', (req, res) => {
    pruneAuthSessions();
    const nonce = String(req.query.nonce || '').trim();
    const session = pendingAuthSessions.get(nonce);
    if (!session) {
      return res.status(404).json({ ready: false, expired: true });
    }
    if (session.googleIdToken) {
      const token = session.googleIdToken;
      pendingAuthSessions.delete(nonce);
      return res.json({ ready: true, googleIdToken: token });
    }
    return res.json({ ready: false });
  });

  // Addon oficial embutido (Open Cinema Local)
  app.use('/addon/open-cinema', createOpenCinemaRouter());

  // Status de saúde do servidor local
  app.get('/api/health', async (_req, res) => {
    const [torrent, ffmpeg, torrentCache] = await Promise.all([
      isTorrentSupported(),
      isFfmpegSupported(),
      getTorrentCacheStats(),
    ]);
    res.json({
      ok: true,
      name: 'Skull Cine — Local Streaming Service',
      version: appVersion,
      port: boundPort,
      torrentSupport: torrent.available,
      torrentError: torrent.error || null,
      torrentCache,
      ffmpegSupport: ffmpeg.available,
      ffmpegDownload: ffmpeg.download,
      gpuEncoder: ffmpeg.gpuEncoder || null,
      activeTorrents: listActiveTorrents(),
      cacheEntries: proxyCache.size,
    });
  });

  // Análise de codec/duração/faixas e transcodificação 100% interna
  app.get('/api/probe', async (req, res) => {
    try {
      const info = await probeMedia(req.query.url, boundPort);
      res.json(info);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Falha ao analisar mídia.' });
    }
  });

  app.get('/api/embedded-subtitle', (req, res) => {
    handleEmbeddedSubtitleRequest(req, res, boundPort);
  });

  app.get('/api/transcode', (req, res) => {
    handleTranscodeRequest(req, res, boundPort);
  });

  // Persistência de estado do usuário
  app.get('/api/state', async (_req, res) => {
    try {
      const state = await loadState(boundPort, dataDir);
      res.json(state);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao carregar estado.' });
    }
  });

  app.put('/api/state', async (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object') {
        return res.status(400).json({ error: 'Payload de estado inválido.' });
      }
      const saved = await saveState(req.body, dataDir);
      if (typeof req.body?.settings?.cacheMaxSizeGB === 'number') {
        setTorrentCacheLimitGB(req.body.settings.cacheMaxSizeGB);
      }
      return res.json({ ok: true, updatedAt: new Date().toISOString(), state: saved });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao salvar estado.' });
    }
  });

  // Proxy CORS-free para Addons
  app.get('/api/proxy', async (req, res) => {
    const targetUrl = String(req.query.url || '').trim();
    if (!isAllowedHttpUrl(targetUrl)) {
      return res.status(400).json({ error: 'URL inválida. Apenas http:// e https:// são permitidos.' });
    }

    const now = Date.now();
    const cached = proxyCache.get(targetUrl);
    if (cached && cached.expiresAt > now) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('X-Proxy-Cache', 'HIT');
      return res.status(cached.status).send(cached.body);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      const upstream = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'SkullCine/2.0 (Desktop)',
          Accept: 'application/json, text/plain, */*',
        },
      });
      const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
      const body = await upstream.text();

      if (upstream.ok) {
        proxyCache.set(targetUrl, {
          status: upstream.status,
          contentType,
          body,
          expiresAt: now + getCacheTtl(targetUrl),
        });
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Proxy-Cache', 'MISS');
      return res.status(upstream.status).send(body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({
        error: msg.includes('abort') ? 'Tempo esgotado ao conectar ao addon.' : `Falha ao acessar addon: ${msg}`,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // Proxy de stream de vídeo HTTP/HTTPS com suporte a Range e proxyHeaders
  app.get('/api/stream-proxy', async (req, res) => {
    const targetUrl = String(req.query.url || '').trim();
    if (!isAllowedHttpUrl(targetUrl)) {
      return res.status(400).json({ error: 'URL de stream inválida.' });
    }

    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    };

    if (req.headers.range) {
      headers.Range = req.headers.range;
    }

    if (typeof req.query.headers === 'string' && req.query.headers.trim()) {
      try {
        const extra = JSON.parse(req.query.headers);
        if (extra && typeof extra === 'object') {
          for (const [k, v] of Object.entries(extra)) {
            if (typeof v === 'string') headers[k] = v;
          }
        }
      } catch {
        // ignore invalid headers JSON
      }
    }

    try {
      const upstream = await fetch(targetUrl, { headers, redirect: 'follow' });
      const contentType = upstream.headers.get('content-type') || '';
      const isPlaylist =
        /mpegurl/i.test(contentType) || /\.m3u8(\?|$)/i.test(targetUrl);

      if (isPlaylist && upstream.ok) {
        const text = await upstream.text();
        const extraParam =
          typeof req.query.headers === 'string' && req.query.headers.trim()
            ? `&headers=${encodeURIComponent(req.query.headers)}`
            : '';
        const rewritten = text
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
                try {
                  const abs = new URL(uri, targetUrl).toString();
                  return `URI="/api/stream-proxy?url=${encodeURIComponent(abs)}${extraParam}"`;
                } catch {
                  return `URI="${uri}"`;
                }
              });
            }
            try {
              const abs = new URL(trimmed, targetUrl).toString();
              return `/api/stream-proxy?url=${encodeURIComponent(abs)}${extraParam}`;
            } catch {
              return line;
            }
          })
          .join('\n');

        res.setHeader('Content-Type', contentType || 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(upstream.status).send(rewritten);
      }

      res.status(upstream.status);

      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      if (!upstream.body) {
        return res.end();
      }

      const nodeStream = Readable.fromWeb(upstream.body);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      req.on('close', () => nodeStream.destroy());
      return nodeStream.pipe(res);
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : 'Erro no proxy de vídeo.' });
    }
  });

  // Download e conversão automática de legendas (.srt/.srt.gz/.vtt) para WebVTT
  app.get('/api/subtitles', async (req, res) => {
    const targetUrl = String(req.query.url || '').trim();
    if (!isAllowedHttpUrl(targetUrl)) {
      return res.status(400).json({ error: 'URL de legenda inválida.' });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const upstream = await fetch(targetUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'SkullCine/2.0' },
      });
      if (!upstream.ok) {
        return res.status(upstream.status).send('WEBVTT\n\n');
      }
      const arrayBuffer = await upstream.arrayBuffer();
      const vtt = convertSubtitleToVtt(Buffer.from(arrayBuffer));
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      return res.send(vtt);
    } catch {
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      return res.status(502).send('WEBVTT\n\n');
    } finally {
      clearTimeout(timer);
    }
  });

  // Streaming de Torrent / Magnet
  app.get('/api/torrent/stream', handleTorrentStreamRequest);

  app.get('/api/torrent/stats/:infoHash', (req, res) => {
    const stats = getEngineStats(req.params.infoHash);
    if (!stats) {
      return res.json({ active: false });
    }
    return res.json({ active: true, ...stats });
  });

  app.post('/api/torrent/release', async (req, res) => {
    const infoHash = String(req.query.infoHash || req.body?.infoHash || '').trim();
    await releaseTorrent(infoHash);
    res.json({ ok: true });
  });

  app.post('/api/torrent/clear', async (_req, res) => {
    const torrentCache = await clearAllTorrentCache();
    res.json({ ok: true, torrentCache });
  });

  // Limpeza de cache do proxy
  app.post('/api/cache/clear', (_req, res) => {
    proxyCache.clear();
    res.json({ ok: true });
  });

  // Scanner de pastas locais no disco
  app.post('/api/local/scan', async (req, res) => {
    const folderPath = String(req.body?.folderPath || '').trim();
    if (!folderPath) {
      return res.status(400).json({ error: 'Informe o caminho de uma pasta local.' });
    }

    try {
      const stat = await fsp.stat(folderPath);
      if (!stat.isDirectory()) {
        return res.status(400).json({ error: 'O caminho informado não é uma pasta válida.' });
      }

      const entries = await fsp.readdir(folderPath, { withFileTypes: true });
      const subtitlesByBase = new Map();

      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (!SUB_EXTS.has(ext)) continue;
        const fullPath = path.join(folderPath, entry.name);
        const base = path.basename(entry.name, ext).toLowerCase();
        const list = subtitlesByBase.get(base) || [];
        list.push({ name: entry.name, path: fullPath, ext });
        subtitlesByBase.set(base, list);
      }

      const videos = [];
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (!VIDEO_EXTS.has(ext)) continue;
        const fullPath = path.join(folderPath, entry.name);
        const fileStat = await fsp.stat(fullPath);
        const baseName = path.basename(entry.name, ext).toLowerCase();

        const matchedSubs = [];
        for (const [subBase, subList] of subtitlesByBase.entries()) {
          if (subBase === baseName || subBase.startsWith(`${baseName}.`) || subBase.startsWith(`${baseName}_`)) {
            matchedSubs.push(...subList);
          }
        }

        videos.push({
          name: entry.name,
          title: path.basename(entry.name, ext).replace(/[._]/g, ' ').trim(),
          path: fullPath,
          size: fileStat.size,
          ext,
          modifiedAt: fileStat.mtime.toISOString(),
          subtitles: matchedSubs,
        });
      }

      videos.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      return res.json({ folderPath, videos });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Não foi possível ler esta pasta.',
      });
    }
  });

  // Stream de vídeo local com suporte a HTTP Range
  app.get('/api/local/stream', async (req, res) => {
    const filePath = String(req.query.path || '').trim();
    if (!filePath) {
      return res.status(400).json({ error: 'Caminho de arquivo não informado.' });
    }

    try {
      const ext = path.extname(filePath).toLowerCase();
      if (!VIDEO_EXTS.has(ext)) {
        return res.status(403).json({ error: 'Tipo de arquivo não permitido.' });
      }
      const stat = await fsp.stat(filePath);
      if (!stat.isFile()) {
        return res.status(404).json({ error: 'Arquivo não encontrado.' });
      }

      const fileSize = stat.size;
      const contentType = MIME_TYPES[ext] || 'video/mp4';
      const range = req.headers.range;

      if (range) {
        const match = /bytes=(\d+)-(\d*)/.exec(range);
        if (!match) {
          return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        }
        const start = Number.parseInt(match[1], 10);
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
        if (start >= fileSize || start > end) {
          return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': contentType,
        });
        const stream = fs.createReadStream(filePath, { start, end });
        req.on('close', () => stream.destroy());
        return stream.pipe(res);
      }

      res.writeHead(200, {
        'Content-Length': fileSize,
        'Accept-Ranges': 'bytes',
        'Content-Type': contentType,
      });
      const stream = fs.createReadStream(filePath);
      req.on('close', () => stream.destroy());
      return stream.pipe(res);
    } catch (err) {
      return res.status(404).json({ error: err instanceof Error ? err.message : 'Arquivo local inacessível.' });
    }
  });

  // Legenda local (.srt/.vtt) convertida para WebVTT
  app.get('/api/local/subtitle', async (req, res) => {
    const filePath = String(req.query.path || '').trim();
    const ext = path.extname(filePath).toLowerCase();
    if (!filePath || !SUB_EXTS.has(ext)) {
      return res.status(400).send('WEBVTT\n\n');
    }
    try {
      const buffer = await fsp.readFile(filePath);
      const vtt = convertSubtitleToVtt(buffer);
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      return res.send(vtt);
    } catch {
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      return res.status(404).send('WEBVTT\n\n');
    }
  });

  // Serve o frontend compilado (produção / extraResources no Electron)
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/addon/')) {
        return next();
      }
      return res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  const listenOnPort = (targetPort) =>
    new Promise((resolve, reject) => {
      const srv = app.listen(targetPort, '127.0.0.1');
      const onError = (err) => {
        srv.removeListener('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        srv.removeListener('error', onError);
        resolve(srv);
      };
      srv.once('error', onError);
      srv.once('listening', onListening);
    });

  let server;
  try {
    server = await listenOnPort(port);
  } catch (err) {
    if (err && err.code === 'EADDRINUSE' && port !== 0) {
      server = await listenOnPort(0);
    } else {
      throw err;
    }
  }

  const address = server.address();
  boundPort = typeof address === 'object' && address ? address.port : port;

  loadState(boundPort, dataDir)
    .then((initialState) => initTorrentCacheCleanup(initialState?.settings?.cacheMaxSizeGB))
    .catch(() => initTorrentCacheCleanup(undefined).catch(() => {}));

  isFfmpegSupported()
    .then((info) => {
      if (!info.available) {
        return ensureFfmpeg({
          targetPath: getManagedFfmpegPath(dataDir),
          dataDir,
          onReady: () => {
            resetFfmpegCache();
            detectGpuH264Encoder().catch(() => {});
          },
        });
      }
      return null;
    })
    .catch(() => {});

  const close = () =>
    new Promise((resolve) => {
      killAllTranscodes();
      Promise.race([destroyAllTorrents(), new Promise((r) => setTimeout(r, 4000))])
        .catch(() => {})
        .finally(() => {
          server.close(() => resolve());
        });
    });

  return { server, port: boundPort, close };
}

// Execução direta via CLI (node server/index.mjs)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  startServer()
    .then(({ port, close }) => {
      console.log(`\n  Skull Cine — Servidor ativo em http://127.0.0.1:${port}\n`);
      const shutdown = () => {
        close().finally(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('Falha ao iniciar servidor:', err);
      process.exit(1);
    });
}
