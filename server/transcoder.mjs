import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  ensureFfmpeg,
  getManagedFfmpegPath,
  getFfmpegDownloadStatus,
  isValidFfmpegBinary,
} from './ffmpegManager.mjs';

let cachedPath = null;
let cachedGpuEncoder = undefined;
const activeTranscodes = new Set();

export function resetFfmpegCache() {
  cachedPath = null;
  cachedGpuEncoder = undefined;
}

const TEXT_SUBTITLE_CODECS = new Set([
  'subrip',
  'srt',
  'ass',
  'ssa',
  'mov_text',
  'tx3g',
  'webvtt',
  'text',
]);

function ffmpegSpawnEnv() {
  return {
    ...process.env,
    NO_PROXY: '127.0.0.1,localhost',
    no_proxy: '127.0.0.1,localhost',
  };
}

export async function resolveFfmpegPath({ waitForDownload = false } = {}) {
  if (cachedPath && isValidFfmpegBinary(cachedPath)) return cachedPath;
  cachedPath = null;

  const candidates = [];
  if (process.env.FFMPEG_PATH) {
    candidates.push(process.env.FFMPEG_PATH);
  }
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe'));
  }
  candidates.push(getManagedFfmpegPath(process.env.STREMIO_DATA_DIR));

  for (const candidate of candidates) {
    try {
      if (candidate && isValidFfmpegBinary(candidate)) {
        cachedPath = candidate;
        return cachedPath;
      }
    } catch {
      // ignora erro de acesso
    }
  }

  try {
    const mod = await import('ffmpeg-static');
    const resolved = mod.default || mod;
    if (typeof resolved === 'string' && isValidFfmpegBinary(resolved)) {
      cachedPath = resolved;
      return cachedPath;
    }
  } catch {
    // ffmpeg-static indisponível
  }

  if (waitForDownload) {
    const downloaded = await ensureFfmpeg({
      dataDir: process.env.STREMIO_DATA_DIR,
      onReady: () => resetFfmpegCache(),
    });
    if (downloaded && isValidFfmpegBinary(downloaded)) {
      cachedPath = downloaded;
      return cachedPath;
    }
  }

  return null;
}

function testEncoder(ffmpegPath, encoderName) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(ok);
    };

    const proc = spawn(
      ffmpegPath,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=128x128:d=0.1',
        '-frames:v',
        '1',
        '-c:v',
        encoderName,
        '-f',
        'null',
        '-',
      ],
      { windowsHide: true, stdio: 'ignore', env: ffmpegSpawnEnv() }
    );

    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish(false);
    }, 2500);

    proc.on('error', () => finish(false));
    proc.on('close', (code) => finish(code === 0));
  });
}

export async function detectGpuH264Encoder() {
  if (cachedGpuEncoder !== undefined) return cachedGpuEncoder;
  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath) {
    cachedGpuEncoder = null;
    return null;
  }

  for (const enc of ['h264_nvenc', 'h264_amf', 'h264_qsv']) {
    const works = await testEncoder(ffmpegPath, enc);
    if (works) {
      cachedGpuEncoder = enc;
      return enc;
    }
  }
  cachedGpuEncoder = null;
  return null;
}

export async function isFfmpegSupported() {
  const ffmpegPath = await resolveFfmpegPath({ waitForDownload: false });
  const gpuEncoder = ffmpegPath ? await detectGpuH264Encoder() : null;
  return {
    available: Boolean(ffmpegPath),
    path: ffmpegPath,
    gpuEncoder,
    download: getFfmpegDownloadStatus(),
  };
}

export function killAllTranscodes() {
  for (const proc of Array.from(activeTranscodes)) {
    activeTranscodes.delete(proc);
    try {
      proc.kill('SIGKILL');
    } catch {
      // já encerrado
    }
  }
}

export function resolveInputUrl(rawUrl, boundPort) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/api/')) {
    return `http://127.0.0.1:${boundPort}${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

function parseDurationSeconds(stderrText) {
  const match = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderrText);
  if (!match) return 0;
  const h = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  const s = Number.parseFloat(match[3]);
  const total = h * 3600 + m * 60 + s;
  return Number.isFinite(total) ? total : 0;
}

function parseStreamDetails(stderrText) {
  const lines = stderrText.split(/\r?\n/);
  let videoCodec = null;
  const audioTracks = [];
  const subtitleTracks = [];

  let currentTrack = null;
  let audioOrder = 0;
  let subOrder = 0;

  for (const line of lines) {
    const streamMatch = /^\s*Stream\s+#\d+:(\d+)(?:\[[^\]]*\])?(?:\(([^)]+)\))?:\s*(Video|Audio|Subtitle):\s*([a-zA-Z0-9_]+)(.*)$/i.exec(line);
    if (streamMatch) {
      const streamIndex = Number.parseInt(streamMatch[1], 10);
      const lang = (streamMatch[2] || 'und').toLowerCase();
      const kind = streamMatch[3].toLowerCase();
      const codec = streamMatch[4].toLowerCase();
      const rest = streamMatch[5] || '';

      if (kind === 'video' && !videoCodec) {
        videoCodec = codec;
        currentTrack = null;
      } else if (kind === 'audio') {
        let channels = 'Stereo';
        if (/\b7\.1\b/i.test(rest)) channels = '7.1';
        else if (/\b5\.1\b/i.test(rest)) channels = '5.1';
        else if (/\bmono\b/i.test(rest)) channels = 'Mono';
        else if (/\bquad\b/i.test(rest)) channels = 'Quad';
        else if (/\bstereo\b/i.test(rest)) channels = 'Stereo';
        const track = {
          streamIndex,
          audioOrder: audioOrder++,
          codec,
          lang,
          channels,
          title: '',
        };
        audioTracks.push(track);
        currentTrack = track;
      } else if (kind === 'subtitle' && TEXT_SUBTITLE_CODECS.has(codec)) {
        const track = {
          streamIndex,
          subOrder: subOrder++,
          codec,
          lang,
          title: '',
        };
        subtitleTracks.push(track);
        currentTrack = track;
      } else {
        currentTrack = null;
      }
      continue;
    }

    if (currentTrack) {
      const titleMatch = /^\s*title\s*:\s*(.+)$/i.exec(line);
      if (titleMatch) {
        currentTrack.title = titleMatch[1].trim();
      } else if (/^\s*(Stream|Output|Press|At least)/i.test(line)) {
        currentTrack = null;
      }
    }
  }

  const audioCodec = audioTracks[0]?.codec || null;
  const unsupportedVideo = new Set(['hevc', 'h265', 'mpeg4', 'msmpeg4v3', 'wmv3', 'vc1', 'mpeg2video', 'mpeg1video']);
  const unsupportedAudio = new Set(['ac3', 'eac3', 'dts', 'dca', 'truehd', 'mlp', 'wmav2', 'pcm_bluray']);
  const needsTranscode =
    (videoCodec !== null && unsupportedVideo.has(videoCodec)) ||
    (audioCodec !== null && unsupportedAudio.has(audioCodec));

  return { videoCodec, audioCodec, needsTranscode, audioTracks, subtitleTracks };
}

export async function probeMedia(rawUrl, boundPort) {
  const ffmpegPath = await resolveFfmpegPath({ waitForDownload: true });
  if (!ffmpegPath) {
    return {
      duration: 0,
      videoCodec: null,
      audioCodec: null,
      needsTranscode: false,
      audioTracks: [],
      subtitleTracks: [],
      error: 'FFmpeg indisponível',
    };
  }

  const inputUrl = resolveInputUrl(rawUrl, boundPort);
  if (!inputUrl) {
    return {
      duration: 0,
      videoCodec: null,
      audioCodec: null,
      needsTranscode: false,
      audioTracks: [],
      subtitleTracks: [],
      error: 'URL inválida',
    };
  }

  return new Promise((resolve) => {
    let stderr = '';
    let settled = false;
    const proc = spawn(
      ffmpegPath,
      ['-hide_banner', '-probesize', '2M', '-analyzeduration', '2500000', '-i', inputUrl],
      {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
        env: ffmpegSpawnEnv(),
      }
    );

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      const details = parseStreamDetails(stderr);
      finish({ duration: parseDurationSeconds(stderr), ...details });
    }, 30000);

    proc.stderr.on('data', (chunk) => {
      if (stderr.length < 65536) stderr += chunk.toString('utf-8');
    });

    proc.on('error', (err) => {
      finish({
        duration: 0,
        videoCodec: null,
        audioCodec: null,
        needsTranscode: false,
        audioTracks: [],
        subtitleTracks: [],
        error: err.message,
      });
    });

    proc.on('close', () => {
      const details = parseStreamDetails(stderr);
      finish({ duration: parseDurationSeconds(stderr), ...details });
    });
  });
}

export async function handleEmbeddedSubtitleRequest(req, res, boundPort) {
  const ffmpegPath = await resolveFfmpegPath({ waitForDownload: true });
  if (!ffmpegPath) {
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    return res.status(503).send('WEBVTT\n\n');
  }

  const inputUrl = resolveInputUrl(req.query.url, boundPort);
  const streamIdx = Number.parseInt(String(req.query.streamIdx ?? ''), 10);
  if (!inputUrl || !Number.isInteger(streamIdx) || streamIdx < 0) {
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    return res.status(400).send('WEBVTT\n\n');
  }

  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-probesize',
    '2M',
    '-analyzeduration',
    '2500000',
    '-i',
    inputUrl,
    '-map',
    `0:${streamIdx}`,
    '-f',
    'webvtt',
    'pipe:1',
  ];

  const proc = spawn(ffmpegPath, args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
    env: ffmpegSpawnEnv(),
  });
  activeTranscodes.add(proc);

  const chunks = [];
  let finished = false;
  const cleanup = () => {
    activeTranscodes.delete(proc);
    try {
      if (!proc.killed) proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  };

  const timer = setTimeout(() => {
    if (finished) return;
    finished = true;
    cleanup();
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.send(chunks.length ? Buffer.concat(chunks).toString('utf-8') : 'WEBVTT\n\n');
    }
  }, 25000);

  proc.stdout.on('data', (chunk) => chunks.push(chunk));
  proc.on('error', () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    cleanup();
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.status(502).send('WEBVTT\n\n');
    }
  });
  proc.on('close', () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    activeTranscodes.delete(proc);
    if (!res.headersSent) {
      const out = chunks.length ? Buffer.concat(chunks).toString('utf-8') : 'WEBVTT\n\n';
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.send(out.startsWith('WEBVTT') ? out : `WEBVTT\n\n${out}`);
    }
  });

  res.on('close', () => {
    if (!res.writableEnded) {
      finished = true;
      clearTimeout(timer);
      cleanup();
    }
  });
}

function buildGpuVideoArgs(gpuEncoder) {
  if (gpuEncoder === 'h264_nvenc') {
    return ['-c:v', 'h264_nvenc', '-preset', 'p1', '-tune', 'ull', '-rc', 'vbr', '-cq', '24', '-b:v', '4M', '-maxrate', '6M', '-bufsize', '8M', '-pix_fmt', 'yuv420p'];
  }
  if (gpuEncoder === 'h264_amf') {
    return ['-c:v', 'h264_amf', '-quality', 'speed', '-usage', 'ultralowlatency', '-b:v', '4M', '-pix_fmt', 'yuv420p'];
  }
  if (gpuEncoder === 'h264_qsv') {
    return ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-b:v', '4M', '-pix_fmt', 'yuv420p'];
  }
  return null;
}

export async function handleTranscodeRequest(req, res, boundPort) {
  const ffmpegPath = await resolveFfmpegPath({ waitForDownload: true });
  if (!ffmpegPath) {
    return res.status(503).json({ error: 'Motor interno FFmpeg indisponível.' });
  }

  const inputUrl = resolveInputUrl(req.query.url, boundPort);
  if (!inputUrl) {
    return res.status(400).json({ error: 'URL inválida para transcodificação.' });
  }

  const mode = String(req.query.mode || 'transcode').toLowerCase() === 'remux' ? 'remux' : 'transcode';
  const forceCpu = String(req.query.forceCpu || '0') === '1';
  const rawStart = Number.parseFloat(String(req.query.t || '0'));
  const startSec = Number.isFinite(rawStart) && rawStart > 0 ? Math.floor(rawStart) : 0;
  const rawAudioOrder = Number.parseInt(String(req.query.audioOrder || '0'), 10);
  const audioOrder = Number.isInteger(rawAudioOrder) && rawAudioOrder >= 0 ? rawAudioOrder : 0;
  const rawAudioDelay = Number.parseFloat(String(req.query.audioDelay || '0'));
  const audioDelay = Number.isFinite(rawAudioDelay) ? rawAudioDelay : 0;

  const isExternalHttp = /^https?:\/\//i.test(inputUrl) && !inputUrl.startsWith(`http://127.0.0.1:${boundPort}/`);

  const args = [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-probesize',
    '1M',
    '-analyzeduration',
    '1000000',
    '-fflags',
    '+genpts+nobuffer',
  ];

  if (startSec > 0) {
    args.push('-ss', String(startSec));
  }

  if (isExternalHttp) {
    args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5');
  }

  // Atraso de áudio positivo ou negativo
  if (audioDelay !== 0) {
    args.push('-itsoffset', String(audioDelay));
  }

  args.push('-i', inputUrl, '-map', '0:v:0?', '-map', `0:a:${audioOrder}?`);

  let contentType = 'video/mp4';

  if (mode === 'remux') {
    args.push(
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '160k',
      '-ac', '2',
      '-f', 'mp4',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    );
    contentType = 'video/mp4';
  } else {
    const gpuEncoder = forceCpu ? null : await detectGpuH264Encoder();
    const gpuArgs = gpuEncoder ? buildGpuVideoArgs(gpuEncoder) : null;
    if (gpuArgs) {
      args.push(
        ...gpuArgs,
        '-c:a', 'aac',
        '-b:a', '160k',
        '-ac', '2',
        '-f', 'mp4',
        '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
        'pipe:1'
      );
      contentType = 'video/mp4';
    } else {
      args.push(
        '-c:v', 'libvpx',
        '-deadline', 'realtime',
        '-cpu-used', '8',
        '-b:v', '3200k',
        '-crf', '24',
        '-vf', "scale='min(1920,iw)':-2",
        '-threads', '0',
        '-c:a', 'libopus',
        '-b:a', '128k',
        '-ac', '2',
        '-f', 'webm',
        'pipe:1'
      );
      contentType = 'video/webm';
    }
  }

  const proc = spawn(ffmpegPath, args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: ffmpegSpawnEnv(),
  });
  activeTranscodes.add(proc);

  let stderrBuf = '';
  let wroteBytes = false;
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    activeTranscodes.delete(proc);
    try {
      if (!proc.killed) proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  };

  proc.stderr.on('data', (chunk) => {
    if (stderrBuf.length < 4096) stderrBuf += chunk.toString('utf-8');
  });

  proc.stdout.once('data', (firstChunk) => {
    if (res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }
    wroteBytes = true;
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'Connection': 'keep-alive',
    });
    res.write(firstChunk);
    proc.stdout.pipe(res);
  });

  proc.stdout.on('error', () => {
    cleanup();
    if (!res.writableEnded) res.end();
  });

  proc.on('error', (err) => {
    cleanup();
    if (!res.headersSent) {
      res.status(500).json({ error: `Erro ao iniciar FFmpeg: ${err.message}` });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  proc.on('close', (code) => {
    activeTranscodes.delete(proc);
    cleaned = true;
    if (!wroteBytes && !res.headersSent) {
      const detail = stderrBuf.trim().slice(-400);
      res.status(502).json({
        error: detail || `FFmpeg encerrou sem gerar vídeo (código ${code ?? 'desconhecido'}).`,
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableEnded) cleanup();
  });
}
