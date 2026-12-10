import type { DirectorStatus } from './types';
import type { StageCheckIssue } from './stageCheckProtocol';

export const STAGE_PATH = '/stage';
export const STUDIO_PATH = '/studio';
export const STAGE_READY = 'screenlife-ai-director:ready';
export const EXPORT_PATH = '/api/director/export';

export const FRAME_PRESETS = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
} as const;

export type FramePreset = keyof typeof FRAME_PRESETS;

export const EXPORT_RESOLUTIONS = { '1080p': 1, '1440p': 4 / 3 } as const;
export type ExportResolution = keyof typeof EXPORT_RESOLUTIONS;

export interface VideoExportOptions {
  preset: FramePreset;
  resolution: ExportResolution;
}

export function isVideoExportOptions(value: unknown): value is VideoExportOptions {
  const options = value as Partial<VideoExportOptions> | undefined;
  return Boolean(options && (options.preset === '16:9' || options.preset === '9:16') &&
    (options.resolution === '1080p' || options.resolution === '1440p'));
}

export function exportFrame(preset: FramePreset, resolution: ExportResolution = '1080p') {
  const { width, height } = FRAME_PRESETS[preset];
  const deviceScaleFactor = EXPORT_RESOLUTIONS[resolution];
  return {
    width: Math.round(width * deviceScaleFactor),
    height: Math.round(height * deviceScaleFactor),
    deviceScaleFactor,
  };
}

export type DirectorRunResult =
  | { status: 'completed' | 'stopped' }
  | { status: 'failed'; line: number; message: string; diagnostic?: Pick<StageCheckIssue, 'code' | 'target'> };

export interface StageProgress {
  status: DirectorStatus;
  stepIndex: number;
  totalSteps: number;
  line: number;
  logs: ReadonlyArray<{ line: number; message: string }>;
}

export const INITIAL_STAGE_PROGRESS: StageProgress = {
  status: 'idle', stepIndex: -1, totalSteps: 0, line: 0, logs: [],
};

export interface StageRunOptions {
  baseUrl?: string | null;
  throughLine?: number;
  validate?: boolean;
}

export interface DirectorStageApi {
  run(script: string, options?: StageRunOptions): Promise<DirectorRunResult>;
  playJsonl(script: string, baseUrl?: string | null): Promise<boolean>;
  playStory(storyId: string): Promise<boolean>;
  pause(): void;
  resume(): void;
  stop(): void;
  getStatus(): DirectorStatus;
  subscribe(listener: (progress: StageProgress) => void): () => void;
  openStudio(visible: boolean): void;
}

export interface ExportRequest {
  script: string;
  baseUrl: string | null;
  title: string;
  preset: FramePreset;
  resolution?: ExportResolution;
}

export interface ExportJobState {
  id: string;
  title: string;
  status: 'preparing' | 'rendering' | 'encoding' | 'completed' | 'failed' | 'cancelled';
  stepIndex: number;
  totalSteps: number;
  line: number;
  message?: string;
  sizeBytes?: number;
  expiresAt?: number;
  logs?: { message: string; line?: number }[];
}

declare global {
  interface Window {
    __SIM_DIRECTOR__?: DirectorStageApi;
  }
}
