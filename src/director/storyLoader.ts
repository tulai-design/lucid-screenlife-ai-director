import { BUNDLED_STORY_STAGE, productionManifest, type ProductionStageId } from '../stages/registry.ts';

export interface StoryProjectManifest {
  stageId: ProductionStageId;
  id: string;
  title: string;
  description: string;
  scriptFile: string;
  baseUrl: string; // e.g. "/stories/demo-2010-summer/"
  folderPath: string; // e.g. "public/stories/demo-2010-summer/"
  author?: string;
  tags?: string[];
  assets?: string[];
}

export interface LoadedStoryProject extends StoryProjectManifest {
  script: string;
}

/**
 * Resolves a story-local asset path (e.g. "./assets/avatar-me.png" or "assets/bgm.mp3")
 * against the active story project's baseUrl (e.g. "/stories/demo-2010-summer/").
 * Absolute URLs ("/...", "http://...", "https://...", "data:", "blob:") are passed through untouched.
 */
export function resolveStoryAssetUrl(src: string | undefined | null, baseUrl: string | null | undefined): string | undefined {
  if (!src) return undefined;
  const trimmed = src.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (!baseUrl) return trimmed;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedRel = trimmed.replace(/^\.\//, '');
  return `${normalizedBase}${normalizedRel}`;
}

interface RawRegistryIndex {
  stories?: Array<string | { id: string }>;
}

interface RawStoryMeta {
  stageId?: string;
  id?: string;
  title?: string;
  description?: string;
  script?: string;
  author?: string;
  tags?: string[];
  assets?: string[];
}

/**
 * Loads the list of story project folders registered in public/stories/index.json.
 * Uses cache-busting so editing files on disk in the repo reflects immediately on reload.
 */
export async function loadStoryRegistry(): Promise<StoryProjectManifest[]> {
  const bust = Date.now();
  try {
    const res = await fetch(`/stories/index.json?t=${bust}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as RawRegistryIndex;
    const entries = Array.isArray(data.stories) ? data.stories : [];
    const ids = entries
      .map((item) => (typeof item === 'string' ? item : item?.id))
      .filter((id): id is string => Boolean(id && typeof id === 'string'));

    const manifests = await Promise.all(
      ids.map(async (id): Promise<StoryProjectManifest | null> => {
        const baseUrl = `/stories/${id}/`;
        try {
          const metaRes = await fetch(`${baseUrl}story.json?t=${bust}`, { cache: 'no-store' });
          if (!metaRes.ok) {
            return {
              id,
              stageId: BUNDLED_STORY_STAGE.id,
              title: id,
              description: '',
              scriptFile: 'story.jsonl',
              baseUrl,
              folderPath: `public/stories/${id}/`,
            };
          }
          const meta = (await metaRes.json()) as RawStoryMeta;
          return {
            stageId: productionManifest(meta.stageId ?? BUNDLED_STORY_STAGE.id).id,
            id: meta.id || id,
            title: meta.title || id,
            description: meta.description || '',
            scriptFile: meta.script || 'story.jsonl',
            baseUrl,
            folderPath: `public/stories/${id}/`,
            author: meta.author,
            tags: meta.tags,
            assets: meta.assets,
          };
        } catch {
          return null;
        }
      })
    );

    return manifests.filter((m): m is StoryProjectManifest => m !== null);
  } catch {
    return [];
  }
}

/**
 * Loads a single story project folder (metadata + story.jsonl script text) by folder id.
 */
export async function loadStoryProject(id: string): Promise<LoadedStoryProject | null> {
  const bust = Date.now();
  const baseUrl = `/stories/${id}/`;
  try {
    let meta: RawStoryMeta = {};
    const metaRes = await fetch(`${baseUrl}story.json?t=${bust}`, { cache: 'no-store' });
    if (metaRes.ok) {
      meta = (await metaRes.json()) as RawStoryMeta;
    }
    const scriptFile = meta.script || 'story.jsonl';
    const scriptRes = await fetch(`${baseUrl}${scriptFile}?t=${bust}`, { cache: 'no-store' });
    if (!scriptRes.ok) return null;
    const script = await scriptRes.text();
    return {
      stageId: productionManifest(meta.stageId ?? BUNDLED_STORY_STAGE.id).id,
      id: meta.id || id,
      title: meta.title || id,
      description: meta.description || '',
      scriptFile,
      baseUrl,
      folderPath: `public/stories/${id}/`,
      author: meta.author,
      tags: meta.tags,
      assets: meta.assets,
      script,
    };
  } catch {
    return null;
  }
}
