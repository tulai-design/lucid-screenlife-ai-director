import StudioModal from './StudioModal';
import { CatalogSearch } from './StudioCatalog';
import { contractsFor } from '../stages/contracts.ts';
import { Fragment, useEffect, useState } from 'react';
import { Layers, ArrowUpRight, TriangleAlert, CircleCheck, Film, Music2, AudioLines } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { ARTIFACT_LABELS, manuscriptMarkdown } from '../director/artifactValidation';
import type { MediaProposal } from '../director/tulaiMedia';
import type { ArtifactRef, ProductionArtifact } from '../director/artifactProtocol';
import { ARTIFACTS_CHANGED, inspectArtifact, listArtifacts, type ArtifactListing } from './artifactStore';
import { shotDraft } from './artifactGeneration';
import MessageMarkdown from './MessageMarkdown';

type ArtifactActions = { episodeId: string; create(draft: MediaProposal): void };

function ArtifactDocument({ artifact, source, create }: {
  artifact: ProductionArtifact; source?: ProductionArtifact; create?: ArtifactActions['create'];
}) {
  const stage = contractsFor(artifact.stageId);
  if (artifact.kind === 'design_sheet') return <MessageMarkdown text={artifact.body.blocks.map(block => block.markdown).join('\n\n')} />;
  if (artifact.kind === 'manuscript') return <MessageMarkdown manuscript text={manuscriptMarkdown(artifact.stageId, artifact.body)} />;
  if (artifact.kind === 'script_candidate') return <pre>{artifact.body.script}</pre>;
  if (artifact.kind === 'storyboard') return <>{artifact.body.scenes.map(scene => <section key={scene.sceneId}>
    <h3>{scene.sceneId}</h3>
    <div className="studio-artifact-layout">{stage.describeLayout(scene.initialLayout).map(item => <div key={item.id}><strong>{item.label}</strong><span>{item.value}</span></div>)}</div>
    {scene.beats.map(beat => <article key={beat.beatId}><h4>{beat.beatId}</h4><dl>
      <dt>镜头</dt><dd>{beat.camera.focus} · {beat.camera.scale}× · {beat.camera.durationMs} ms</dd>
      {stage.describeBlocking(beat).map(item => <Fragment key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></Fragment>)}<dt>复位</dt><dd>{beat.camera.resetAt}</dd>
      <dt>字幕</dt><dd>{beat.subtitlePolicy === 'none' ? '无字幕' : `${beat.subtitleRegions.length} 个安全区域`}</dd>
      {beat.assets.length > 0 && <><dt>配图</dt><dd>{beat.assets.length} 项</dd></>}
    </dl>
    {create && <div className="studio-artifact-actions">
      <Button size="sm" variant="outline" onClick={() => create(shotDraft(artifact, scene, beat, source))}><Film />生成视频</Button>
    </div>}
    </article>)}
  </section>)}</>;
  if (artifact.kind === 'audio_cue') return <>{artifact.body.cues.map(cue => <article key={cue.id}><h3>{cue.beat.sceneId} · {cue.beat.beatId}</h3><p>{cue.intent}</p><dl>
    <dt>音轨</dt><dd>{cue.trackId} · {cue.source.kind === 'builtin' ? cue.source.soundId : '项目音频'}</dd>
    <dt>触发</dt><dd>{cue.triggerEventId}{cue.offsetMs > 0 && ` + ${cue.offsetMs} ms`}</dd>
    <dt>动作</dt><dd>{cue.action === 'stop' ? '停止' : <>
      {cue.action === 'fade' ? '淡变至' : '播放 · '}{Math.round(cue.volume * 100)}%
    </>}{cue.durationMs > 0 && ` · ${cue.durationMs} ms`}{cue.loop && cue.action === 'play' && ' · 循环'}</dd>
  </dl>
    {create && cue.action === 'play' && <div className="studio-artifact-actions">
      <Button size="sm" variant="outline" onClick={() => create({ kind: 'sound', prompt: cue.intent })}><AudioLines />制作音效</Button>
      <Button size="sm" variant="outline" onClick={() => create({ kind: 'music', prompt: cue.intent })}><Music2 />制作配乐</Button>
    </div>}
  </article>)}{artifact.body.silence.map((cue, index) => <article key={index}><h3>{cue.beat.sceneId} · {cue.beat.beatId}</h3><p>静默 {cue.durationMs} ms · {cue.intent}</p></article>)}</>;
  if (artifact.kind === 'script_check') return <>
    <h3>{artifact.body.status === 'passed' ? '试跑通过' : '试跑未通过'}</h3><p>{artifact.body.coverage === 'full' ? '全稿' : '部分'} · {artifact.body.checkedSteps} / {artifact.body.totalSteps} 步</p>
    {artifact.body.issues.map((issue, index) => <p key={index}>{issue.lines && `L${issue.lines.start} · `}{issue.message}</p>)}
    {artifact.body.sceneStates.map(scene => <article key={scene.sceneId}><h4>{scene.sceneId} · 场末状态</h4><dl>
      <dt>场末</dt><dd>{(scene.logicalTimeMs / 1000).toFixed(1)} s</dd>
      {stage.describeWorld(scene.world).map(item => <Fragment key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></Fragment>)}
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

const KIND_ORDER = Object.keys(ARTIFACT_LABELS) as ProductionArtifact['kind'][];
function ago(time: number) {
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} 小时前` : new Date(time).toLocaleDateString();
}

/** 工件浏览器：左侧按类型筛选、搜索并浏览；右侧看正文、版本和上游依赖。 */
function ArtifactBrowserDialog({ projectId, initial, open, onOpenChange, actions }: {
  actions?: ArtifactActions;
  projectId: string; initial?: ArtifactRef; open: boolean; onOpenChange(open: boolean): void;
}) {
  const [items, setItems] = useState<ArtifactListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ArtifactRef | undefined>(initial);
  const [artifact, setArtifact] = useState<ProductionArtifact>();
  const [source, setSource] = useState<ProductionArtifact>();
  const episodeId = actions?.episodeId;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<ProductionArtifact['kind'] | 'all'>('all');
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setSelected(initial); setQuery(''); setKind('all'); } }, [open, initial]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    const update = () => {
      void listArtifacts(projectId).then(rows => {
        if (live) setItems(rows.sort((a, b) => b.createdAt - a.createdAt));
      }, reason => { if (live) setError(String(reason)); }).finally(() => { if (live) setLoading(false); });
    };
    update(); window.addEventListener(ARTIFACTS_CHANGED, update);
    return () => { live = false; window.removeEventListener(ARTIFACTS_CHANGED, update); };
  }, [projectId, open]);
  useEffect(() => {
    setArtifact(undefined); setSource(undefined); setError('');
    if (!open || !selected) return;
    let live = true;
    void inspectArtifact(projectId, selected).then(async value => {
      const original = episodeId && value.kind === 'storyboard' && value.episodeId === episodeId
        ? await inspectArtifact(projectId, value.body.manuscript).catch(() => undefined) : undefined;
      if (live) { setArtifact(value); setSource(original); }
    }, reason => { if (live) setError(String(reason)); });
    return () => { live = false; };
  }, [projectId, selected, open, episodeId]);
  const current = selected && items.find(item => item.ref.id === selected.id);
  const stale = current?.status === 'stale' || current && current.ref.revision !== selected?.revision;
  const kinds = KIND_ORDER.filter(value => items.some(item => item.ref.kind === value));
  const needle = query.trim().toLocaleLowerCase();
  const shown = items.filter(item => (kind === 'all' || item.ref.kind === kind) && (!needle || `${item.summary}${ARTIFACT_LABELS[item.ref.kind]}`.toLocaleLowerCase().includes(needle)));
  const empty = !items.length && !error && !initial;
  return <Dialog open={open} onOpenChange={onOpenChange}><StudioModal className="studio-artifact-dialog">
    <DialogHeader><DialogTitle>制作工件</DialogTitle><DialogDescription>{items.length ? `本项目共 ${items.length} 份工件，查看版本、依赖与完整交付` : '版本、依赖与完整交付'}</DialogDescription></DialogHeader>
    {loading ? <p role="status" className="studio-artifact-placeholder">正在读取制作工件…</p> : empty ? <div className="studio-artifact-placeholder"><Layers /><strong>还没有制作工件</strong><p>成员交付原稿、分镜或审片报告后，就能在这里查看正文和版本。</p></div>
      : <div className="studio-artifact-browser">
      <aside>
        <CatalogSearch label="搜索制作工件" query={query} onChange={setQuery} />
        {kinds.length > 1 && <div className="studio-artifact-filters" role="group" aria-label="按类型筛选">
          {(['all', ...kinds] as const).map(value => <Button key={value} variant="ghost" size="xs" aria-pressed={kind === value} onClick={() => setKind(value)}>
            {value === 'all' ? '全部' : ARTIFACT_LABELS[value]}</Button>)}
        </div>}
        <div className="studio-artifact-list">
          {shown.map(item => <Button key={item.ref.id} variant="ghost" className="studio-artifact-row" aria-pressed={selected?.id === item.ref.id} onClick={() => setSelected(item.ref)}>
            <strong>{item.summary}</strong>
            <span><em data-kind={item.ref.kind}>{ARTIFACT_LABELS[item.ref.kind]}</em>v{item.ref.revision} · {ago(item.createdAt)}{item.status === 'stale' && <b><TriangleAlert size={11} aria-hidden="true" />依赖已变更</b>}</span>
          </Button>)}
          {!shown.length && <p className="studio-artifact-empty">{items.length ? '没有匹配的工件' : '暂无制作工件'}</p>}
        </div>
      </aside>
      <section className="studio-artifact-content" key={selected?.id}>
        {error ? <p role="alert">{error}</p> : artifact ? <>
          <header>
            <span className="studio-artifact-badges"><em data-kind={artifact.kind}>{ARTIFACT_LABELS[artifact.kind]}</em>
              <b data-stale={stale ? '' : undefined}>{stale ? <><TriangleAlert size={12} aria-hidden="true" />已失效，需要重新制作</> : <><CircleCheck size={12} aria-hidden="true" />当前版本</>}</b>
              <span>v{artifact.revision}</span></span>
            <h2>{artifact.summary}</h2>
            {artifact.upstreamRefs.length > 0 && <div className="studio-artifact-dependencies"><span>上游依赖</span>
              {artifact.upstreamRefs.map(ref => <Button key={ref.id} variant="outline" size="xs" onClick={() => setSelected(ref)}>{ARTIFACT_LABELS[ref.kind]} v{ref.revision}<ArrowUpRight size={12} /></Button>)}
            </div>}
          </header>
          <Tabs key={`${artifact.id}:${artifact.revision}`} defaultValue="content" className="studio-artifact-tabs">
            <TabsList><TabsTrigger value="content">内容</TabsTrigger><TabsTrigger value="json">JSON</TabsTrigger></TabsList>
            <TabsContent value="content" className="studio-artifact-document"><ArtifactDocument artifact={artifact} source={source}
              create={actions && artifact.projectId === projectId && artifact.episodeId === actions.episodeId
                ? draft => { onOpenChange(false); actions.create(draft); } : undefined} /></TabsContent>
            <TabsContent value="json"><pre>{JSON.stringify(artifact.body, null, 2)}</pre></TabsContent>
          </Tabs>
        </> : <div className="studio-artifact-placeholder"><Layers size={28} aria-hidden="true" /><p>{selected ? '正在读取工件…' : '选择一份工件，查看正文和上游版本'}</p></div>}
      </section>
    </div>}
  </StudioModal></Dialog>;
}

/** 单个工件入口：iconOnly 时只显示图标，用于贴在对应的媒体上。 */
export default function ArtifactLibrary({ projectId, initial, label = '制作工件', iconOnly = false, actions }: { actions?: ArtifactActions; projectId: string; initial?: ArtifactRef; label?: string; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" aria-label={iconOnly ? label : '打开制作工件'} title={label} className="studio-artifact-trigger" data-icon-only={iconOnly ? '' : undefined} variant="ghost" size={iconOnly ? 'icon-sm' : 'sm'} onClick={() => setOpen(true)}>
      <Layers size={14} />{!iconOnly && <span>{label}</span>}{initial && !iconOnly && <ArrowUpRight size={13} />}
    </Button>
    <ArtifactBrowserDialog projectId={projectId} actions={actions} initial={initial} open={open} onOpenChange={setOpen} />
  </>;
}

/** 一条回复产出的所有工件：收成一行紧凑标签，最多显示 3 个，其余折进「更多」。 */
export function ArtifactDeliveries({ projectId, deliveries, actions }: { actions?: ArtifactActions; projectId: string; deliveries: { ref: ArtifactRef; summary: string }[] }) {
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState<ArtifactRef>();
  if (!deliveries.length) return null;
  const shown = deliveries.slice(0, 3);
  const hidden = deliveries.length - shown.length;
  const launch = (ref?: ArtifactRef) => { setInitial(ref); setOpen(true); };
  return <div className="studio-artifact-strip" role="group" aria-label={`本次产出 ${deliveries.length} 份工件`}>
    <span className="studio-artifact-strip-label"><Layers size={12} aria-hidden="true" />产出</span>
    {shown.map(({ ref, summary }) => <Button key={ref.id} variant="ghost" size="xs" className="studio-artifact-chip" title={summary} onClick={() => launch(ref)}>
      <em data-kind={ref.kind}>{ARTIFACT_LABELS[ref.kind]}</em><span>{summary}</span>
    </Button>)}
    {hidden > 0 && <Button variant="ghost" size="xs" className="studio-artifact-chip" onClick={() => launch(deliveries[3].ref)}>另外 {hidden} 份</Button>}
    <ArtifactBrowserDialog projectId={projectId} actions={actions} initial={initial} open={open} onOpenChange={setOpen} />
  </div>;
}
