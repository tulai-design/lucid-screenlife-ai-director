import type { StageBinding } from '../stages/registry.ts';
import type { StageFraming } from '../director/stageApi';
import type { PublicationTitleFont } from './publicationArtwork';

export const PORTFOLIO_API = '/api/works';
export const PUBLISH_API = '/api/director/publish';
export const WORK_PATH = '/works';
export const REPLAY_PATH = '/replay';
export const REPLAY_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
export const PUBLICATION_ID = /^[a-zA-Z0-9][a-zA-Z0-9:-]{0,119}$/;

export const PUBLISH_LIMITS = { title: 120, description: 2000, genre: 40, coverBytes: 4 * 1024 * 1024 } as const;

export interface PublishedEpisode {
  id: string;
  number: number;
  title: string;
  description: string;
  coverUrl: string;
  titleImageUrl?: string;
  titleFont?: PublicationTitleFont;
  videoUrl?: string;
  replayUrl?: string;
  replayId?: string;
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
  stageBinding: StageBinding;
  projectId: string;
  episodeId: string;
  script: string;
  baseUrl: string | null;
  framing: StageFraming;
  projectTitle: string;
  projectDescription: string;
  episodeNumber: number;
  episodeTitle: string;
  episodeDescription: string;
  genre?: string;
  cover?: PublicationImage | null;
  titleImage?: PublicationImage | null;
  titleFont?: PublicationTitleFont;
}

export interface PublicationImage {
  type: 'image/jpeg' | 'image/png' | 'image/webp';
  base64: string;
}

export interface PublishedReplay {
  stageBinding: StageBinding;
  script: string;
  framing: StageFraming;
}

export function workHref(id: string, episodeId?: string) {
  const url = `${WORK_PATH}/${encodeURIComponent(id)}`;
  return episodeId ? `${url}?${new URLSearchParams({ episode: episodeId })}` : url;
}
