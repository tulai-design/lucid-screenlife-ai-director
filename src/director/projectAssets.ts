export const ASSET_TYPES = [
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif',
  'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4', 'audio/flac',
  'video/mp4',
] as const;

export const MAX_PROJECT_ASSET_BYTES = 25 * 1024 * 1024;
export const MAX_RENDER_ASSET_BYTES = 96 * 1024 * 1024;
export const ASSET_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export const SCRIPT_MEDIA_FIELDS = ['url', 'src', 'wallpaperUrl', 'avatarUrl', 'photoUrl', 'imageUrl', 'userAvatarUrl'] as const;
const reference = new RegExp(`("(?:${SCRIPT_MEDIA_FIELDS.join('|')})"\\s*:\\s*)"asset:([0-9a-f-]{36})"`, 'g');
const isComment = (line: string) => /^\s*(?:\/\/|#)/.test(line);

export function referencedAssets(script: string): string[] {
  const ids = new Set<string>();
  for (const line of script.split('\n')) {
    if (!isComment(line)) for (const [, , id] of line.matchAll(reference)) ids.add(id);
  }
  return [...ids];
}

export function resolveProjectAssets(script: string, urlFor: (id: string) => string | undefined): string {
  return script.split('\n').map(line => isComment(line) ? line : line.replace(reference, (_original, prefix: string, id: string) => {
    const url = urlFor(id);
    if (!url) throw new Error(`找不到剧本引用的本地素材 ${id}`);
    return `${prefix}${JSON.stringify(url)}`;
  })).join('\n');
}

export function isSupportedAsset(type: string): boolean {
  return (ASSET_TYPES as readonly string[]).includes(type);
}

const BUNDLED_ASSET_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac',
  mp4: 'video/mp4',
};

export function bundledAssetType(path: string) {
  if (!/^\.\/assets\/[\p{L}\p{N}_. ()-]+(?:\/[\p{L}\p{N}_. ()-]+)*$/u.test(path) ||
      path.slice(2).split('/').some(part => part === '.' || part === '..')) return;
  return BUNDLED_ASSET_TYPES[path.split('.').pop()?.toLowerCase() ?? ''];
}
