import { useRef, useState } from 'react';
import { BookOpen, Check, FileText, Pencil, Plus, Sparkles, Trash2, Upload, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { LOCAL_SKILL_ID, MAX_SKILL_TEXT, selectedRoleSkills, type DirectorSkill } from '../director/capabilities';
import { SPECIALIST_ROLES, STUDIO_ROLES, type RoleSettings } from '../director/agentProtocol';
import MessageMarkdown from './MessageMarkdown';
import type { useCapabilities } from './useCapabilities';

async function importSkill(file: File): Promise<DirectorSkill> {
  if (!/\.md$/i.test(file.name) || file.size > 64 * 1024) throw new Error('请选择一份不超过 64 KB 的 Markdown 文件');
  const source = (await file.text()).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  const hasMetadata = source.startsWith('---\n');
  const frontmatter = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(source);
  if (hasMetadata && !frontmatter) throw new Error('技能文件的 YAML 元数据缺少结束标记');
  const instructions = source.slice(frontmatter?.[0].length ?? 0).trim();
  if (!instructions || instructions.length > MAX_SKILL_TEXT) throw new Error(`技能正文须介于 1 到 ${MAX_SKILL_TEXT} 字符`);
  let metadata: { name?: unknown; description?: unknown } | undefined;
  if (frontmatter) {
    try {
      const { parse } = await import('yaml');
      metadata = parse(frontmatter[1], { maxAliasCount: 0 });
    } catch { throw new Error('无法读取技能文件的 YAML 元数据'); }
  }
  const fileTitle = file.name.replace(/\.md$/i, '');
  const name = typeof metadata?.name === 'string' ? metadata.name.trim() : /^#\s+(.+)$/m.exec(instructions)?.[1] ?? fileTitle;
  const description = typeof metadata?.description === 'string' ? metadata.description.trim()
    : instructions.split('\n').find(line => line.trim() && !line.startsWith('#'))?.trim() ?? '';
  return { id: `local:${crypto.randomUUID()}`, name: name.slice(0, 64), description: description.slice(0, 240), instructions };
}

function SkillEditor({ initial, exists, onClose, onSave, onRemove }: {
  initial: DirectorSkill;
  exists: boolean;
  onClose(): void;
  onSave(skill: DirectorSkill): void;
  onRemove(): void;
}) {
  const [skill, setSkill] = useState(initial);
  const [error, setError] = useState('');
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-capability-dialog">
      <DialogHeader>
        <DialogTitle>{exists ? '编辑技能' : '添加技能'}</DialogTitle>
        <DialogDescription>为角色提供可按需读取的 Markdown 指南。</DialogDescription>
      </DialogHeader>
      <form className="studio-dialog-form" onSubmit={event => {
        event.preventDefault();
        const next = { ...skill, name: skill.name.trim(), description: skill.description.trim(), instructions: skill.instructions.trim() };
        if (!next.name || !next.description || !next.instructions) { setError('请填写技能名称、使用说明和正文'); return; }
        try { onSave(next); } catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存技能'); }
      }}>
        <Label htmlFor="studio-skill-name">技能名称</Label>
        <Input id="studio-skill-name" value={skill.name} required maxLength={64} onChange={event => setSkill({ ...skill, name: event.target.value })} />
        <Label htmlFor="studio-skill-summary">何时使用</Label>
        <Textarea id="studio-skill-summary" value={skill.description} required rows={2} maxLength={240} onChange={event => setSkill({ ...skill, description: event.target.value })} />
        <Label htmlFor="studio-skill-body">技能正文</Label>
        <Textarea id="studio-skill-body" className="studio-skill-editor" value={skill.instructions} required rows={8} maxLength={MAX_SKILL_TEXT}
          onChange={event => setSkill({ ...skill, instructions: event.target.value })} />
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          {exists && <Button type="button" variant="ghost" className="studio-delete-skill" onClick={() => {
            try { onRemove(); } catch (failure) { setError(failure instanceof Error ? failure.message : '无法移除技能'); }
          }}><Trash2 size={14} /> 移除技能</Button>}
          <Button type="button" variant="outline" onClick={onClose}><X size={14} /> 取消</Button>
          <Button type="submit"><Check size={14} /> 保存技能</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function SkillsPage({ capabilities, roles }: { capabilities: ReturnType<typeof useCapabilities>; roles: RoleSettings }) {
  const { skills, disabledSkills, saveSkill, setSkillEnabled, removeSkill } = capabilities;
  const [selected, setSelected] = useState(skills[0].id);
  const [editing, setEditing] = useState<DirectorSkill>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const skill = skills.find(item => item.id === selected) ?? skills[0];
  const custom = LOCAL_SKILL_ID.test(skill.id);
  const assigned = (['director', ...SPECIALIST_ROLES] as const).filter(role => selectedRoleSkills(role, roles[role]?.skillIds).includes(skill.id));

  return <section className="studio-index studio-capability-page">
    <header className="studio-index-heading studio-capability-heading">
      <div><BookOpen size={22} /><h1>技能</h1><p>管理创作指南，并在模型设置中分配给群聊角色。</p></div>
      <div className="studio-capability-actions">
        <Input type="file" accept=".md,text/markdown" ref={input} hidden className="hidden" aria-label="导入技能文件" onChange={async event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          setError('');
          try { setEditing(await importSkill(file)); }
          catch (failure) { setError(failure instanceof Error ? failure.message : '无法读取技能文件'); }
        }} />
        <Button variant="outline" onClick={() => input.current?.click()}><Upload size={15} /> 导入 Markdown</Button>
        <Button onClick={() => setEditing({ id: `local:${crypto.randomUUID()}`, name: '', description: '', instructions: '' })}><Plus size={16} /> 新建技能</Button>
      </div>
    </header>
    {error && <p className="studio-dialog-error studio-capability-error" role="alert">{error}</p>}
    <div className="studio-skill-layout">
      <section className="studio-index-section studio-skill-list" aria-labelledby="studio-skill-catalog">
        <h2 id="studio-skill-catalog">技能库 <small>{skills.length}</small></h2>
        <ul>{skills.map(item => <li key={item.id}>
          <Button variant="ghost" className="studio-skill-select" data-disabled={disabledSkills.includes(item.id) || undefined}
            aria-current={item.id === skill.id ? 'true' : undefined} onClick={() => { setSelected(item.id); setError(''); }}>
            <FileText size={15} /><span title={item.name}>{item.name}</span>{disabledSkills.includes(item.id) && <small>已停用</small>}
          </Button>
        </li>)}</ul>
      </section>
      <article className="studio-index-section studio-skill-detail">
        <div className="studio-capability-row">
          <span className="studio-capability-icon"><BookOpen size={20} /></span>
          <div className="studio-capability-copy"><h2>{skill.name}</h2><p>{skill.description}</p></div>
          <div className="studio-switch-control">
            <span className="studio-switch-label">{disabledSkills.includes(skill.id) ? '已停用' : '已启用'}</span>
            <Switch aria-label={`启用技能 ${skill.name}`} checked={!disabledSkills.includes(skill.id)} onCheckedChange={next => {
              try { setSkillEnabled(skill.id, next); setError(''); }
              catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存技能状态'); }
            }} />
          </div>
        </div>
        <div className="studio-skill-meta">
          <span className="studio-meta-chip"><Sparkles size={12} /> {custom ? '自定义技能' : '内置技能'}</span>
          <span className="studio-meta-chip"><Users size={12} /> {assigned.length ? assigned.map(role => STUDIO_ROLES[role].name).join('、') : '尚未分配角色'}</span>
          {custom && <Button variant="outline" size="sm" onClick={() => setEditing(skill)}><Pencil size={13} /> 编辑技能</Button>}
        </div>
        <div className="studio-skill-body"><MessageMarkdown text={skill.instructions} /></div>
      </article>
    </div>
    <p className="studio-index-foot">技能保存在当前浏览器。导入支持带 YAML 元数据的 SKILL.md，使用其中的说明文字。</p>
    {editing && <SkillEditor key={editing.id} initial={editing} exists={skills.some(item => item.id === editing.id)} onClose={() => setEditing(undefined)}
      onSave={next => { saveSkill(next); setSelected(next.id); setEditing(undefined); }}
      onRemove={() => { removeSkill(editing.id); setSelected(skills[0].id); setEditing(undefined); }} />}
  </section>;
}
