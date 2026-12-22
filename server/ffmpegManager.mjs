import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FFMPEG_RELEASE_TAG = 'b6.1.1';
const FFMPEG_BASE_URL = 'https://github.com/eugeneware/ffmpeg-static/releases/download';
const MIN_VALID_SIZE_BYTES = 10 * 1024 * 1024;

let downloadStatus = {
  state: 'idle',
  percent: 0,
  error: null,
  path: null,
};

let activeDownloadPromise = null;

export function isValidFfmpegBinary(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size >= MIN_VALID_SIZE_BYTES;
  } catch {
    return false;
  }
}

export function getManagedFfmpegPath(dataDir) {
  const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  if (process.env.FFMPEG_PATH) {
    return process.env.FFMPEG_PATH;
  }
  if (dataDir) {
    return path.join(path.dirname(dataDir), 'ffmpeg', binName);
  }
  return path.join(__dirname, '..', 'data', 'ffmpeg', binName);
}

export function getFfmpegDownloadStatus() {
  return { ...downloadStatus };
}

function removeFileSafe(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignora falha ao remover arquivo temporário
  }
}

function replaceFileAtomic(tmpPath, destPath) {
  if (fs.existsSync(destPath)) {
    removeFileSafe(destPath);
  }
  try {
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EXDEV')) {
      fs.copyFileSync(tmpPath, destPath);
      removeFileSafe(tmpPath);
    } else {
      throw err;
    }
  }
}

export async function ensureFfmpeg({ targetPath, dataDir, onReady } = {}) {
  const destPath = targetPath || getManagedFfmpegPath(dataDir);

  if (isValidFfmpegBinary(destPath)) {
    downloadStatus = {
      state: 'ready',
      percent: 100,
      error: null,
      path: destPath,
    };
    return destPath;
  }

  if (activeDownloadPromise) {
    return activeDownloadPromise;
  }

  const downloadUrl = `${FFMPEG_BASE_URL}/${FFMPEG_RELEASE_TAG}/ffmpeg-${process.platform}-${process.arch}.gz`;
  const tmpPath = `${destPath}.${process.pid}.tmp`;

  downloadStatus = {
    state: 'downloading',
    percent: 0,
    error: null,
    path: null,
  };

  activeDownloadPromise = (async () => {
    try {
      const response = await fetch(downloadUrl, {
        redirect: 'follow',
        headers: { 'User-Agent': 'SkullCine/2.0' },
        signal: AbortSignal.timeout(120000),
      });

      if (!response.ok || !response.body) {
        throw new Error(`Falha ao baixar FFmpeg (HTTP ${response.status}).`);
      }

      const contentLength = Number.parseInt(response.headers.get('content-length') || '0', 10);
      const totalBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0;
      let receivedBytes = 0;

      const progressTransform = new Transform({
        transform(chunk, _encoding, callback) {
          receivedBytes += chunk.length;
          if (totalBytes > 0) {
            const pct = Math.min(99, Math.floor((receivedBytes / totalBytes) * 100));
            downloadStatus = {
              state: 'downloading',
              percent: pct,
              error: null,
              path: null,
            };
          }
          callback(null, chunk);
        },
      });

      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      removeFileSafe(tmpPath);

      await pipeline(
        Readable.fromWeb(response.body),
        progressTransform,
        zlib.createGunzip(),
        fs.createWriteStream(tmpPath)
      );

      if (!isValidFfmpegBinary(tmpPath)) {
        throw new Error('Arquivo FFmpeg baixado está incompleto ou corrompido.');
      }

      if (process.platform !== 'win32') {
        fs.chmodSync(tmpPath, 0o755);
      }

      replaceFileAtomic(tmpPath, destPath);

      downloadStatus = {
        state: 'ready',
        percent: 100,
        error: null,
        path: destPath,
      };
      onReady?.(destPath);
      return destPath;
    } catch (err) {
      removeFileSafe(tmpPath);
      downloadStatus = {
        state: 'error',
        percent: 0,
        error: err instanceof Error ? err.message : String(err),
        path: null,
      };
      return null;
    } finally {
      activeDownloadPromise = null;
    }
  })();

  return activeDownloadPromise;
}
