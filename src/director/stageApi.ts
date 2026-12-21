import type { StageEvidence, EvidenceRunInput } from './stageEvidence';
import type { ProductionStageId, StageBinding } from '../stages/registry.ts';
import type { StageCheckIssue } from './stageCheckProtocol';
import { APP_NAME } from '../branding.ts';

export { SIMULATOR_PATH } from '../stages/registry.ts';
export const STUDIO_PATH = '/studio';
export const STUDIO_DEMO_PATH = '/demo';
export const STAGE_READY = `${APP_NAME}:ready`;
export const EXPORT_PATH = '/api/director/export';
export const EXPORT_REQUEST_HEADER = 'x-lucid-export-request';

export const FRAME_PRESETS = {
  '16:9': { width: 1920, height: 1080 },
  '16:10': { width: 1728, height: 1080 },
  '4:3': { width: 1440, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
} as const;

export type FramePreset = keyof typeof FRAME_PRESETS;
export const FRAME_RATIOS = Object.keys(FRAME_PRESETS) as FramePreset[];
export const DEFAULT_FRAME_PRESET: FramePreset = '16:9';

export const STAGE_SCALES = { normal: 1, large: 1.5 } as const;
export type StageScale = keyof typeof STAGE_SCALES;
export const STAGE_SCALE_LABELS: Record<StageScale, string> = { normal: '原比例', large: '内容放大 1.5×' };

export const EXPORT_RESOLUTIONS = { '1080p': 1, '1440p': 4 / 3 } as const;
export type ExportResolution = keyof typeof EXPORT_RESOLUTIONS;
export const EXPORT_QUALITY_LABELS = { standard: '标准画质', high: '高清文字' } as const;
export type ExportQuality = keyof typeof EXPORT_QUALITY_LABELS;
export const EXPORT_FRAME_RATE = 30;

export interface StageFraming {
  preset: FramePreset;
  stageScale?: StageScale;
}

export interface VideoExportOptions extends StageFraming {
  resolution: ExportResolution;
  quality?: ExportQuality;
}

export const DEFAULT_VIDEO_OPTIONS = { preset: DEFAULT_FRAME_PRESET, resolution: '1080p', stageScale: 'large', quality: 'high' } as const satisfies VideoExportOptions;

export function isFramePreset(value: unknown): value is FramePreset {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FRAME_PRESETS, value);
}

export function isExportResolution(value: unknown): value is ExportResolution {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EXPORT_RESOLUTIONS, value);
}

export function isStageScale(value: unknown): value is StageScale {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(STAGE_SCALES, value);
}

export function isExportQuality(value: unknown): value is ExportQuality {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EXPORT_QUALITY_LABELS, value);
}

export function isStageFraming(value: unknown): value is StageFraming {
  const framing = value as Partial<StageFraming> | null | undefined;
  return Boolean(framing && isFramePreset(framing.preset) && (framing.stageScale === undefined || isStageScale(framing.stageScale)));
}

export function sameStageFraming(first: StageFraming, second: StageFraming) {
  return first.preset === second.preset && (first.stageScale ?? 'normal') === (second.stageScale ?? 'normal');
}

export function isVideoExportOptions(value: unknown): value is VideoExportOptions {
  if (!isStageFraming(value)) return false;
  const { resolution, quality } = value as StageFraming & Partial<VideoExportOptions>;
  return !('format' in value) && isExportResolution(resolution) && (quality === undefined || isExportQuality(quality));
}

export function stageViewport(preset: FramePreset, scale: StageScale = 'normal') {
  const { width, height } = FRAME_PRESETS[preset];
  const ratio = STAGE_SCALES[scale];
  return { width: width / ratio, height: height / ratio };
}

export function exportFrame(preset: FramePreset, resolution: ExportResolution = '1080p') {
  const { width, height } = FRAME_PRESETS[preset];
  const scale = EXPORT_RESOLUTIONS[resolution];
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

function commonDivisor(width: number, height: number): number {
  return height === 0 ? width : commonDivisor(height, width % height);
}

export function exportGeometry({ preset, resolution = '1080p', stageScale, quality }: Omit<VideoExportOptions, 'resolution'> & { resolution?: ExportResolution }) {
  const layout = stageViewport(preset, stageScale);
  const output = exportFrame(preset, resolution);
  const captureFrameRate = resolution === '1440p' && quality === 'high' ? 45 : EXPORT_FRAME_RATE;
  const nominalSampling = resolution === '1440p' ? 5 / 4 : 4 / 3;
  const sampling = quality === 'high' ? nominalSampling * Math.sqrt(EXPORT_FRAME_RATE / captureFrameRate) : 1;
  // Round down in whole, even increments at the original aspect ratio for the recorder and H.264.
  const units = commonDivisor(output.width, output.height);
  const scale = Math.floor(units * sampling / 2) * 2 / units;
  const capture = { width: Math.round(output.width * scale), height: Math.round(output.height * scale) };
  const viewport = { ...layout, deviceScaleFactor: capture.width / layout.width };
  return { viewport, capture, output, captureFrameRate };
}

export type DirectorRunResult = (
  | { status: 'completed' | 'stopped' }
  | { status: 'failed'; line: number; message: string; diagnostic?: Pick<StageCheckIssue, 'code' | 'target'> }) & { evidence?: StageEvidence };

export type DirectorStatus = 'idle' | 'playing' | 'paused';

export interface StageProgress {
  beatStartMs?: number;
  elapsedMs?: number;
  durationMs?: number;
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
  startMs?: number;
  startPaused?: boolean;
  baseUrl?: string | null;
  throughLine?: number;
  validate?: boolean;
  evidence?: EvidenceRunInput;
}

// Browser and server encoders sample the same stage-owned timeline.
export const MIX_RATE = 48000;
export interface StageFrames {
  durationMs: number;
  draw(ms: number): Promise<Pick<StageProgress, 'stepIndex' | 'line' | 'totalSteps'>>;
  mix(startMs: number, endMs: number): Promise<AudioBuffer>;
  /** Base64 interleaved signed 16-bit stereo, [startMs, endMs). */
  audio(startMs: number, endMs: number): Promise<string>;
}

export interface DirectorStageApi {
  prepareFrames?(script: string): Promise<StageFrames>;
  /** Paint the initial composition before real-time recording, without advancing playback. */
  prepareRecording?(script: string): Promise<void>;
  readonly stageId: ProductionStageId;
  readonly engineVersion: string;
  readonly capabilityVersion: string;
  run(script: string, options?: StageRunOptions): Promise<DirectorRunResult>;
  playJsonl(script: string, baseUrl?: string | null): Promise<boolean>;
  playStory(storyId: string): Promise<boolean>;
  enableAudio?(): void;
  seek?(ms: number): void;
  pause(): void;
  resume(): void;
  stop(): void;
  getStatus(): DirectorStatus;
  subscribe(listener: (progress: StageProgress) => void): () => void;
  openStudio(visible: boolean): void;
}

/** Audio keeps the saved stage framing for the same preflight and revision checks. */
export type MediaExportOptions = VideoExportOptions & { format?: 'mp4' | 'wav'; coverage?: string };

export function exportMedia({ format }: Pick<MediaExportOptions, 'format'>) {
  return format === 'wav' ? { label: 'WAV', file: 'audio.wav', mime: 'audio/wav', extension: 'wav' }
    : { label: 'MP4', file: 'video.mp4', mime: 'video/mp4', extension: 'mp4' };
}

export interface ExportRequest extends Omit<MediaExportOptions, 'resolution'> {
  stageBinding: StageBinding;
  script: string;
  baseUrl: string | null;
  title: string;
  resolution?: ExportResolution;
  episode?: ExportEpisode;
}

export interface ExportEpisode { projectId: string; episodeId: string; revision: number }

export interface ExportJobState {
  format?: MediaExportOptions['format'];
  mix?: { completedMs: number; durationMs: number; coverage: string };
  id: string;
  title: string;
  status: 'preparing' | 'rendering' | 'encoding' | 'completed' | 'failed' | 'cancelled';
  stepIndex: number;
  totalSteps: number;
  line: number;
  message?: string;
  sizeBytes?: number;
  frames?: { completed: number; total: number; durationMs: number };
  episode?: ExportEpisode;
  expiresAt?: number;
  logs?: { message: string; line?: number }[];
}

declare global {
  interface Window {
    __SIM_DIRECTOR__?: DirectorStageApi;
    __LUCID_OFFLINE_STAGE__?: import('./offlineStage').OfflineStage;
  }
}
