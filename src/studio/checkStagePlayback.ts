import { quantitativeQc } from '../director/quantitativeQc';
import { hashContract } from '../director/productionContract';
import { candidateBeat, evidenceLayout, stageStepLocation } from '../director/stageEvidence';
import type { ProductionArtifact } from '../director/artifactProtocol';
import { parseDirectorScript } from '../director/parser';
import { ASSET_ID, SCRIPT_MEDIA_FIELDS } from '../director/projectAssets';
import { resolveStoryAssetUrl } from '../director/storyLoader';
import { stageViewport, type StageFraming } from '../director/stageApi';
import {
  stageCheckTimeout, isStageCheckReport, STAGE_CHECK_FRAME, STAGE_CHECK_MAX_ISSUES, STAGE_CHECK_MESSAGE,
  type StageCheckIssue, type StageCheckReport, type StageCheckRequest,
} from '../director/stageCheckProtocol';
import type { ProjectAsset } from './projectStore';

function parseMedia(step: unknown, callback: (record: Record<string, unknown>, key: string, ref: string) => void, depth = 0) {
  if (!step || typeof step !== 'object' || depth > 24) return;
  if (Array.isArray(step)) {
    for (const child of step) parseMedia(child, callback, depth + 1);
    return;
  }
  const record = step as Record<string, unknown>;
  // A simulated browser address is navigation, never an image to fetch.
  if (record.op === 'os.open' && record.appId === 'ie6') {
    const url = (record.payload as { url?: unknown } | undefined)?.url;
    if (typeof url === 'string' && url.trim()) callback(record, 'payload.url', url);
    return;
  }
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'string' && (SCRIPT_MEDIA_FIELDS as readonly string[]).includes(key) && value.trim()) {
      callback(record, key, value.trim());
    } else if (typeof value === 'object') parseMedia(value, callback, depth + 1);
  }
}

function unavailable(message: string, code: 'stage' | 'timeout' = 'stage'): StageCheckReport {
  return { status: 'unavailable', checkedSteps: 0, issues: [{ line: 0, code, message }] };
}

export interface StageCheckSurface {
  dock: HTMLElement;
  controls: HTMLDivElement;
  viewport: HTMLDivElement;
  frame: HTMLIFrameElement;
  width: number;
  height: number;
}

function runFrame(check: StageCheckRequest, { preset, stageScale, onSurface }: CheckContext, signal: AbortSignal) {
  return new Promise<StageCheckReport>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const frame = document.createElement('iframe');
    const { width, height } = stageViewport(preset, stageScale);
    frame.title = '场次试跑舞台';
    frame.className = 'studio-stage-check-frame';
    frame.width = String(width);
    frame.height = String(height);
    frame.tabIndex = -1;
    frame.allow = 'autoplay';
    frame.inert = true;
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    const dock = document.createElement('aside');
    dock.className = 'studio-stage-check-dock';
    const controls = document.createElement('div');
    const viewport = document.createElement('div');
    viewport.className = 'studio-stage-check-viewport';
    viewport.append(frame);
    dock.append(controls, viewport);

    let started = false;
    function cleanup() {
      window.removeEventListener('message', onMessage);
      signal.removeEventListener('abort', onAbort);
      dock.remove();
      onSurface?.(null);
    }
    function onAbort() { cleanup(); reject(signal.reason); }
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.contentWindow || event.origin !== location.origin || event.data?.channel !== STAGE_CHECK_MESSAGE) return;
      const { type, checkId, report } = event.data;
      if (type === 'ready' && !started) {
        started = true;
        frame.contentWindow?.postMessage({ channel: STAGE_CHECK_MESSAGE, type: 'run', check }, location.origin);
      } else if (type === 'report' && checkId === check.checkId && isStageCheckReport(report)) {
        cleanup();
        resolve(report);
      }
    }
    signal.addEventListener('abort', onAbort, { once: true });
    window.addEventListener('message', onMessage);
    frame.src = STAGE_CHECK_FRAME;
    document.body.append(dock);
    onSurface?.({ dock, controls, viewport, frame, width, height });
  });
}

interface CheckContext extends StageFraming {
  baseUrl: string | null;
  library: Map<string, ProjectAsset>;
  manuscript?: Extract<ProductionArtifact, { kind: 'manuscript' }>['body'];
  onSurface?(surface: StageCheckSurface | null): void;
}

export async function checkStagePlayback(check: StageCheckRequest, context: CheckContext, signal: AbortSignal): Promise<StageCheckReport> {
  const lifetime = AbortSignal.any([signal, AbortSignal.timeout(stageCheckTimeout(check.mode))]);
  const objectUrls = new Map<string, string>();
  const issues: StageCheckIssue[] = [];
  const parsed = parseDirectorScript(check.script);
  const steps = parsed.steps.filter(step => step.line <= (check.throughLine ?? Infinity));
  const errors = parsed.errors.filter(error => error.line <= (check.throughLine ?? Infinity));
  const urlChecks = new Map<string, { line: number; ref: string; relative: string; kind: string }>();

  function issue(line: number, ref: string, message: string) {
    if (issues.length < STAGE_CHECK_MAX_ISSUES) issues.push({ line, code: 'asset', target: ref.slice(0, 250), message: message.slice(0, 500) });
  }
  function failed(list: StageCheckIssue[]): StageCheckReport {
    list.sort((a, b) => a.line - b.line);
    return { status: 'failed', checkedSteps: 0, throughLine: check.throughLine, failedAtLine: list[0].line, issues: list.slice(0, STAGE_CHECK_MAX_ISSUES) };
  }

  if (errors.length) return failed(errors.map(error => ({ ...error, code: 'syntax', message: error.message.slice(0, 500) })));
  if (!steps.length) return failed([{ line: 0, code: 'syntax', message: '没有可试跑的剧本步骤' }]);
  const layout = evidenceLayout(check.script, parsed.steps);
  if (context.manuscript?.scenes.length) {
    const known = new Set(context.manuscript.scenes.flatMap(scene => scene.beats.map(beat => `${scene.id} / ${beat.id}`)));
    const missing = new Set<string>();
    for (const { line } of steps) {
      const { sceneId, beatId } = candidateBeat(stageStepLocation(layout, line));
      const target = `${sceneId} / ${beatId}`;
      if (known.has(target) || missing.has(target)) continue;
      missing.add(target);
      issues.push({ line, code: 'line_map', target, message: `${target} 不在已确认原稿中。请按定稿编号标注候选 JSONL 的 Scene/Beat。` });
      if (issues.length >= STAGE_CHECK_MAX_ISSUES) break;
    }
    if (issues.length) return failed(issues);
  }
  try {
    const lines = check.script.trimStart().startsWith('[') ? Array.from({ length: steps.length }, () => '') : check.script.split(/\r?\n/);
    for (const { line, step } of steps) {
      parseMedia(step, (record, key, ref) => {
        if (key === 'payload.url') {
          issues.push({ code: 'stage', line, target: 'ie.search', message: '舞台只提供模拟搜索，无法访问真实地图或外部网页。请省略 payload.url，从首页向 ie.search 输入关键词，再点击 ie.search.submit。' });
          return;
        }
        const kind = record.op === 'audio.play' ? 'audio' : record.op === 'video.play' ? 'video' : 'image';
        if (ref.startsWith('asset:')) {
          const id = ref.slice(6);
          const asset = ASSET_ID.test(id) && context.library.get(id);
          if (!asset) { issue(line, ref, '浏览器项目库缺少此素材'); return; }
          if (!asset.file.type.startsWith(kind + '/')) { issue(line, ref, `此处需要 ${kind} 素材，实际为 ${asset.file.type || '未知类型'}`); return; }
          let url = objectUrls.get(id);
          if (!url) {
            url = URL.createObjectURL(asset.file);
            objectUrls.set(id, url);
          }
          record[key] = url;
          return;
        }
        const base = context.baseUrl ?? '/';
        const resolved = resolveStoryAssetUrl(ref, base);
        let url: URL | undefined;
        try { if (resolved) url = new URL(resolved, location.origin); } catch { /* Invalid location. */ }
        if (!url || url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || /^\/api(?:\/|$)/i.test(url.pathname)) {
          issue(line, ref, '试跑只读取同站舞台素材和当前项目的本地文件');
          return;
        }
        const relative = url.pathname + url.search;
        const identity = `${kind}:${relative}`;
        if (!urlChecks.has(identity)) urlChecks.set(identity, { line, ref, relative, kind });
        record[key] = relative;
      });
      lines[line - 1] = JSON.stringify(step);
      if (issues.length >= STAGE_CHECK_MAX_ISSUES) break;
    }
    if (issues.length) return failed(issues);
    const media = [...urlChecks.values()];
    for (let offset = 0; offset < media.length; offset += 8) {
      const checks = await Promise.all(media.slice(offset, offset + 8).map(async source => {
        const response = await fetch(source.relative, { method: 'HEAD', mode: 'same-origin', credentials: 'omit', redirect: 'error', signal: lifetime }).catch(() => undefined);
        lifetime.throwIfAborted();
        return { ...source, exists: Boolean(response?.ok && response.headers.get('content-type')?.toLowerCase().startsWith(source.kind + '/')) };
      }));
      for (const { line, ref, kind, exists } of checks) if (!exists) issue(line, ref, `舞台地址没有返回所需的 ${kind} 素材`);
      if (issues.length >= STAGE_CHECK_MAX_ISSUES) break;
    }
    if (issues.length) return failed(issues);
    const throughLine = steps.at(-1)?.line;
    const sourceHash = await hashContract(check.script);
    const capture = { sourceHash, framing: { preset: context.preset, stageScale: context.stageScale ?? 'normal' }, totalSteps: parsed.steps.length,
      coverage: (steps.length === parsed.steps.length ? 'full' : 'partial') as 'full' | 'partial',
      ...layout,
    };
    const report = await runFrame({ ...check, throughLine, capture, script: lines.slice(0, throughLine).join('\n') }, context, lifetime);
    // Blob URLs exist only inside this trial; store durable asset references instead.
    const refs = new Map([...objectUrls].map(([id, url]) => [url, `asset:${id}`]));
    if (report.evidence) {
      for (const scene of report.evidence.sceneStates) {
        scene.world.wallpaperRef = refs.get(scene.world.wallpaperRef) ?? scene.world.wallpaperRef;
        for (const track of scene.audioTracks) track.sourceRef = refs.get(track.sourceRef) ?? track.sourceRef;
      }
      for (const sound of report.evidence.observation?.sounds ?? []) sound.source = refs.get(sound.source) ?? sound.source;
      for (const step of report.evidence.steps) for (const audio of step.audioEvents) audio.sourceRef = refs.get(audio.sourceRef) ?? audio.sourceRef;
    }
    if (check.purpose !== 'probe' && report.evidence) { report.audit = quantitativeQc(report.evidence); report.auditHash = await hashContract(report.audit); }
    return report;
  } catch (error) {
    signal.throwIfAborted();
    if (lifetime.aborted) {
      const message = document.hidden ? '浏览器在后台暂停了试跑，请回到导演台后重试' : '舞台试跑超时，请缩小检查范围后重试';
      return unavailable(message, 'timeout');
    }
    return unavailable(error instanceof Error ? error.message.slice(0, 500) : '无法准备浏览器舞台');
  } finally {
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  }
}
