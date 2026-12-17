export const SCRIPT_MEDIA_FIELDS = ['url', 'src', 'wallpaperUrl', 'avatarUrl', 'photoUrl', 'imageUrl', 'videoUrl', 'userAvatarUrl'] as const;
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

export function isBundledMedia(path: string) {
  return /^\/wallpapers\/[\w-]+\.(?:jpe?g|png|webp)$/i.test(path);
}
