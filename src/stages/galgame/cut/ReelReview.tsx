import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { compileTimeline } from '../engine/timeline';
import type { Work } from '../work';
import { CutPlayer, type Edition } from './CutPlayer';

function measure(url: string, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    const media = new Audio();
    const finish = () => {
      const ms = Math.ceil(media.duration * 1000);
      media.onloadedmetadata = media.onerror = null;
      signal.removeEventListener('abort', finish);
      media.removeAttribute('src');
      media.load();
      if (Number.isSafeInteger(ms) && ms > 0) resolve(ms);
      else reject(new Error('无法读取配音时长，请检查音频文件'));
    };
    signal.addEventListener('abort', finish, { once: true });
    media.onloadedmetadata = media.onerror = finish;
    media.preload = 'metadata';
    media.src = url;
  });
}

async function loadEditions({ story, url }: Work, timingUrl: string, signal: AbortSignal) {
  const response = await fetch(timingUrl, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error('无法读取剪辑时长表');
  const timing = await response.json();
  const voices = new Map<string, number>();
  for (const step of story.steps) {
    if (step.op !== 'say' || !step.voice) continue;
    signal.throwIfAborted();
    const hash = story.manifest.assets[step.voice].sha256;
    if (!voices.has(hash)) voices.set(hash, await measure(url(step.voice), signal));
  }
  // The sample's editing decision lives outside the reusable player and the story VM.
  const original = await compileTimeline(story, timing, voices);
  const ask = 'reel.ask';
  const held = await compileTimeline(story, { ...timing, [ask]: { ...timing[ask], holdMs: 500 } }, voices);
  return [{ label: 'V1 原版', cut: original }, { label: 'V2 停顿 +0.5s', cut: held }];
}

export default function ReelReview({ story, url, timingUrl, onBack }: Pick<Work, 'story' | 'url'> & {
  timingUrl: string; onBack: () => void;
}) {
  const work = useMemo(() => ({ story, url }), [story, url]);
  const [editions, setEditions] = useState<Edition[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    const request = new AbortController();
    // Warm this short's five pictures before the first cut, including the alternate expression.
    for (const [id, asset] of Object.entries(story.manifest.assets)) {
      if (asset.type !== 'image') continue;
      const image = new Image();
      image.src = url(id);
      void image.decode().catch(() => {}); // Scene handles failed art when displayed.
    }
    loadEditions(work, timingUrl, request.signal).then(result => {
      if (!request.signal.aborted) setEditions(result);
    }).catch(reason => { if (!request.signal.aborted) setError(reason.message); });
    return () => request.abort();
  }, [work, story, url, timingUrl]);
  if (!editions) return <main className="vn vn-loading"><Button className="vn-back" onClick={onBack}>返回鉴赏</Button>
    <p role="status">{error || '正在准备剪辑…'}</p></main>;
  return <CutPlayer work={work} editions={editions} poster={story.manifest.actors.xia?.expressions.quiet} onBack={onBack} />;
}
