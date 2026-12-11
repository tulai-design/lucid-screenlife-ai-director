import { EXPORT_FRAME_RATE, OFFLINE_STAGE_PATH, exportFrame, stageViewport, type ExportRequest } from '../director/stageApi';
import { parseDirectorScript } from '../director/parser';
import { resolveProjectAssets, SCRIPT_MEDIA_FIELDS } from '../director/projectAssets';
import { resolveStoryAssetUrl } from '../director/storyLoader';
import { EXPORT_SAMPLE_RATE } from '../director/offlineStageAudio';
import type { DirectorStep, ParsedDirectorStep } from '../director/types';
import type { ProjectAsset } from './projectStore';

const OFFLINE_APPS = new Set(['qq-chat', 'qq-main', 'notepad', '360-safe', 'meitu-kankan', 'meitu-xiuxiu']);
const REALTIME_OPERATIONS = new Set(['os.boot', 'os.shutdown', 'os.bsod', 'os.screensaver', 'qq.nudge']);
const FILE_WRITE_SECONDS = 1;

type FilePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;
const picker = () => (window as Window & { showSaveFilePicker?: FilePicker }).showSaveFilePicker;

export function browserMp4Supported() {
  const canvas = document.createElement('canvas');
  return isSecureContext && Boolean(picker()) && 'requestPaint' in canvas && typeof OffscreenCanvas === 'function'
    && typeof VideoEncoder === 'function' && typeof AudioEncoder === 'function' && 'drawElementImage' in CanvasRenderingContext2D.prototype;
}

export function browserScriptBlocker(steps: readonly ParsedDirectorStep[]) {
  function check(step: DirectorStep): string | undefined {
    if (REALTIME_OPERATIONS.has(step.op) || step.op === 'scene' && step.phase && step.phase !== 'desktop') return step.op;
    if ((step.op === 'os.open' || step.op === 'os.focus') && !OFFLINE_APPS.has(step.appId)) return step.appId === 'qq-music' ? 'QQ 音乐播放器' : step.appId;
    if (step.op === 'audio.sfx' && step.sound === 'qq-nudge' || step.op === 'qq.incoming' && step.nudge) return 'QQ 抖动音效';
    if ('target' in step && typeof step.target === 'string' && /qqmusic|qq-music/i.test(step.target)) return 'QQ 音乐在线播放';
    if (step.op === 'parallel') for (const child of step.steps) { const first = check(child); if (first) return first; }
  }
  for (const { step, line } of steps) {
    const unsupported = check(step);
    if (unsupported) return `第 ${line} 行使用了浏览器逐帧导出尚未支持的功能（${unsupported}）`;
  }
}

export function chooseBrowserMp4(title: string) {
  return picker()!.call(window, {
    suggestedName: `${title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 100) || 'Lucid'}.mp4`,
    types: [{ description: 'MP4 视频', accept: { 'video/mp4': ['.mp4'] } }],
  });
}

function stageFrame(width: number, height: number, signal: AbortSignal) {
  const frame = document.createElement('iframe');
  frame.src = OFFLINE_STAGE_PATH;
  frame.title = '浏览器 MP4 导出舞台';
  frame.inert = true;
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  Object.assign(frame.style, { position: 'fixed', left: '0', top: '0', width: `${width}px`, height: `${height}px`, zIndex: '-1', border: '0', pointerEvents: 'none' });
  signal.throwIfAborted();
  document.body.append(frame);
  return frame;
}

function preflightMedia(steps: ParsedDirectorStep[], baseUrl: string | null) {
  const audio = new Set<string>();
  const pictures = new Set<string>();
  function visit(value: unknown) {
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    for (const [key, child] of Object.entries(record)) {
      if (typeof child === 'string' && (SCRIPT_MEDIA_FIELDS as readonly string[]).includes(key)) {
        const resolved = resolveStoryAssetUrl(child, baseUrl);
        if (!resolved) continue;
        const url = new URL(resolved, location.origin);
        if (url.protocol !== 'data:' && url.origin !== location.origin) throw new Error('请先把外部图片和音频保存到本集素材库');
        (record.op === 'audio.play' ? audio : pictures).add(url.href);
        record[key] = url.href;
      } else if (typeof child === 'object') visit(child);
    }
  }
  for (const { step, line } of steps) {
    try { visit(step); }
    catch (error) { throw new Error(`第 ${line} 行：${error instanceof Error ? error.message : '无法读取素材'}`); }
  }
  return { audio: [...audio], pictures: [...pictures] };
}

export async function renderBrowserMp4(payload: ExportRequest, assets: ProjectAsset[], destination: FileSystemFileHandle, signal: AbortSignal, progress: (frames: number) => void) {
  const { CanvasSource, AudioBufferSource, Mp4OutputFormat, Output, Quality, StreamTarget, canEncodeVideo, canEncodeAudio } = await import('mediabunny');
  const links = new Map<string, string>();
  const dimensions = exportFrame(payload.preset, payload.resolution);
  const layout = stageViewport(payload.preset, payload.stageScale);
  const quality = new Quality({ bitrate: payload.quality === 'high' ? 18_000_000 : 8_000_000 });
  const audioQuality = new Quality({ bitrate: 192_000 });
  const supported = await Promise.all([
    canEncodeVideo('avc', { ...dimensions, quality, frameRate: EXPORT_FRAME_RATE }),
    canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: EXPORT_SAMPLE_RATE, quality: audioQuality }),
  ]);
  signal.throwIfAborted();
  if (supported.some(value => !value)) throw new Error('当前设备无法以所选分辨率编码 H.264/AAC，请换分辨率或浏览器');
  let frame: HTMLIFrameElement | undefined;
  let output: InstanceType<typeof Output> | undefined;
  let file: FileSystemWritableFileStream | undefined;
  try {
    for (const asset of assets) links.set(asset.id, URL.createObjectURL(asset.file));
    const script = resolveProjectAssets(payload.script, id => links.get(id));
    const parsed = parseDirectorScript(script);
    if (parsed.errors.length || !parsed.steps.length) throw new Error('本集需要有效的 JSONL 剧本');
    const blocker = browserScriptBlocker(parsed.steps);
    if (blocker) throw new Error(blocker);
    const media = preflightMedia(parsed.steps, payload.baseUrl);
    frame = stageFrame(layout.width, layout.height, signal);
    const deadline = performance.now() + 20_000;
    while (!frame.contentWindow?.__SIM_DIRECTOR__ || !frame.contentWindow?.__LUCID_OFFLINE_STAGE__) {
      signal.throwIfAborted();
      if (performance.now() > deadline) throw new Error('浏览器导出舞台启动超时');
      await new Promise(resolve => window.setTimeout(resolve, 30));
    }
    const stage = frame.contentWindow.__LUCID_OFFLINE_STAGE__;
    const director = frame.contentWindow.__SIM_DIRECTOR__;
    const abortStage = () => stage.stop();
    signal.addEventListener('abort', abortStage, { once: true });
    try {
      signal.throwIfAborted();
      await Promise.all([
        stage.prepare(dimensions.width, dimensions.height, media.audio),
        ...media.pictures.map(async url => {
          const image = new Image();
          image.src = url;
          try { await image.decode(); }
          catch { throw new Error(`舞台素材无法解码：${new URL(url).pathname.slice(0, 100)}`); }
        }),
      ]);
      signal.throwIfAborted();
      file = await destination.createWritable();
      const targetFile = file;
      // Let the muxer close its stream, while committing the user's file only after a complete export.
      const target = new StreamTarget(new WritableStream({ write: chunk => targetFile.write(chunk) }), { chunkSize: 1024 * 1024, chunked: true });
      output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target });
      const canvas = new OffscreenCanvas(dimensions.width, dimensions.height);
      const ctx = canvas.getContext('2d', { alpha: false })!;
      const video = new CanvasSource(canvas, { codec: 'avc', quality, latencyMode: 'quality', keyFrameInterval: 2 });
      const audio = new AudioBufferSource({ codec: 'aac', quality: audioQuality });
      output.addVideoTrack(video, { frameRate: EXPORT_FRAME_RATE });
      output.addAudioTrack(audio);
      await output.start();

      let result: Awaited<ReturnType<typeof director.run>> | undefined;
      let runError: unknown;
      const rows = Array<string>(parsed.steps[parsed.steps.length - 1].line).fill('');
      for (const { line, step } of parsed.steps) rows[line - 1] = JSON.stringify(step);
      void director.run(rows.join('\n'), { baseUrl: payload.baseUrl }).then(value => { result = value; }, error => { runError = error; });
      let encoded = 0;
      let audioCursor = 0;
      const addAudio = async () => {
        const end = Math.round(encoded * EXPORT_SAMPLE_RATE / EXPORT_FRAME_RATE);
        const mixed = await stage.mix(audioCursor, end);
        const pcm = new AudioBuffer({ length: mixed.length, sampleRate: mixed.sampleRate, numberOfChannels: 2 });
        for (let channel = 0; channel < 2; channel++) pcm.copyToChannel(mixed.getChannelData(channel), channel);
        await audio.add(pcm);
        audioCursor = end;
      };
      try {
        do {
          signal.throwIfAborted();
          await stage.draw(encoded);
          if (runError) throw runError;
          if (result && result.status !== 'completed') throw new Error(result.status === 'failed' ? `第 ${result.line} 行：${result.message}` : '舞台已停止');
          ctx.drawImage(stage.canvas, 0, 0, dimensions.width, dimensions.height);
          await video.add(encoded / EXPORT_FRAME_RATE, 1 / EXPORT_FRAME_RATE);
          if (++encoded % (FILE_WRITE_SECONDS * EXPORT_FRAME_RATE) === 0) { await addAudio(); progress(encoded); }
        } while (!result);
      } catch (error) {
        // Drain both tracks before discarding the uncommitted file. This also closes a muxer waiting for its first audio packet.
        if (encoded > 0) {
          try {
            if (audioCursor === 0) await audio.add(new AudioBuffer({ length: 1024, sampleRate: EXPORT_SAMPLE_RATE, numberOfChannels: 2 }));
            video.close();
            audio.close();
            await output.finalize();
          } catch { /* The original error still describes why no file was committed. */ }
        }
        throw error;
      }
      video.close();
      if (audioCursor < Math.round(encoded * EXPORT_SAMPLE_RATE / EXPORT_FRAME_RATE)) await addAudio();
      audio.close();
      signal.throwIfAborted();
      await output.finalize();
      signal.throwIfAborted();
      await file.close();
      file = undefined;
      return { frames: encoded, seconds: encoded / EXPORT_FRAME_RATE };
    } finally {
      signal.removeEventListener('abort', abortStage);
      stage.stop();
    }
  } finally {
    if (file) {
      await file.abort().catch(() => {});
      if (output?.state !== 'finalized') await output?.cancel().catch(() => {});
    }
    frame?.remove();
    for (const url of links.values()) URL.revokeObjectURL(url);
  }
}
