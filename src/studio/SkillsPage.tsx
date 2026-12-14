import StudioPageFrame from './StudioPageFrame';
import StudioModal from './StudioModal';
import StarterIcon from './StarterIcon';
import { MemberIcon } from './StudioTeam';
import { CatalogSearch } from './StudioCatalog';
import { CREW_ROLES, type CrewSkillId } from '../director/crewProtocol';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Pencil, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { LOCAL_SKILL_ID, MAX_SKILL_TEXT, selectedRoleSkills, type DirectorSkill } from '../director/capabilities';
import { STUDIO_ROLES, type StudioRole, type RoleSettings } from '../director/agentProtocol';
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
  const [removing, setRemoving] = useState(false);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <StudioModal className="studio-skill-editor-dialog" focusInput>
      <DialogHeader>
        <DialogTitle>{removing ? '移除技能？' : exists ? '编辑技能' : '添加技能'}</DialogTitle>
        <DialogDescription>{removing ? `「${initial.name}」将从技能库中移除，无法撤销。` : '为角色提供可按需读取的 Markdown 指南。'}</DialogDescription>
      </DialogHeader>
      {removing ? <>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={() => { setRemoving(false); setError(''); }}>返回编辑</Button>
          <Button variant="destructive" onClick={() => {
            try { onRemove(); } catch (failure) { setError(failure instanceof Error ? failure.message : '无法移除技能'); }
          }}>确认移除</Button>
        </DialogFooter>
      </> : <form className="studio-details-form" onSubmit={event => {
        event.preventDefault();
        const next = { ...skill, name: skill.name.trim(), description: skill.description.trim(), instructions: skill.instructions.trim() };
        if (!next.name || !next.description || !next.instructions) { setError('请填写技能名称、使用说明和正文'); return; }
        try { onSave(next); } catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存技能'); }
      }}>
        <div className="studio-modal-body">
          <Label htmlFor="studio-skill-name">技能名称</Label>
          <Input id="studio-skill-name" value={skill.name} required maxLength={64} onChange={event => setSkill({ ...skill, name: event.target.value })} />
          <Label htmlFor="studio-skill-summary">何时使用</Label>
          <Textarea id="studio-skill-summary" value={skill.description} required rows={2} maxLength={240} onChange={event => setSkill({ ...skill, description: event.target.value })} />
          <Label htmlFor="studio-skill-body">技能正文</Label>
          <Textarea id="studio-skill-body" className="studio-skill-editor" value={skill.instructions} required rows={8} maxLength={MAX_SKILL_TEXT}
            onChange={event => setSkill({ ...skill, instructions: event.target.value })} />
        </div>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          {exists && <Button type="button" variant="ghost" className="studio-delete-skill" onClick={() => { setRemoving(true); setError(''); }}><Trash2 size={14} /> 移除技能</Button>}
          <Button type="button" variant="ghost" onClick={onClose}>取消</Button>
          <Button type="submit">保存技能</Button>
        </DialogFooter>
      </form>}
    </StudioModal>
  </Dialog>;
}

const disciplines: Record<CrewSkillId, StudioRole> = {
  'crew-orchestration': 'director', 'skill-creator': 'director', 'screenlife-beats': 'writer', 'chat-dialogue': 'writer',
  'asset-direction': 'art_director', 'visual-continuity': 'art_director', 'screen-cinematography': 'cinematographer',
  'sound-design-beats': 'sound_designer', 'jsonl-review': 'script_engineer', 'qc-pacing-audit': 'qc_reviewer',
};

function SkillIcon({ id }: { id: string }) {
  const role = disciplines[id as CrewSkillId];
  return role ? <StarterIcon role={role} /> : <Sparkles />;
}

export default function SkillsPage({ capabilities, roles }: { capabilities: ReturnType<typeof useCapabilities>; roles: RoleSettings }) {
  const { skills, disabledSkills, saveSkill, setSkillEnabled, removeSkill } = capabilities;
  const [selected, setSelected] = useState(skills[0].id);
  const [editing, setEditing] = useState<DirectorSkill>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [browsing, setBrowsing] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const browseButton = useRef<HTMLButtonElement>(null);
  const directory = useRef<HTMLUListElement>(null);
  const term = query.trim().toLocaleLowerCase();
  const entries = skills.map(item => ({ ...item, assigned: CREW_ROLES.filter(role => selectedRoleSkills(role, roles[role]?.skillIds).includes(item.id)) }));
  const results = term ? entries.filter(item => [item.name, item.description, item.instructions, ...item.assigned.map(role => STUDIO_ROLES[role].name)]
    .some(value => value.toLocaleLowerCase().includes(term))) : entries;
  const skill = results.find(item => item.id === selected) ?? results[0];
  const custom = skill && LOCAL_SKILL_ID.test(skill.id);
  const enabled = skill && !disabledSkills.includes(skill.id);
  const body = skill?.instructions.replace(/^#\s+(.+)\r?\n/, (line, name) => name.trim() === skill.name ? '' : line) ?? '';
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
    const list = directory.current;
    const current = list?.querySelector('[aria-current]');
    if (list && current) {
      const rect = current.getBoundingClientRect();
      const area = list.getBoundingClientRect();
      list.scrollTop += Math.min(0, rect.top - area.top) + Math.max(0, rect.bottom - area.bottom);
    }
  }, [skill?.id, term, browsing]);

  function choose(id: string) {
    setSelected(id); setError(''); setBrowsing(false);
    if (browsing) { setQuery(''); browseButton.current?.focus({ preventScroll: true }); }
  }

  return <>
    <StudioPageFrame diffuse className="studio-skills-page" title="技能" scrollRef={scroll}
      tools={<>
        <Input type="file" accept=".md,text/markdown" ref={input} hidden className="hidden" aria-label="导入技能文件" onChange={async event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          setError('');
          try { setEditing(await importSkill(file)); }
          catch (failure) { setError(failure instanceof Error ? failure.message : '无法读取技能文件'); }
        }} />
        <Button variant="ghost" className="studio-import-skill" onClick={() => input.current?.click()}><Upload />导入 Markdown</Button>
      </>}
      action={<Button className="studio-page-action" onClick={() => setEditing({ id: `local:${crypto.randomUUID()}`, name: '', description: '', instructions: '' })}><Plus />新建技能</Button>}>
      {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      <div className="studio-skill-layout" data-browsing={browsing}>
        <section className="studio-skill-list" aria-label="技能库">
          <Button variant="ghost" className="studio-skill-browse" ref={browseButton} aria-expanded={browsing} aria-controls="studio-skill-directory"
            onClick={() => { setBrowsing(!browsing); setQuery(''); }}><BookOpen />技能库 <small>{skills.length}</small><ChevronDown /></Button>
          <div id="studio-skill-directory">
            <CatalogSearch label="搜索技能或角色" query={query} onChange={setQuery} />
            <ul ref={directory}>{results.map(item => <li key={item.id}>
              <Button variant="ghost" className="studio-skill-select" data-off={disabledSkills.includes(item.id) || undefined}
                data-role={disciplines[item.id as CrewSkillId]} aria-current={item.id === skill?.id || undefined} onClick={() => choose(item.id)}>
                <SkillIcon id={item.id} /><span title={item.name}>{item.name}</span>{disabledSkills.includes(item.id) && <small>已停用</small>}
              </Button>
            </li>)}</ul>
            {!results.length && <p role="status" className="studio-index-empty">没有匹配的技能</p>}
          </div>
        </section>
        {skill && <article className="studio-skill-detail" key={skill.id} data-role={disciplines[skill.id as CrewSkillId]}>
          <header>
            <div className="studio-skill-top"><SkillIcon id={skill.id} /><span>{custom ? '自定义技能' : '内置技能'}</span>
              <label>{enabled ? '已启用' : '已停用'}<Switch aria-label={`启用技能 ${skill.name}`} checked={enabled} onCheckedChange={next => {
                try { setSkillEnabled(skill.id, next); setError(''); }
                catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存技能状态'); }
              }} /></label>
            </div>
            <h2>{skill.name}</h2><p>{skill.description}</p>
            <div className="studio-skill-assigned">
              {skill.assigned.length ? skill.assigned.map(role => <span key={role}><MemberIcon member={role} />{STUDIO_ROLES[role].name}</span>) : '尚未分配角色'}
              {custom && <Button variant="ghost" onClick={() => setEditing(skills.find(item => item.id === skill.id))}><Pencil />编辑技能</Button>}
            </div>
          </header>
          <div className="studio-skill-body"><MessageMarkdown text={body} /></div>
        </article>}
      </div>
    </StudioPageFrame>
    {editing && <SkillEditor key={editing.id} initial={editing} exists={skills.some(item => item.id === editing.id)} onClose={() => setEditing(undefined)}
      onSave={next => { saveSkill(next); setQuery(''); choose(next.id); setEditing(undefined); }}
      onRemove={() => { removeSkill(editing.id); setQuery(''); choose(skills[0].id); setEditing(undefined); }} />}
  </>;
}
