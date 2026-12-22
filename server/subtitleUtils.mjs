import zlib from 'node:zlib';

/**
 * Converte um Buffer de legenda (.srt, .srt.gz ou .vtt) para WebVTT UTF-8.
 * Preserva acentuação em português com fallback de UTF-8 para Windows-1252.
 */
export function convertSubtitleToVtt(inputBuffer) {
  let buf = Buffer.isBuffer(inputBuffer) ? inputBuffer : Buffer.from(inputBuffer);

  // Detecta GZIP (magic bytes 0x1f 0x8b)
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    try {
      buf = zlib.gunzipSync(buf);
    } catch {
      // Se não conseguir descompactar, segue tentando decodificar o buffer original
    }
  }

  let text;
  try {
    const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
    text = utf8Decoder.decode(buf);
  } catch {
    const latinDecoder = new TextDecoder('windows-1252');
    text = latinDecoder.decode(buf);
  }

  // Remove BOM e normaliza quebras de linha
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

  if (!text) {
    return 'WEBVTT\n\n';
  }

  // Se já for WebVTT, garante cabeçalho limpo
  if (/^WEBVTT(\s|$)/i.test(text)) {
    return text.replace(/^WEBVTT[^\n]*/i, 'WEBVTT') + '\n';
  }

  // Converte timestamps SRT (00:01:02,345 --> 00:01:05,678) para VTT (00:01:02.345 --> 00:01:05.678)
  const blocks = text.split(/\n{2,}/);
  const vttBlocks = [];

  for (const rawBlock of blocks) {
    const lines = rawBlock.split('\n').map((line) => line.trimEnd());
    if (lines.length === 0) continue;

    // Remove índice numérico SRT na primeira linha se a segunda linha for um timestamp
    let timeLineIdx = 0;
    if (lines.length >= 2 && /^\d+$/.test(lines[0].trim()) && lines[1].includes('-->')) {
      timeLineIdx = 1;
    }

    if (!lines[timeLineIdx] || !lines[timeLineIdx].includes('-->')) {
      continue;
    }

    const timing = lines[timeLineIdx]
      .replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
      .replace(/(\d{1,2}:\d{2}),(\d{3})/g, '00:$1.$2');

    const cueText = lines.slice(timeLineIdx + 1).join('\n').trim();
    if (!cueText) continue;

    vttBlocks.push(`${timing}\n${cueText}`);
  }

  return `WEBVTT\n\n${vttBlocks.join('\n\n')}\n`;
}
