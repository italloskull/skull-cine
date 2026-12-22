import path from 'node:path';
import os from 'node:os';

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.ts']);
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.ts': 'video/mp2t',
};

let torrentStreamFactory = null;
let loadAttempted = false;
let loadError = null;

const engines = new Map();

async function ensureTorrentStream() {
  if (loadAttempted) return torrentStreamFactory;
  loadAttempted = true;
  try {
    const mod = await import('torrent-stream');
    torrentStreamFactory = mod.default || mod;
    return torrentStreamFactory;
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export async function isTorrentSupported() {
  const factory = await ensureTorrentStream();
  return {
    available: typeof factory === 'function',
    error: loadError,
  };
}

function buildMagnetFromHash(infoHash, sources = []) {
  const cleanHash = String(infoHash || '').trim().toLowerCase();
  const defaultTrackers = [
    'udp://tracker.opentrackr.org:1337/announce',
    'udp://open.stealth.si:80/announce',
    'udp://tracker.torrent.eu.org:451/announce',
    'udp://exodus.desync.com:6969/announce',
    'udp://tracker.openbittorrent.com:6969/announce',
    'udp://tracker.dler.org:6969/announce',
    'udp://open.demonii.com:1337/announce',
    'udp://tracker.moeking.me:6969/announce',
    'udp://explodie.org:6969/announce',
    'udp://tracker.bittor.pw:1337/announce',
    'http://tracker.openbittorrent.com:80/announce',
    'https://tracker.tamersunion.org:443/announce',
  ];
  const trackerParams = [];
  const seen = new Set();
  for (const s of [...sources, ...defaultTrackers]) {
    if (!s) continue;
    const tr = s.startsWith('tracker:') ? s.slice('tracker:'.length) : s;
    if ((tr.startsWith('udp://') || tr.startsWith('http://') || tr.startsWith('https://')) && !seen.has(tr)) {
      seen.add(tr);
      trackerParams.push(`tr=${encodeURIComponent(tr)}`);
    }
  }
  return `magnet:?xt=urn:btih:${cleanHash}${trackerParams.length ? '&' + trackerParams.join('&') : ''}`;
}

function prioritizeFileHeadAndTail(engine, file) {
  const pieceLength = engine.torrent?.pieceLength;
  if (!pieceLength || !file.length) {
    file.select();
    return;
  }

  const startPiece = Math.floor((file.offset || 0) / pieceLength);
  const endPiece = Math.floor(((file.offset || 0) + file.length - 1) / pieceLength);
  const totalPieces = Math.max(1, endPiece - startPiece + 1);
  const headPieces = Math.max(4, Math.min(24, Math.ceil(totalPieces * 0.02)));
  const tailPieces = Math.max(2, Math.min(10, Math.ceil(totalPieces * 0.01)));

  try {
    if (typeof engine.critical === 'function') {
      engine.critical(startPiece, Math.min(4, totalPieces));
    }
    if (typeof engine.select === 'function') {
      // Prioridade alta para o início do vídeo e para o final (moov atom MP4 / cues MKV)
      engine.select(startPiece, Math.min(endPiece, startPiece + headPieces), 5);
      engine.select(Math.max(startPiece, endPiece - tailPieces), endPiece, 4);
    }
  } catch {
    // fallback silencioso para seleção padrão
  }
  file.select();
}

function pickVideoFile(engine, fileIdx) {
  const files = engine.files || [];
  if (files.length === 0) return null;

  if (Number.isInteger(fileIdx) && fileIdx >= 0 && fileIdx < files.length) {
    return files[fileIdx];
  }

  let best = null;
  for (const file of files) {
    const ext = path.extname(file.name || '').toLowerCase();
    if (!VIDEO_EXTENSIONS.has(ext)) continue;
    if (!best || file.length > best.length) {
      best = file;
    }
  }
  return best || files[0];
}

function destroyEntry(hash) {
  const entry = engines.get(hash);
  if (!entry) return;
  engines.delete(hash);
  try {
    entry.engine.destroy(() => {});
  } catch {
    // ignore cleanup errors
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [hash, entry] of engines.entries()) {
    if (now - entry.lastAccess > IDLE_TIMEOUT_MS) {
      destroyEntry(hash);
    }
  }
}, 60 * 1000).unref();

export async function getOrCreateEngine({ infoHash, magnet, sources = [] }) {
  const factory = await ensureTorrentStream();
  if (typeof factory !== 'function') {
    throw new Error(loadError || 'Motor torrent-stream indisponível.');
  }

  const hashMatch = String(magnet || '').match(/btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/);
  const resolvedHash = String(infoHash || hashMatch?.[1] || '').trim().toLowerCase();
  if (!resolvedHash) {
    throw new Error('infoHash ou link magnet inválido.');
  }

  if (engines.has(resolvedHash)) {
    const existing = engines.get(resolvedHash);
    existing.lastAccess = Date.now();
    return existing;
  }

  const rawMagnet = magnet && String(magnet).startsWith('magnet:')
    ? String(magnet).replace(/urn%3Abtih%3A/gi, 'urn:btih:')
    : buildMagnetFromHash(resolvedHash, sources);

  const tmpBase = path.join(os.tmpdir(), 'o-stremio-so-que-melhor-torrents');
  const engine = factory(rawMagnet, {
    tmp: tmpBase,
    path: path.join(tmpBase, resolvedHash),
    connections: 100,
    uploads: 10,
    verify: false,
  });

  const entry = {
    infoHash: resolvedHash,
    engine,
    ready: false,
    lastAccess: Date.now(),
    selectedFile: null,
    prioritizedFileName: null,
    error: null,
  };

  engine.on('ready', () => {
    entry.ready = true;
  });

  engine.on('error', (err) => {
    entry.error = err instanceof Error ? err.message : String(err);
  });

  engines.set(resolvedHash, entry);
  return entry;
}

export function getEngineStats(infoHash) {
  const cleanHash = String(infoHash || '').trim().toLowerCase();
  const entry = engines.get(cleanHash);
  if (!entry) return null;

  const swarm = entry.engine.swarm;
  const peers = swarm?.wires?.length || 0;
  const downloadSpeed = typeof swarm?.downloadSpeed === 'function' ? swarm.downloadSpeed() : 0;
  const downloaded = swarm?.downloaded || 0;
  const length = entry.selectedFile?.length || 0;
  const progress = length > 0 ? Math.min(100, Math.round((downloaded / length) * 1000) / 10) : 0;

  return {
    infoHash: cleanHash,
    ready: entry.ready,
    error: entry.error,
    fileName: entry.selectedFile?.name || null,
    length,
    downloaded,
    progress,
    peers,
    downloadSpeed,
    lastAccess: entry.lastAccess,
  };
}

export function listActiveTorrents() {
  return Array.from(engines.keys()).map((hash) => getEngineStats(hash)).filter(Boolean);
}

export function destroyAllTorrents() {
  for (const hash of Array.from(engines.keys())) {
    destroyEntry(hash);
  }
}

export async function handleTorrentStreamRequest(req, res) {
  const { infoHash, fileIdx, magnet, sources } = req.query;
  const parsedSources = typeof sources === 'string' && sources
    ? sources.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const parsedFileIdx = fileIdx !== undefined && fileIdx !== '' ? Number.parseInt(String(fileIdx), 10) : undefined;

  let entry;
  try {
    entry = await getOrCreateEngine({
      infoHash: infoHash ? String(infoHash) : undefined,
      magnet: magnet ? String(magnet) : undefined,
      sources: parsedSources,
    });
  } catch (err) {
    return res.status(503).json({
      error: err instanceof Error ? err.message : 'Falha ao iniciar motor torrent.',
    });
  }

  entry.lastAccess = Date.now();

  const serve = () => {
    const file = pickVideoFile(entry.engine, parsedFileIdx);
    if (!file) {
      return res.status(404).json({ error: 'Nenhum arquivo de vídeo encontrado neste torrent.' });
    }

    entry.selectedFile = file;
    if (entry.prioritizedFileName !== file.name) {
      entry.prioritizedFileName = file.name;
      prioritizeFileHeadAndTail(entry.engine, file);
    }

    const ext = path.extname(file.name || '').toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'video/mp4';
    const fileSize = file.length;
    const range = req.headers.range;
    const encodedName = encodeURIComponent(file.name || 'video');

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
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'X-File-Name': encodedName,
      });
      const stream = file.createReadStream({ start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', () => {
        if (!res.writableEnded) stream.destroy();
      });
      stream.pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
      'X-File-Name': encodedName,
    });
    const stream = file.createReadStream();
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    res.on('close', () => {
      if (!res.writableEnded) stream.destroy();
    });
    stream.pipe(res);
  };

  if (entry.ready) {
    return serve();
  }

  let finished = false;
  const timeout = setTimeout(() => {
    if (finished) return;
    finished = true;
    res.status(504).json({ error: 'Tempo esgotado aguardando metadados do torrent (nenhum peer encontrado).' });
  }, 45000);

  const onReady = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    serve();
  };

  entry.engine.once('ready', onReady);
  res.on('close', () => {
    if (!res.writableEnded) {
      clearTimeout(timeout);
      entry.engine.removeListener('ready', onReady);
    }
  });
}
