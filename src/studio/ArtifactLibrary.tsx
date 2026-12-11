import { useEffect, useState } from 'react';
import { Layers, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { ARTIFACT_LABELS, manuscriptMarkdown } from '../director/artifactValidation';
import type { ArtifactRef, ProductionArtifact } from '../director/artifactProtocol';
import { ARTIFACTS_CHANGED, inspectArtifact, listArtifacts, type ArtifactListing } from './artifactStore';
import MessageMarkdown from './MessageMarkdown';

function ArtifactDocument({ artifact }: { artifact: ProductionArtifact }) {
  if (artifact.kind === 'manuscript') return <MessageMarkdown text={manuscriptMarkdown(artifact.body)} />;
  if (artifact.kind === 'script_candidate') return <pre>{artifact.body.script}</pre>;
  if (artifact.kind === 'storyboard') return <>{artifact.body.scenes.map(scene => <section key={scene.sceneId}>
    <h3>{scene.sceneId}</h3>
    <div className="studio-artifact-layout">{scene.initialLayout.windows.map(window => <div key={window.instanceId}><strong>{window.appId}</strong><span>{window.bounds.width} × {window.bounds.height} · {window.focused ? '焦点窗口' : `层级 ${window.zIndex}`}</span></div>)}</div>
    {scene.beats.map(beat => <article key={beat.beatId}><h4>{beat.beatId}</h4><dl>
      <dt>镜头</dt><dd>{beat.camera.focus} · {beat.camera.scale}× · {beat.camera.durationMs} ms</dd>
      <dt>鼠标</dt><dd>{beat.cursor}</dd><dt>复位</dt><dd>{beat.camera.resetAt}</dd>
      <dt>字幕</dt><dd>{beat.subtitlePolicy === 'none' ? '无字幕' : `${beat.subtitleRegions.length} 个安全区域`}</dd>
      {beat.assets.length > 0 && <><dt>配图</dt><dd>{beat.assets.length} 项</dd></>}
    </dl></article>)}
  </section>)}</>;
  if (artifact.kind === 'audio_cue') return <>{artifact.body.cues.map(cue => <article key={cue.id}><h3>{cue.beat.sceneId} · {cue.beat.beatId}</h3><p>{cue.intent}</p><dl>
    <dt>音轨</dt><dd>{cue.trackId} · {cue.source.kind === 'builtin' ? cue.source.soundId : '项目音频'}</dd>
    <dt>触发</dt><dd>{cue.triggerEventId} + {cue.offsetMs} ms</dd><dt>播放</dt><dd>{cue.action} · {Math.round(cue.volume * 100)}% · {cue.durationMs} ms{cue.loop ? ' · 循环' : ''}</dd>
  </dl></article>)}{artifact.body.silence.map((cue, index) => <article key={index}><h3>{cue.beat.sceneId} · {cue.beat.beatId}</h3><p>静默 {cue.durationMs} ms · {cue.intent}</p></article>)}</>;
  if (artifact.kind === 'script_check') return <>
    <h3>{artifact.body.status === 'passed' ? '试跑通过' : '试跑未通过'}</h3><p>{artifact.body.coverage === 'full' ? '全稿' : '部分'} · {artifact.body.checkedSteps} / {artifact.body.totalSteps} 步</p>
    {artifact.body.issues.map((issue, index) => <p key={index}>{issue.lines && `L${issue.lines.start} · `}{issue.message}</p>)}
    {artifact.body.sceneStates.map(scene => <article key={scene.sceneId}><h4>{scene.sceneId} · 场末状态</h4><dl>
      <dt>时间</dt><dd>{scene.clock.time} · {(scene.logicalTimeMs / 1000).toFixed(1)} s</dd><dt>窗口</dt><dd>{scene.windows.length} 个 · {scene.focusedWindowId ?? '桌面'}</dd>
      <dt>镜头</dt><dd>{scene.camera.scale}×</dd><dt>循环音轨</dt><dd>{scene.audioLoops.map(track => track.trackId).join('、') || '无'}</dd>
    </dl></article>)}
  </>;
  if (artifact.kind === 'qc_report') {
    const review = artifact.body.review;
    const rules = { reading: '阅读节奏', motion: '镜头运动', occlusion: '内容遮挡', audio_sync: '音画同步' };
    const states = { pass: '通过', fail: '需修改', unavailable: '证据不足', not_applicable: '不涉及' };
    return <><h3>{review.verdict === 'PASS' ? '审片通过' : '需要修订'}</h3><p>{review.explanation}</p><dl>
      {Object.entries(review.rules).map(([rule, status]) => <div className="studio-artifact-rule" key={rule}><dt>{rules[rule as keyof typeof rules]}</dt><dd>{states[status]}</dd></div>)}
    </dl>{review.findings.map((finding, index) => <p key={index}>{finding.severity} · L{finding.lines.start} · {finding.message}</p>)}{review.preserve.map((item, index) => <p key={index}>保留 {item.beat.sceneId} {item.beat.beatId}：{item.description}</p>)}</>;
  }
  if (artifact.kind === 'asset') return <><h3>{artifact.body.name}</h3><p>{artifact.body.purpose}</p><dl><dt>格式</dt><dd>{artifact.body.mime}</dd><dt>大小</dt><dd>{(artifact.body.byteLength / 1024).toFixed(1)} KB</dd><dt>来源</dt><dd>{artifact.body.origin.kind === 'generated' ? artifact.body.origin.provider : artifact.body.origin.kind === 'upload' ? '上传' : artifact.body.origin.kind}</dd></dl></>;
  return <><h3>项目设定</h3>{artifact.body.characters.map(character => <p key={character.id}><strong>{character.name}</strong> · {character.description}</p>)}{[...artifact.body.facts.map(fact => fact.text), ...artifact.body.timeline, ...artifact.body.constraints].map((text, index) => <p key={index}>{text}</p>)}</>;
}

export default function ArtifactLibrary({ projectId, initial, label = '制作工件' }: { projectId: string; initial?: ArtifactRef; label?: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ArtifactListing[]>([]);
  const [selected, setSelected] = useState<ArtifactRef | undefined>(initial);
  const [artifact, setArtifact] = useState<ProductionArtifact>();
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    const update = () => { void listArtifacts(projectId).then(items => { if (live) setItems(items.sort((a,b) => b.createdAt-a.createdAt)); }, error => { if (live) setError(String(error)); }); };
    update(); window.addEventListener(ARTIFACTS_CHANGED, update);
    return () => { live = false; window.removeEventListener(ARTIFACTS_CHANGED, update); };
  }, [projectId, open]);
  useEffect(() => {
    setArtifact(undefined); setError('');
    if (!open || !selected) return;
    let live = true;
    void inspectArtifact(projectId, selected).then(value => { if (live) setArtifact(value); }, error => { if (live) setError(String(error)); });
    return () => { live = false; };
  }, [projectId, selected, open]);
  const current = selected && items.find(item => item.ref.id === selected.id);
  const stale = current?.status === 'stale' || current && current.ref.revision !== selected?.revision;
  return <>
    <Button type="button" aria-label="打开制作工件" title={label} className="studio-artifact-trigger" variant="ghost" size="sm" onClick={() => { setSelected(initial); setOpen(true); }}><Layers size={14} /><span>{label}</span>{initial && <ArrowUpRight size={13} />}</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="studio-dialog studio-artifact-dialog">
      <DialogHeader><DialogTitle>制作工件</DialogTitle><DialogDescription>版本、依赖与完整交付</DialogDescription></DialogHeader>
      <div className="studio-artifact-browser">
        <aside><Input aria-label="搜索制作工件" value={query} placeholder="搜索工件" onChange={event => setQuery(event.target.value)} />
          <div className="studio-artifact-list">{items.filter(item => `${item.summary}${ARTIFACT_LABELS[item.ref.kind]}`.includes(query)).map(item => <Button key={item.ref.id}
            variant="ghost" className="studio-artifact-row" aria-pressed={selected?.id === item.ref.id} onClick={() => setSelected(item.ref)}>
            <strong>{item.summary}</strong><span>{ARTIFACT_LABELS[item.ref.kind]} · v{item.ref.revision}{item.status === 'stale' ? ' · 依赖已变更' : ''}</span>
          </Button>)}{!items.length && <p>暂无制作工件</p>}</div></aside>
        <section className="studio-artifact-content">
          {error ? <p role="alert">{error}</p> : artifact ? <>
            <header><strong>{artifact.summary}</strong><span>v{artifact.revision}{stale ? ' · 已失效，需要重新制作' : ' · 当前版本'}</span></header>
            <div className="studio-artifact-dependencies">{artifact.upstreamRefs.map(ref => <Button key={ref.id} variant="ghost" size="xs" onClick={() => setSelected(ref)}>{ARTIFACT_LABELS[ref.kind]} v{ref.revision}<ArrowUpRight size={12} /></Button>)}</div>
            <Tabs key={`${artifact.id}:${artifact.revision}`} defaultValue="content"><TabsList><TabsTrigger value="content">内容</TabsTrigger><TabsTrigger value="json">JSON</TabsTrigger></TabsList>
              <TabsContent value="content" className="studio-artifact-document"><ArtifactDocument artifact={artifact} /></TabsContent>
              <TabsContent value="json"><pre>{JSON.stringify(artifact.body, null, 2)}</pre></TabsContent>
            </Tabs>
          </> : <p>选择一份工件查看正文和上游版本。</p>}
        </section>
      </div>
    </DialogContent></Dialog>
  </>;
}
