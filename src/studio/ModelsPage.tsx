import { useState } from 'react';
import { Plus, Settings2, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ROLE_INSTRUCTION_LIMIT, SPECIALIST_ROLES, STUDIO_ROLES, type ModelProfile, type RoleConfig, type StudioRole } from '../director/agentProtocol';
import { DIRECTOR_TOOLS, connectionReady, selectedRoleTools, toolsForRole } from '../director/capabilities';
import { MODEL_PROVIDERS, MODEL_PROVIDER_IDS, type ModelProviderId } from '../director/modelProviders';
import ModelDialog from './ModelDialog';
import { MemberIcon } from './StudioTeam';
import type { useDirectorModels } from './useDirectorModels';
import type { useCapabilities } from './useCapabilities';

function RoleDialog({ role, instructions, capabilities, onSave, onClose }: {
  role: StudioRole;
  instructions?: RoleConfig;
  capabilities: ReturnType<typeof useCapabilities>;
  onSave(value: RoleConfig): void;
  onClose(): void;
}) {
  const [skills, setSkills] = useState(instructions?.skills ?? '');
  const [constraints, setConstraints] = useState(instructions?.constraints ?? '');
  const [skillIds, setSkillIds] = useState(instructions?.skillIds ?? []);
  const [toolIds, setToolIds] = useState(() => selectedRoleTools(role, instructions?.toolIds));
  const { settings } = capabilities;
  const definition = STUDIO_ROLES[role];

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-role-dialog studio-capability-dialog">
      <DialogHeader><DialogTitle>{definition.name} · 角色配置</DialogTitle><DialogDescription>{definition.description}</DialogDescription></DialogHeader>
      <form className="studio-dialog-form" onSubmit={event => {
        event.preventDefault();
        onSave({ skills: skills.trim() || undefined, constraints: constraints.trim() || undefined, skillIds: capabilities.skills.filter(skill => skillIds.includes(skill.id)).map(skill => skill.id), toolIds });
      }}>
        <Tabs defaultValue="skills" className="studio-role-tabs">
          <TabsList className="studio-tabs" aria-label="角色配置类别">
            <TabsTrigger value="skills">技能 <span>{skillIds.length}</span></TabsTrigger>
            <TabsTrigger value="tools">工具 <span>{toolIds.length}</span></TabsTrigger>
            <TabsTrigger value="brief">说明与约束</TabsTrigger>
          </TabsList>
          <TabsContent value="skills" className="studio-role-permissions">
            {capabilities.skills.map(skill => {
              const disabled = capabilities.disabledSkills.includes(skill.id);
              return <div key={skill.id} className="studio-permission">
                <div><strong>{skill.name}</strong><p>{disabled ? '已在技能库停用' : skill.description}</p></div>
                <Switch aria-label={`分配技能 ${skill.name}`} checked={skillIds.includes(skill.id)} disabled={disabled}
                  onCheckedChange={checked => setSkillIds(ids => checked ? [...ids, skill.id] : ids.filter(id => id !== skill.id))} />
              </div>;
            })}
          </TabsContent>
          <TabsContent value="tools" className="studio-role-permissions">
            {toolsForRole(role).map(id => {
              const tool = DIRECTOR_TOOLS[id];
              const disabled = settings?.disabled.includes(id);
              return <div key={id} className="studio-permission">
                <div><strong>{tool.name}</strong><p>{disabled ? '已在工具页停用' : connectionReady(settings, id) ? tool.description : '待配置服务'}</p></div>
                <Switch aria-label={`授权工具 ${tool.name}`} checked={toolIds.includes(id)} disabled={disabled}
                  onCheckedChange={checked => setToolIds(ids => checked ? [...ids, id] : ids.filter(item => item !== id))} />
              </div>;
            })}
          </TabsContent>
          <TabsContent value="brief" className="studio-role-brief">
            <Label htmlFor="studio-role-skills">补充技能</Label><p className="studio-role-default">{definition.skills}</p>
            <Textarea id="studio-role-skills" value={skills} maxLength={ROLE_INSTRUCTION_LIMIT} placeholder="添加需要使用的创作方法或交付要求" onChange={event => setSkills(event.target.value)} />
            <Label htmlFor="studio-role-constraints">补充约束</Label><p className="studio-role-default">{definition.constraints}</p>
            <Textarea id="studio-role-constraints" value={constraints} maxLength={ROLE_INSTRUCTION_LIMIT} placeholder="添加项目约定或创作限制" onChange={event => setConstraints(event.target.value)} />
          </TabsContent>
        </Tabs>
        <DialogFooter><Button variant="outline" type="button" onClick={onClose}>取消</Button><Button type="submit">保存职责</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function ModelsPage({ models, capabilities }: { models: ReturnType<typeof useDirectorModels>; capabilities: ReturnType<typeof useCapabilities> }) {
  const [editing, setEditing] = useState<{ profile?: ModelProfile; provider?: ModelProviderId }>();
  const [editingRole, setEditingRole] = useState<StudioRole>();
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string>();
  const fallback = models.profiles.find(profile => profile.configured);

  async function remove(id: string) {
    setRemoving(id);
    setError('');
    try { await models.remove(id); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法移除模型'); }
    finally { setRemoving(undefined); }
  }

  return <section className="studio-index">
    <header className="studio-index-heading">
      <div><Settings2 size={22} /><h1>模型设置</h1><p>为创作群里的每个角色配置模型、技能和工具。</p></div>
      <Button onClick={() => setEditing({})} disabled={!models.available}><Plus size={17} /> 添加模型</Button>
    </header>
    <div className="studio-provider-presets" aria-label="快捷配置供应商">
      {MODEL_PROVIDER_IDS.map(provider => <Button key={provider} variant="outline" disabled={!models.available}
        onClick={() => setEditing({ provider })}><Plus size={14} /> {MODEL_PROVIDERS[provider].name}</Button>)}
    </div>
    <section className="studio-index-section" aria-label="模型配置">
      <h2>模型配置</h2>
      {!models.available && <p className="studio-index-empty" role={models.connectionError ? 'alert' : 'status'}>{models.connectionError || '正在读取模型配置…'}</p>}
      {!models.profiles.length && models.available && <p className="studio-index-empty">添加 Chat Completions 模型。使用工具的角色需要支持工具调用，视觉读取图片需要图像输入能力。</p>}
      {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      {models.profiles.map(profile => <div className="studio-profile-row" key={profile.id}>
        <div><strong>{profile.label}</strong><code>{profile.model}</code><p title={profile.baseUrl}>{profile.baseUrl}</p></div>
        <span className="studio-profile-state" data-connected={profile.configured}>{profile.configured ? '已配置' : '待连接'}</span>
        <Button size="sm" variant="outline" disabled={!models.available} onClick={() => setEditing({ profile })}>{profile.configured ? '编辑' : '连接'}</Button>
        <Button size="sm" variant="ghost" disabled={Boolean(removing)} onClick={() => void remove(profile.id)} aria-label={`移除 ${profile.label}`}>移除</Button>
      </div>)}
    </section>
    <section className="studio-index-section" aria-label="角色与模型">
      <h2>角色与模型</h2>
      {(['director', ...SPECIALIST_ROLES] as const).map(role => {
        const entry = STUDIO_ROLES[role];
        const assigned = models.roles[role]?.profileId;
        return <div className="studio-profile-row studio-role-row" data-role={role} key={role}>
          <div className="studio-role-name"><MemberIcon member={role} /><div><strong>{entry.name}</strong><p>{entry.description}</p></div></div>
          <Select value={assigned || 'auto'} onValueChange={value => models.configureRole(role, { profileId: value === 'auto' ? undefined : value })}>
            <SelectTrigger aria-label={`${entry.name}模型`} className="studio-default-select"><SelectValue /></SelectTrigger>
            <SelectContent className="studio-model-options">
              <SelectItem value="auto">{role === 'director' ? fallback ? `自动 · ${fallback.label}` : '自动选择' : '跟随导演'}</SelectItem>
              {assigned && !models.profiles.some(profile => profile.id === assigned) && <SelectItem value={assigned}>配置待连接</SelectItem>}
              {models.profiles.map(profile => <SelectItem value={profile.id} key={profile.id}>{profile.label}{profile.configured ? '' : '（待连接）'}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" className="studio-role-edit" aria-label={`配置${entry.name}角色`} onClick={() => setEditingRole(role)}><SlidersHorizontal size={15} /><span>角色配置</span></Button>
        </div>;
      })}
    </section>
    <p className="studio-index-foot">角色分配保存在当前浏览器。模型配置和 API Key 保存在导演服务的配置目录。</p>
    {editing && <ModelDialog initial={editing.profile} preset={editing.provider} profiles={models.profiles} available={models.available} onClose={() => setEditing(undefined)} onChange={models.upsert} />}
    {editingRole && <RoleDialog role={editingRole} instructions={models.roles[editingRole]} capabilities={capabilities} onClose={() => setEditingRole(undefined)} onSave={instructions => {
      models.configureRole(editingRole, instructions);
      setEditingRole(undefined);
    }} />}
  </section>;
}
