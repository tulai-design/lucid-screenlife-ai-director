export const PORTFOLIO_API = '/api/works';
export const PUBLISH_API = '/api/director/publish';
export const WORK_PATH = '/works';
export const PUBLICATION_ID = /^[a-zA-Z0-9][a-zA-Z0-9:-]{0,119}$/;

export const PUBLISH_LIMITS = { title: 120, description: 2000, genre: 40, coverBytes: 4 * 1024 * 1024 } as const;

export interface PublishedEpisode {
  id: string;
  number: number;
  title: string;
  description: string;
  coverUrl: string;
  videoUrl?: string;
  replayUrl?: string;
  updatedAt: number;
}

export interface PublishedWork {
  id: string;
  title: string;
  description: string;
  genre?: string;
  coverUrl: string;
  episodes: PublishedEpisode[];
  updatedAt: number;
}

export interface PublishEpisodeInput {
  projectId: string;
  episodeId: string;
  exportId: string;
  revision: number;
  projectTitle: string;
  projectDescription: string;
  episodeNumber: number;
  episodeTitle: string;
  episodeDescription: string;
  genre?: string;
  cover?: { type: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string };
}

export function workHref(id: string, episodeId?: string) {
  const url = `${WORK_PATH}/${encodeURIComponent(id)}`;
  return episodeId ? `${url}?${new URLSearchParams({ episode: episodeId })}` : url;
}
