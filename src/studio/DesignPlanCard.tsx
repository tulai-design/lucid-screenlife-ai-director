import { useState } from 'react';
import { ChevronDown, Clapperboard, Pencil, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { DESIGN_LABELS, DESIGN_SECTIONS, assignDesignAnchor, designAnchor, designParagraphs, locateDesign, type DesignDraft, type DesignSection } from '../director/designPlan';
import { DesignConflict, PLAN_LABELS, planFields, type PlanEdits, type PlanField, type DesignChange, type DesignPlan } from './designPlanStore';
import MessageMarkdown from './MessageMarkdown';

function Cues({ sections }: { sections: DesignDraft }) {
  const cues = (['visual', 'sound'] as const).flatMap(key => designParagraphs(sections[key] ?? '').map(block => ({ ...block, key })));
  const scenes = [...new Set(cues.map(block => block.sceneId))].sort((a, b) => Number(a?.slice(6)) - Number(b?.slice(6)));
  return scenes.map(scene => <div key={scene ?? 'global'} className="studio-design-cues">
    <h4>{scene ?? '全片'}</h4>
    {cues.filter(block => block.sceneId === scene).map(({ key, markdown }, index) => <div key={index}>
      <strong>{DESIGN_LABELS[key]}</strong><MessageMarkdown text={markdown.replace(/^#{1,4}\s+Scene +\d+\s*[/·-]?\s*/i, '')} />
    </div>)}
  </div>);
}

export default function DesignPlanCard({ plan, busy, onSave }: {
  plan: DesignPlan; busy: boolean; onSave(change: DesignChange): Promise<DesignPlan>;
}) {
  const [expanded, setExpanded] = useState(() => !window.matchMedia('(max-width: 640px)').matches);
  const [editing, setEditing] = useState(false);
  const [base, setBase] = useState(plan);
  const [edits, setEdits] = useState<PlanEdits>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<DesignConflict>();
  const displayed = Object.keys(edits).length || base.versions.length > plan.versions.length ? base : plan;
  const revision = displayed.versions.length;
  const original = planFields(displayed);
  const sections = { ...original, ...edits };
  const dirty = Object.keys(edits).length > 0;
  const scheduled = !dirty && displayed.versions.at(-1)?.continuationId;
  const ready = DESIGN_SECTIONS.filter(key => sections[key]?.trim());
  const status = dirty ? '有修改' : scheduled ? '已安排开拍' : revision ? '已保存' : '草案';
  const disabled = busy || saving || !ready.length || Boolean(conflict);
  async function save(shoot: boolean) {
    setSaving(true);
    setError('');
    try {
      const next = await onSave({ revision, edits, shoot });
      setBase(next);
      setEdits({});
      setEditing(false);
    } catch (failure) {
      if (failure instanceof DesignConflict) setConflict(failure);
      setError(failure instanceof Error ? failure.message : '方案保存失败，请重试');
      setExpanded(true);
    } finally { setSaving(false); }
  }
  function update(key: PlanField, text: string) {
    setBase(displayed);
    const updated = { ...edits, [key]: text };
    if (text === (original[key] ?? '')) delete updated[key];
    setEdits(updated);
    if (!conflict) setError('');
  }
  function editor(key: DesignSection) {
    const text = sections[key] ?? '';
    const parts = locateDesign(text, displayed.anchors);
    const anchors = displayed.anchors ?? [...new Set(ready.flatMap(item => designParagraphs(sections[item]!).map(designAnchor).filter(Boolean)))];
    return <div key={key} className="studio-design-field"><strong>{DESIGN_LABELS[key]}</strong>
      <Textarea aria-label={DESIGN_LABELS[key]} placeholder="可留空" maxLength={12000} disabled={saving} value={sections[key] ?? ''}
        onChange={event => update(key, event.target.value)} />
      {parts.map((block, index) => block.pending && <div key={index} className="studio-design-location">
        <span>第 {index + 1} 段待定位 · {block.markdown.split('\n')[0].slice(0, 32)}</span>
        {anchors.length > 0 && <Select value="" onValueChange={anchor => update(key, assignDesignAnchor(text, index, anchor))}>
          <SelectTrigger aria-label={`第 ${index + 1} 段的位置`}><SelectValue placeholder="选择位置" /></SelectTrigger>
          <SelectContent className="studio-model-options" position="popper">{anchors.map(anchor => <SelectItem key={anchor} value={anchor}>{anchor}</SelectItem>)}</SelectContent>
        </Select>}
      </div>)}
    </div>;
  }
  return <section className="studio-design-card" aria-label="拍摄方案">
    <div className="studio-design-head">
      <Button variant="ghost" size="sm" aria-expanded={expanded} aria-label={expanded ? '收起拍摄方案' : '展开拍摄方案'} onClick={() => setExpanded(!expanded)}>
        <ChevronDown size={14} /><strong>拍摄方案</strong>{revision > 0 && <span>v{revision}</span>}
      </Button>
      <span role="status">{status}</span>
      {expanded && <Button size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(!editing)}>
        {!editing && <Pencil size={13} />}{editing ? '预览' : '编辑方案'}
      </Button>}
    </div>
    {expanded ? <Tabs defaultValue={ready[0] === 'camera' ? 'camera' : ready[0] === 'events' ? 'events' : 'cues'}>
      <TabsList aria-label="方案分区">
        <TabsTrigger value="events">屏幕事件</TabsTrigger><TabsTrigger value="camera">运镜节奏</TabsTrigger><TabsTrigger value="cues">视听线索</TabsTrigger>
        <TabsTrigger value="brief">取舍</TabsTrigger>
      </TabsList>
      {(['events', 'camera'] as const).map(key => <TabsContent key={key} value={key}>
        {editing ? editor(key) : sections[key] ? <MessageMarkdown text={sections[key]} /> : <p>这一项暂时留白，可以编辑补充。</p>}
      </TabsContent>)}
      <TabsContent value="cues">{editing ? <>{editor('visual')}{editor('sound')}</> : sections.visual || sections.sound
        ? <Cues sections={sections} /> : <p>这一项暂时留白，可以编辑补充。</p>}</TabsContent>
      <TabsContent value="brief" className="studio-design-brief">
        {(['creativeIntent', 'doNotDo'] as const).map(key => <div key={key} className="studio-design-field">
          <strong>{PLAN_LABELS[key]}</strong>
          {editing ? <Textarea aria-label={PLAN_LABELS[key]} value={sections[key]} disabled={saving}
            maxLength={key === 'creativeIntent' ? 4000 : undefined} onChange={event => update(key, event.target.value)}
            placeholder={key === 'creativeIntent' ? '例如，让观众看见她的犹豫' : '每行一条，例如，不要把草稿发出去'} />
            : <p>{sections[key] || '未指定'}</p>}
        </div>)}
        <p className="studio-design-note">{editing ? '每条禁区单独写一行。清空后不再沿用。' : '随这版方案交给制作成员，审片独立进行。'}</p>
      </TabsContent>
      {editing && <p className="studio-design-note studio-design-format">可用 Markdown。用「## Scene 02 / Beat 01」标明场次和节拍。</p>}
    </Tabs> : <p className="studio-design-note">{ready.map(key => DESIGN_LABELS[key]).join(' · ')}</p>}
    {Boolean(displayed.pending?.length) && !dirty && <p className="studio-design-note">{displayed.pending?.map(key => DESIGN_LABELS[key]).join('、')}有段落待定位，开拍前请补全场次或节拍编号。</p>}
    {error && <p role="alert">{error}</p>}
    {conflict && <div className="studio-design-conflict">
      {conflict.conflicts.map(key => <div key={key}><strong>{PLAN_LABELS[key]}</strong>
        <p>当前编辑</p><pre>{sections[key] || '留白'}</pre><p>另一处保存的内容</p><pre>{planFields(conflict.latest)[key] || '留白'}</pre></div>)}
      <Button size="sm" variant="ghost" onClick={() => {
        const local = { ...edits };
        for (const key of conflict.conflicts) delete local[key];
        setBase(conflict.latest); setEdits(local); setConflict(undefined); setError('');
      }}>采用对方的修改</Button>
      <Button size="sm" variant="outline" onClick={() => { setBase(conflict.latest); setConflict(undefined); setError(''); setEditing(true); }}>保留编辑并核对新版</Button>
    </div>}
    <div className="studio-design-actions">
      <Button size="sm" variant="outline" disabled={disabled || Boolean(revision && !dirty)} onClick={() => void save(false)}><Save size={14} />仅保存方案</Button>
      <Button size="sm" disabled={disabled || Boolean(scheduled)} onClick={() => void save(true)}><Clapperboard size={14} />按这版开拍</Button>
    </div>
  </section>;
}
