import { productionStageFor } from '../stages/production.ts';
import { QC_RULES, QC_RULE_IDS, qcAssessmentSchema, minimumReadingMs, isLargeCameraMove, hasGeometricOcclusion, audioSyncPass, type QcAssessment } from './qcProtocol.ts';
import type { StageEvidence } from './stageEvidence.ts';

type Location = { sceneId: string; beatId: string | null; line: number };
type Rule = typeof QC_RULE_IDS[number];
const beat = (item: Location) => ({ sceneId: /^Scene [0-9]{2,4}$/.test(item.sceneId) ? item.sceneId : 'Scene 01', beatId: item.beatId && /^Beat [0-9]{2,4}$/.test(item.beatId) ? item.beatId : 'Beat 01' });

/** A full, silent run that supplies only per-step observations cannot improve by replaying it. */
export function manualPlaybackReview(evidence?: StageEvidence) {
  return evidence?.mode === 'playback' && evidence.coverage === 'full' && !evidence.observation &&
    evidence.limitations.includes('sampling_not_continuous') && evidence.limitations.includes('audio_not_observed');
}

/** Pure deterministic assessment: callers may not replace hard outcomes with model claims. */
export function quantitativeQc(evidence: StageEvidence): QcAssessment {
  const productionStage = productionStageFor(evidence.stageId);
  const rules: QcAssessment['rules'] = Object.fromEntries(QC_RULE_IDS.map(rule => [rule, { status: 'not_applicable', reason: '本次未出现该类行为' }])) as QcAssessment['rules'];
  const proofs: QcAssessment['evidence'] = [], issues: QcAssessment['issues'] = [];
  const ids: Record<Rule, string[]> = { reading: [], motion: [], occlusion: [], audio_sync: [] };
  let overflow = false;
  const proof = (rule: Rule, item: Location, start: number, end: number, description: string, basis?: QcAssessment['evidence'][number]['basis']) => {
    if (proofs.length >= 390) { overflow = true; return undefined; }
    const raw = evidence.sourceHash.slice(7, 15);
    const id = `${raw}-0000-8000-8000-${(proofs.length+1).toString(16).padStart(12,'0')}`;
    proofs.push({ id, beat: beat(item), lines: { start: item.line, end: item.line }, interval: { startMs: start, endMs: Math.max(start + 1, end) },
      basis: basis ?? (rule === 'audio_sync' ? 'playback_audio' : rule === 'occlusion' ? 'runtime_geometry' : 'playback_timeline'), description: description.slice(0,500) });
    ids[rule].push(id); return id;
  };
  const fail = (rule: Rule, item: Location, id: string | undefined, message: string, recommendation: string, minimumMs?: number) => {
    if (!id || issues.length >= 95) { overflow = true; return; }
    issues.push({ rule, severity: 'P1', beat: beat(item), lines: { start: item.line, end: item.line }, evidenceIds: [id], message, recommendation, ...(minimumMs !== undefined && { minimumMs }) });
  };
  const runtime = evidence.observation;
  const sampled = evidence.mode === 'playback' && runtime?.complete && runtime.maxSampleGapMs <= QC_RULES.maxSampleGapMs && evidence.coverage === 'full';
  const relevant = {
    reading: evidence.steps.some(productionStage.review.hasReading),
    motion: evidence.steps.some(step => step.cameraMotion || productionStage.review.hasCameraMotion(step.op) || step.beforeCamera.scale !== step.afterCamera.scale || step.beforeCamera.x !== step.afterCamera.x || step.beforeCamera.y !== step.afterCamera.y),
    occlusion: evidence.steps.some(step => step.declaredSubtitle?.text || step.subtitle.visible),
    audio_sync: evidence.steps.some(step => step.audioEvents.length || productionStage.review.hasInterfaceSound(step.op)),
  };
  const unavailable = (rule: Rule, reason: string) => { rules[rule] = { status: 'unavailable', reason }; };
  if (runtime && evidence.mode === 'playback') {
    type Reading = { location: Location; text: string; readThrough?: number; start: number; end: number; anchor: string; instanceId?: string; continuedFrom?: string; obscured: boolean; erasing: boolean };
    const unread = (entry: Reading) => entry.text.slice(entry.readThrough ?? 0).trim();
    const active = new Map<string, Reading>(), readings: Reading[] = [];
    const occlusions = new Map<string, QcAssessment['evidence'][number]>();
    for (const [sampleIndex, sample] of runtime.samples.entries()) {
      const seen = new Set<string>();
      for (const text of [...sample.texts, ...sample.subtitle ? [sample.subtitle] : []]) {
        const identity = JSON.stringify([text.anchor, text.instanceId]);
        seen.add(identity); relevant.reading = true;
        const prior = active.get(identity);
        if (prior && text.text.startsWith(prior.text) && prior.location.sceneId === sample.sceneId && prior.obscured === text.obscured && !prior.erasing) {
          if (text.text !== prior.text) {
            // An appended line in the same visible document does not erase a
            // complete reading of the previous lines. Never credit partial words.
            if (prior.instanceId && !prior.obscured && text.text.startsWith(prior.text + '\n') &&
                sample.atMs - prior.start - runtime.maxSampleGapMs * 2 >= minimumReadingMs(unread(prior))) {
              readings.push({ ...prior, end: sample.atMs });
              prior.readThrough = prior.text.length;
              prior.location = sample;
            }
            prior.start = sample.atMs;
          }
          prior.text = text.text; prior.end = sample.atMs;
        } else {
          const erasing = Boolean(prior && prior.text.startsWith(text.text) && prior.text !== text.text);
          if (prior) { prior.end = sample.atMs; if (!prior.erasing) readings.push(prior); }
          active.set(identity, { location: sample, text: text.text, start: sample.atMs, end: sample.atMs, anchor: text.anchor, instanceId: text.instanceId,
            continuedFrom: text.continuedFrom, obscured: text.obscured, erasing });
        }
      }
      for (const [anchor, prior] of active) if (!seen.has(anchor)) { prior.end = sample.atMs; if (!prior.erasing) readings.push(prior); active.delete(anchor); }
      if (sample.subtitle) {
        relevant.occlusion = true;
        const until = runtime.samples[sampleIndex + 1]?.atMs ?? runtime.durationMs;
        for (const target of sample.texts.filter(target => !target.obscured)) {
          if (until <= sample.atMs || !hasGeometricOcclusion(target.bounds, sample.subtitle.bounds)) continue;
          const key = `${sample.sceneId}/${sample.beatId}/${target.anchor}/${sample.subtitle.text}`;
          const prior = occlusions.get(key);
          if (prior && prior.interval.endMs === sample.atMs) { prior.interval.endMs = until; continue; }
          const id = proof('occlusion', sample, sample.atMs, until, `字幕与可见 ${target.anchor} 重叠，达到较小区域的 10%`);
          if (id) occlusions.set(key, proofs[proofs.length-1]);
          fail('occlusion', sample, id, '字幕遮挡正在显示的正文', '调整字幕安全区、画面布局或镜头，使两者在同一可见时段不重叠');
        }
      }
    }
    for (const entry of active.values()) { entry.end = runtime.durationMs; if (!entry.erasing) readings.push(entry); }
    // Sending an unchanged draft into a chat bubble continues its visible interval.
    const merged: Reading[] = [];
    for (const entry of readings.sort((a,b) => a.start-b.start)) {
      const prior = [...merged].reverse().find(item => item.text === entry.text && item.location.sceneId === entry.location.sceneId &&
        item.obscured === entry.obscured && (item.anchor === entry.anchor && item.instanceId === entry.instanceId && entry.start <= item.end ||
          entry.start === item.end && productionStage.review.continuesReading(item.anchor, entry.anchor, entry.continuedFrom)));
      if (prior) {
        prior.anchor = entry.anchor;
        prior.instanceId = entry.instanceId;
        prior.end = Math.max(prior.end, entry.end);
      } else merged.push({ ...entry });
    }
    // Panning away or covering a previously readable message does not erase
    // its evidence. Never add exposures across a gap, windows or scenes.
    const identity = (entry: Reading) => JSON.stringify([entry.location.sceneId, entry.anchor, entry.instanceId, entry.text]);
    const readInFull = new Set(merged.filter(entry => entry.instanceId && !entry.obscured &&
      entry.end - entry.start - runtime.maxSampleGapMs * 2 >= minimumReadingMs(unread(entry))).map(identity));
    for (const entry of merged) {
      if (entry.obscured) {
        if (!entry.instanceId || !readInFull.has(identity(entry))) unavailable('reading', '正文被遮挡或超出画幅，无法确认完整阅读时段');
        continue;
      }
      const remaining = unread(entry);
      const required = minimumReadingMs(remaining), observed = Math.max(0, entry.end-entry.start);
      const id = proof('reading', entry.location, entry.start, entry.end, `${entry.anchor}${entry.readThrough ? ' 新增行' : ''}「${remaining.slice(0,100)}」可见 ${observed} ms，规则要求 ${required} ms`);
      if (observed + runtime.maxSampleGapMs * 2 < required) fail('reading', entry.location, id, `阅读停留不足：${observed} / ${required} ms`, '延长文字实际可见时间，在切换画面或清除文字前留足阅读时间', required);
      else if (observed - runtime.maxSampleGapMs * 2 < required) unavailable('reading', '文字停留处于采样误差边界，请增加少量稳定停留后复验');
    }
    const diagonal = Math.hypot(runtime.viewport.width, runtime.viewport.height);
    const large = runtime.motions.filter(move => isLargeCameraMove(move.from.scale, move.to.scale, Math.hypot(move.to.x-move.from.x, move.to.y-move.from.y), diagonal));
    relevant.motion ||= runtime.motions.length > 0;
    for (let i=0;i<large.length;i++) {
      const move = large[i];
      const window = large.slice(i).filter(next => next.atMs-move.atMs < QC_RULES.motionWindowMs);
      const id = proof('motion', move, move.atMs, move.atMs + QC_RULES.motionWindowMs, `6 秒窗口内有 ${window.length} 次大幅变焦或跳转`);
      if (window.length > QC_RULES.maxLargeMoves) fail('motion', move, id, '六秒内大幅镜头运动超过两次', '减少或错开大幅变焦/跳转；保留关键镜头，增加稳定段');
    }
    if (runtime.motions.length && !large.length) proof('motion', runtime.motions[0], 0, runtime.durationMs, '未出现达到 1.25 倍变焦或半幅对角线距离的运动');
    if (relevant.occlusion && !ids.occlusion.length && runtime.samples.length) proof('occlusion', runtime.samples[0], 0, runtime.durationMs, '运行态采样中字幕与可见正文没有达到阈值的重叠');
    if (runtime.unobservedMedia) unavailable('audio_sync', '舞台存在未接入节点事件采样的媒体播放，无法确认音画同步');
    // Keep intentionally muted UI noises in the record. They have no audible
    // cue to align. Explicit cues and missing start events still need proof.
    const cues = runtime.sounds.filter(sound => !(sound.sceneMuted && !sound.running && sound.startMs === null &&
      sound.triggerId?.startsWith('ui:') && !evidence.steps.some(step => step.line === sound.line && step.audioEvents.length)));
    relevant.audio_sync = runtime.unobservedMedia || cues.length > 0 || evidence.steps.some(step => step.audioEvents.some(event => event.action !== 'stop'));
    for (const sound of cues) {
      relevant.audio_sync = true;
      const trigger = runtime.events.find(event => event.id === sound.triggerId && event.atMs === sound.triggerMs);
      if (!trigger && sound.running && sound.startMs !== null) {
        const id = proof('audio_sync', sound, sound.startMs, sound.startMs + 1, '音频节点已启动，但没有可核对的触发事件引用', 'playback_timeline');
        if (id && issues.length < 95) issues.push({ severity: 'P0', rule: 'capability', beat: beat(sound), lines: { start: sound.line, end: sound.line }, evidenceIds: [id], message: '显式音频缺少实际触发事件', recommendation: '在触发动作前标注 // Event 唯一编号，并为音频设置相同 triggerEventId；重新播放复验' });
      }
      if (!trigger || !sound.running || sound.startMs === null || sound.triggerMs === null || sound.startMs > runtime.durationMs) { unavailable('audio_sync', '音源未在本段内启动、音频上下文未运行或缺少触发事件，不能确认同步'); continue; }
      const id = proof('audio_sync', sound, Math.min(sound.triggerMs, sound.startMs), Math.max(sound.triggerMs, sound.startMs) + 1, `${sound.source} 触发 ${sound.triggerMs} ms，音频节点起音 ${sound.startMs} ms`);
      if (!audioSyncPass(sound.triggerMs, sound.startMs)) fail('audio_sync', sound, id, `起音与触发相差 ${sound.startMs-sound.triggerMs} ms`, '预载音源并对齐触发事件；不得提前起音，延迟不超过 300 ms');
    }
  }
  if (evidence.steps.some(step => ['camera.follow','camera.creep','camera.shake','parallel'].includes(step.op))) unavailable('motion', '持续运动或并行动作尚未形成可归并的完整镜头事件，不能按单步目标位置宣称通过');
  for (const rule of QC_RULE_IDS) {
    const failed = issues.some(issue => issue.rule === rule);
    if (failed) rules[rule] = { status: 'fail', evidenceIds: [...new Set(issues.filter(issue => issue.rule === rule).flatMap(issue => issue.evidenceIds))].slice(0,100) };
    else if (relevant[rule] && (!sampled || !ids[rule].length || overflow)) {
      const manual = rule === 'audio_sync' ? '本次为静音回放，未测实际声音输出。请人工试听配音、音效和同步。'
        : '已完成回放，当前舞台只记录离散画面。请人工核对阅读停留、运动和遮挡。';
      unavailable(rule, manualPlaybackReview(evidence) ? manual : '缺少完整真实播放采样或采样间隔/体积超限，请播放审片后复验');
    }
    else if (ids[rule].length && rules[rule].status !== 'unavailable') rules[rule] = { status: 'pass', evidenceIds: ids[rule].slice(0,100) };
  }
  return qcAssessmentSchema.parse({ ruleVersion: QC_RULES.version, verdict: issues.length || Object.values(rules).some(rule => rule.status === 'unavailable' || rule.status === 'fail') ? 'REVISE' : 'PASS', rules, evidence: proofs, issues, preserve: [] });
}
