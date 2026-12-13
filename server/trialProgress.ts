import { canonicalJson } from '../src/director/productionContract.ts';
import type { ToolCall } from './chatCompletion.ts';
import type { StageCheckReport } from '../src/director/stageCheckProtocol.ts';

/** Only compare consecutive failed full candidates within one assignment. */
export class TrialProgress {
  private last = '';
  private repeats = 0;

  observe(report: StageCheckReport) {
    const key = report.status === 'failed' && report.issues.length ? JSON.stringify(report.issues.map(item =>
      JSON.stringify([item.code, item.target, item.message.replace(/第\s*\d+\s*行/g, '该行')])).sort()) : '';
    this.repeats = key && key === this.last ? this.repeats + 1 : 1;
    this.last = key;
    if (this.repeats < 2) return;
    if (this.repeats === 2) return { stalled: false, note: '连续两次全稿试跑问题相同。先核对所有失败项与所需素材，无法解决时请说明缺口并交回导演。' };
    return { stalled: true, note: `连续三次全稿试跑未解决同一组问题，已暂停重复试跑。${report.issues[0].message}`.slice(0, 500) };
  }
}

/** Stop only identical failed submissions. Changing a field or completing a tool resets the streak. */
export class SubmissionProgress {
  private last = '';
  private repeats = 0;

  observe(calls: ToolCall[], results: { error?: string }[]) {
    const signatures = calls.map(({ function: call }, index) => {
      const error = results[index]?.error;
      if (!error || !['save_storyboard', 'save_audio_cue', 'generate_speech'].includes(call.name)) return;
      let args = call.arguments;
      try {
        const input = JSON.parse(args);
        // Models often mint a new request ID for an otherwise unchanged storyboard or cue sheet.
        if (call.name !== 'generate_speech' && input && typeof input === 'object') delete input.idempotencyKey;
        args = canonicalJson(input);
      } catch { /* Compare malformed input as submitted. */ }
      return JSON.stringify([call.name, args, error]);
    });
    const key = signatures.length && signatures.every(Boolean) ? JSON.stringify(signatures.sort()) : '';
    this.repeats = key && key === this.last ? this.repeats + 1 : 1;
    this.last = key;
    if (this.repeats >= 3) return `连续三次提交了相同的参数，已停止重试。${results[0].error}`.slice(0, 500);
  }
}
