export const ADDON_PACK_PREFIX = 'skullcine-pack:';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isShareableAddonUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return !LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function normalizeSharedUrl(rawUrl: string): string {
  let cleaned = rawUrl.trim().replace(/[,.;)]+$/g, '');
  if (/^stremio:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^stremio:\/\//i, 'https://');
  }
  return cleaned;
}

function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function encodeAddonPack(urls: string[]): string {
  const unique = Array.from(
    new Set(urls.map((u) => u.trim()).filter((u) => isShareableAddonUrl(u)))
  );
  if (unique.length === 0) return '';
  const json = JSON.stringify(unique);
  const bytes = new TextEncoder().encode(json);
  return `${ADDON_PACK_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function decodeAddonPack(token: string): string[] {
  const raw = String(token || '');
  const match = /skullcine-pack:([A-Za-z0-9_-]+)/i.exec(raw);
  if (!match) return [];
  try {
    const bytes = base64UrlToBytes(match[1]);
    const decoded = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(decoded)) return [];
    return Array.from(
      new Set(
        decoded
          .filter((item): item is string => typeof item === 'string')
          .map((item) => normalizeSharedUrl(item))
          .filter((item) => isValidHttpUrl(item))
      )
    );
  } catch {
    return [];
  }
}

export function parseSharedAddonsInput(raw: string): string[] {
  const input = String(raw || '').trim();
  if (!input) return [];

  const found: string[] = [];

  if (input.toLowerCase().includes(ADDON_PACK_PREFIX)) {
    found.push(...decodeAddonPack(input));
  }

  const urlRegex = /(?:https?|stremio):\/\/[^\s<>"']+/gi;
  const matches = input.match(urlRegex) || [];
  const manifestMatches = matches
    .map((m) => normalizeSharedUrl(m))
    .filter((m) => isValidHttpUrl(m) && /\/manifest\.json(?:[?#].*)?$/i.test(m));

  if (manifestMatches.length > 0) {
    found.push(...manifestMatches);
  }

  if (found.length === 0) {
    const single = normalizeSharedUrl(input);
    if (isValidHttpUrl(single)) {
      found.push(single);
    } else if (matches.length === 1) {
      const candidate = normalizeSharedUrl(matches[0]);
      if (isValidHttpUrl(candidate)) {
        found.push(candidate);
      }
    }
  }

  return Array.from(new Set(found));
}

export function isSharedAddonsInput(raw: string): boolean {
  const input = String(raw || '').trim();
  if (!input) return false;
  if (input.toLowerCase().includes(ADDON_PACK_PREFIX)) return true;
  if (/^stremio:\/\//i.test(input)) return true;
  if (/^https?:\/\/\S+\/manifest\.json(?:[?#]\S*)?$/i.test(input)) return true;
  return false;
}

export function buildSingleAddonShareText(addon: { name: string; transportUrl: string }): string {
  return [
    `Addon para Skull Cine: ${addon.name}`,
    addon.transportUrl,
    '',
    'Para instalar: abra Addons → Instalar Addon por URL (ou cole na barra de busca).',
    'Download do Skull Cine: https://skull-cine-app.web.app',
  ].join('\n');
}

export function buildAddonPackShareText(addons: Array<{ name: string; transportUrl: string }>): string {
  const shareable = addons.filter((a) => isShareableAddonUrl(a.transportUrl));
  const packCode = encodeAddonPack(shareable.map((a) => a.transportUrl));
  const lines = shareable.map((a) => `• ${a.name}\n  ${a.transportUrl}`);
  return [
    `Pacote com ${shareable.length} addon${shareable.length === 1 ? '' : 's'} para Skull Cine:`,
    '',
    ...lines,
    '',
    'Código para importar todos de uma vez:',
    packCode,
    '',
    'Para instalar: abra Addons → Instalar Addon por URL (ou cole o código na barra de busca).',
    'Download do Skull Cine: https://skull-cine-app.web.app',
  ].join('\n');
}
