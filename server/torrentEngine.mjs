import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.ts']);
const IDLE_TIMEOUT_MS = 2 * 60 * 1000;
const GB_BYTES = 1024 * 1024 * 1024;
const DEFAULT_CACHE_MAX_GB = 2;
const MAX_ALLOWED_CACHE_GB = 50;

export const TORRENT_CACHE_DIR = path.join(os.tmpdir(), 'skull-cine-torrents');
export const LEGACY_CACHE_DIR = path.join(os.tmpdir(), 'o-stremio-so-que-melhor-torrents');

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
let cacheMaxBytes = DEFAULT_CACHE_MAX_GB * GB_BYTES;
let evictInFlight = null;

const engines = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeCacheGB(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return DEFAULT_CACHE_MAX_GB;
  return Math.min(MAX_ALLOWED_CACHE_GB, num);
}

export function getTorrentCacheLimitGB() {
  return Math.round((cacheMaxBytes / GB_BYTES) * 100) / 100;
}

export function setTorrentCacheLimitGB(gb) {
  const safeGb = normalizeCacheGB(gb);
  cacheMaxBytes = Math.round(safeGb * GB_BYTES);
  enforceDiskCacheLimit().catch(() => {});
  return getTorrentCacheLimitGB();
}

async function rmWithRetry(targetPath, attempts = 5) {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await fsp.rm(targetPath, { recursive: true, force: true });
      return true;
    } catch (err) {
      const code = err?.code;
      const retryable = code === 'EBUSY' || code === 'EPERM' || code === 'ENOTEMPTY';
      if (!retryable || i === attempts) {
        return false;
      }
      await sleep(180 * i);
    }
  }
  return false;
}

async function getPathSizeBytes(targetPath) {
  try {
    const stat = await fsp.lstat(targetPath);
    if (!stat.isDirectory()) return stat.size;
    const entries = await fsp.readdir(targetPath, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
      total += await getPathSizeBytes(path.join(targetPath, entry.name));
    }
    return total;
  } catch {
    return 0;
  }
}

async function isActiveEntryName(name, protectedSet) {
  const lower = name.toLowerCase();
  for (const hash of protectedSet) {
    if (lower === hash || lower === `${hash}.torrent`) return true;
  }
  return false;
}

async function runEnforceDiskCacheLimit(protectedHashes = new Set()) {
  const protectedSet = new Set();
  for (const h of engines.keys()) protectedSet.add(h.toLowerCase());
  for (const h of protectedHashes) {
    if (h) protectedSet.add(String(h).toLowerCase());
  }

  let dirEntries;
  try {
    dirEntries = await fsp.readdir(TORRENT_CACHE_DIR, { withFileTypes: true });
  } catch {
    return;
  }

  const activeItems = [];
  const inactiveItems = [];

  for (const dirent of dirEntries) {
    const fullPath = path.join(TORRENT_CACHE_DIR, dirent.name);
    let stat;
    try {
      stat = await fsp.lstat(fullPath);
    } catch {
      continue;
    }
    const size = await getPathSizeBytes(fullPath);
    const active = await isActiveEntryName(dirent.name, protectedSet);
    const item = {
      name: dirent.name,
      fullPath,
      size,
      mtimeMs: stat.mtimeMs || 0,
      active,
    };
    if (active) activeItems.push(item);
    else inactiveItems.push(item);
  }

  if (cacheMaxBytes === 0) {
    for (const item of inactiveItems) {
      await rmWithRetry(item.fullPath);
    }
    return;
  }

  let totalBytes = 0;
  for (const item of activeItems) totalBytes += item.size;
  for (const item of inactiveItems) totalBytes += item.size;

  if (totalBytes <= cacheMaxBytes) return;

  // LRU: remove os itens inativos mais antigos primeiro até caber na cota
  inactiveItems.sort((a, b) => a.mtimeMs - b.mtimeMs);
  for (const item of inactiveItems) {
    if (totalBytes <= cacheMaxBytes) break;
    const removed = await rmWithRetry(item.fullPath);
    if (removed) {
      totalBytes = Math.max(0, totalBytes - item.size);
    }
  }
}

export function enforceDiskCacheLimit(protectedHashes = new Set()) {
  const run = async () => {
    try {
      await runEnforceDiskCacheLimit(protectedHashes);
    } catch {
      // ignora erro de leitura/remoção transitória
    }
  };
  if (evictInFlight) {
    evictInFlight = evictInFlight.then(run, run);
  } else {
    evictInFlight = run();
  }
  const current = evictInFlight;
  current.finally(() => {
    if (evictInFlight === current) evictInFlight = null;
  });
  return current;
}

export async function getTorrentCacheStats() {
  let usedBytes = 0;
  let folderCount = 0;
  try {
    const entries = await fsp.readdir(TORRENT_CACHE_DIR, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(TORRENT_CACHE_DIR, entry.name);
      usedBytes += await getPathSizeBytes(fullPath);
      if (entry.isDirectory()) folderCount += 1;
    }
  } catch {
    // pasta ainda não criada
  }
  return {
    usedBytes,
    maxBytes: cacheMaxBytes,
    maxSizeGB: getTorrentCacheLimitGB(),
    path: TORRENT_CACHE_DIR,
    folderCount,
  };
}

export async function initTorrentCacheCleanup(maxSizeGB) {
  if (maxSizeGB !== undefined && maxSizeGB !== null) {
    cacheMaxBytes = Math.round(normalizeCacheGB(maxSizeGB) * GB_BYTES);
  }
  if (fs.existsSync(LEGACY_CACHE_DIR)) {
    await rmWithRetry(LEGACY_CACHE_DIR);
  }
  await enforceDiskCacheLimit();
}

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

function destroyEngineInstance(engine) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 2500);
    try {
      engine.destroy(() => finish());
    } catch {
      finish();
    }
  });
}

async function destroyEntry(hash, { removeFromDisk = false, skipEnforce = false } = {}) {
  const entry = engines.get(hash);
  if (!entry) return;
  engines.delete(hash);
  await destroyEngineInstance(entry.engine);
  if (removeFromDisk || cacheMaxBytes === 0) {
    await rmWithRetry(entry.dirPath);
    await rmWithRetry(path.join(TORRENT_CACHE_DIR, `${hash}.torrent`));
  } else if (!skipEnforce) {
    await enforceDiskCacheLimit();
  }
}

setInterval(() => {
  const now = Date.now();
  const expired = [];
  for (const [hash, entry] of engines.entries()) {
    if (now - entry.lastAccess > IDLE_TIMEOUT_MS) {
      expired.push(hash);
    }
  }
  Promise.all(expired.map((hash) => destroyEntry(hash, { skipEnforce: true })))
    .then(() => enforceDiskCacheLimit())
    .catch(() => {});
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

  // Mantém apenas 1 torrent ativo por vez para evitar downloads paralelos enchendo o SSD
  const otherHashes = Array.from(engines.keys()).filter((h) => h !== resolvedHash);
  if (otherHashes.length > 0) {
    await Promise.all(otherHashes.map((h) => destroyEntry(h, { skipEnforce: true })));
    await enforceDiskCacheLimit(new Set([resolvedHash]));
  }

  const rawMagnet = magnet && String(magnet).startsWith('magnet:')
    ? String(magnet).replace(/urn%3Abtih%3A/gi, 'urn:btih:')
    : buildMagnetFromHash(resolvedHash, sources);

  const dirPath = path.join(TORRENT_CACHE_DIR, resolvedHash);
  const engine = factory(rawMagnet, {
    tmp: TORRENT_CACHE_DIR,
    path: dirPath,
    connections: 100,
    uploads: 10,
    verify: false,
  });

  const entry = {
    infoHash: resolvedHash,
    dirPath,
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

export async function releaseTorrent(infoHash) {
  const cleanHash = String(infoHash || '').trim().toLowerCase();
  if (!cleanHash) return;
  if (engines.has(cleanHash)) {
    await destroyEntry(cleanHash);
  }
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

export async function destroyAllTorrents() {
  const hashes = Array.from(engines.keys());
  await Promise.all(hashes.map((hash) => destroyEntry(hash, { skipEnforce: true })));
  await enforceDiskCacheLimit();
}

export async function clearAllTorrentCache() {
  const hashes = Array.from(engines.keys());
  await Promise.all(hashes.map((hash) => destroyEntry(hash, { removeFromDisk: true, skipEnforce: true })));
  await rmWithRetry(TORRENT_CACHE_DIR);
  await rmWithRetry(LEGACY_CACHE_DIR);
  return getTorrentCacheStats();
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
