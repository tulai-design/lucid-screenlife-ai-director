import { MODEL_TIER_LABELS, ROLE_PRESETS } from '../director/crewProtocol';
import { StudioModelIcon, StudioProviderIcon } from './StudioModelIcon';
import { useState } from 'react';
import { Check, Clock3, Pencil, Plug, Plus, RotateCcw, Settings2, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ROLE_INSTRUCTION_LIMIT, SPECIALIST_ROLES, STUDIO_ROLES, type ModelProfile, type RoleConfig, type StudioRole } from '../director/agentProtocol';
import {
  AGENT_TIMING_RANGES, DEFAULT_AGENT_TIMING, DIRECTOR_TOOLS, PROJECT_READ_TOOLS, connectionReady, isAgentTiming, selectedRoleSkills, selectedRoleTools, toolsForRole,
  type AgentTiming,
} from '../director/capabilities';
import { MODEL_PROVIDERS, MODEL_PROVIDER_IDS, type ModelProviderId } from '../director/modelProviders';
import { REASONING_LABELS, supportedEffort } from '../director/modelReasoning';
import ModelDialog from './ModelDialog';
import { MemberIcon } from './StudioTeam';
import type { useDirectorModels } from './useDirectorModels';
import type { useCapabilities } from './useCapabilities';

const TIMING_FIELDS = [
  { key: 'modelIdleSeconds', label: '模型无进展时限（秒）', help: '收到正文、思考或工具参数时重新计时。实际执行工具期间，使用工具自身的时限。' },
  { key: 'memberMaxMinutes', label: '子 Agent 单次派工上限（分钟）', help: '从派工开始计时，包含等待你确认和媒体生成的时间。长视频任务请留足时间。' },
  { key: 'roundMaxMinutes', label: '整轮群聊上限（分钟）', help: '从本轮开始计时，涵盖导演和子 Agent。达到上限会停止本轮等待，已提交的生成任务仍可能在服务商处运行。' },
] as const;

function AgentTimingDialog({ timing, onSave, onClose }: {
  timing: AgentTiming;
  onSave(timing: AgentTiming): Promise<void>;
  onClose(): void;
}) {
  const [values, setValues] = useState(timing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (saving || !isAgentTiming(values)) return;
    setSaving(true);
    setError('');
    try {
      await onSave(values);
      onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存运行时限'); }
    finally { setSaving(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent className="studio-dialog studio-capability-dialog" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>配置运行时限</DialogTitle>
        <DialogDescription>导演服务保存这些设置，从下一轮群聊起生效。</DialogDescription>
      </DialogHeader>
      <form className="studio-dialog-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        {TIMING_FIELDS.map(({ key, label, help }) => {
          const id = `studio-agent-${key}`;
          return <div className="studio-agent-timing-field" key={key}>
            <Label htmlFor={id}>{label}</Label>
            <Input id={id} type="number" step={1} {...AGENT_TIMING_RANGES[key]} value={Number.isFinite(values[key]) ? values[key] : ''}
              aria-describedby={`${id}-help`} required disabled={saving}
              onChange={event => { setValues({ ...values, [key]: event.target.valueAsNumber }); setError(''); }} />
            <p className="studio-config-help" id={`${id}-help`}>{help}</p>
          </div>;
        })}
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" type="button" disabled={saving} onClick={() => { setValues({ ...DEFAULT_AGENT_TIMING }); setError(''); }}><RotateCcw size={14} /> 恢复默认值</Button>
          <Button variant="outline" type="button" disabled={saving} onClick={onClose}><X size={14} /> 取消</Button>
          <Button type="submit" disabled={saving || !isAgentTiming(values)}><Check size={14} /> {saving ? '正在保存' : '保存配置'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function RoleDialog({ role, instructions, capabilities, onSave, onClose }: {
  role: StudioRole;
  instructions?: RoleConfig;
  capabilities: ReturnType<typeof useCapabilities>;
  onSave(value: RoleConfig): void;
  onClose(): void;
}) {
  const [skills, setSkills] = useState(instructions?.responsibilities ?? '');
  const [constraints, setConstraints] = useState(instructions?.constraints ?? '');
  const [skillIds, setSkillIds] = useState(selectedRoleSkills(role, instructions?.skillIds));
  const [toolIds, setToolIds] = useState(() => selectedRoleTools(role, instructions?.toolIds));
  const { settings } = capabilities;
  const definition = STUDIO_ROLES[role];

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-role-dialog studio-capability-dialog">
      <DialogHeader><DialogTitle>{definition.name} · 角色配置</DialogTitle><DialogDescription>{definition.description}</DialogDescription></DialogHeader>
      <form className="studio-dialog-form" onSubmit={event => {
        event.preventDefault();
        onSave({ responsibilities: skills.trim() || undefined, constraints: constraints.trim() || undefined, skillIds: capabilities.skills.filter(skill => skillIds.includes(skill.id)).map(skill => skill.id), toolIds });
      }}>
        {role === 'director' && <div className="studio-profile-row">
          <div><strong>单人导演</strong><p>关闭自动派工，导演使用自己已获授权的工具。手动点名仍可协作。</p></div>
          <Switch aria-label="单人导演" checked={!toolIds.includes('delegate_to_member')}
            onCheckedChange={solo => setToolIds(ids => solo ? ids.filter(id => id !== 'delegate_to_member') : [...ids, 'delegate_to_member'])} />
        </div>}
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
                <div><strong>{tool.name}</strong><p>{disabled ? '已在工具页停用' : PROJECT_READ_TOOLS.includes(id) ? '项目内所有成员均可查阅' : connectionReady(settings, id) ? tool.description : '待配置服务'}</p></div>
                <Switch aria-label={`授权工具 ${tool.name}`} checked={toolIds.includes(id)} disabled={disabled || PROJECT_READ_TOOLS.includes(id)}
                  onCheckedChange={checked => setToolIds(ids => checked ? [...ids, id] : ids.filter(item => item !== id))} />
              </div>;
            })}
          </TabsContent>
          <TabsContent value="brief" className="studio-role-brief">
            <Label htmlFor="studio-role-skills">补充职责</Label><p className="studio-role-default">{definition.skills}</p>
            <Textarea id="studio-role-skills" value={skills} maxLength={ROLE_INSTRUCTION_LIMIT} placeholder="添加需要使用的创作方法或交付要求" onChange={event => setSkills(event.target.value)} />
            <Label htmlFor="studio-role-constraints">补充约束</Label><p className="studio-role-default">{definition.constraints}</p>
            <Textarea id="studio-role-constraints" value={constraints} maxLength={ROLE_INSTRUCTION_LIMIT} placeholder="添加项目约定或创作限制" onChange={event => setConstraints(event.target.value)} />
          </TabsContent>
        </Tabs>
        <DialogFooter><Button variant="outline" type="button" onClick={onClose}><X size={14} /> 取消</Button><Button type="submit"><Check size={14} /> 保存职责</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function ModelsPage({ models, capabilities }: { models: ReturnType<typeof useDirectorModels>; capabilities: ReturnType<typeof useCapabilities> }) {
  const [editing, setEditing] = useState<{ profile?: ModelProfile; provider?: ModelProviderId }>();
  const [editingRole, setEditingRole] = useState<StudioRole>();
  const [editingTiming, setEditingTiming] = useState(false);
  const [timingSaved, setTimingSaved] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string>();
  const fallback = models.profiles.find(profile => profile.configured);
  const timing = capabilities.settings?.agentTiming;

  async function remove(id: string) {
    setRemoving(id);
    setError('');
    try { await models.remove(id); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法移除模型'); }
    finally { setRemoving(undefined); }
  }

  return <section className="studio-index studio-models-page">
    <header className="studio-index-heading">
      <div><Settings2 size={22} /><h1>模型</h1></div>
      <Button size="sm" onClick={() => setEditing({})} disabled={!models.available}><Plus size={17} /> 添加模型</Button>
    </header>
    <div className="studio-index-body">
    <div className="studio-provider-bar" aria-label="快捷配置供应商">
      <span className="studio-provider-label">快捷添加</span>
      <div className="studio-provider-presets">
        {MODEL_PROVIDER_IDS.map(provider => <Button key={provider} variant="outline" disabled={!models.available}
          onClick={() => setEditing({ provider })}><StudioProviderIcon provider={provider} /> {MODEL_PROVIDERS[provider].name}</Button>)}
      </div>
    </div>
    <section className="studio-index-section" aria-label="模型配置">
      <h2>模型配置 <small>{models.profiles.length}</small></h2>
      {!models.available && <p className="studio-index-empty" role={models.connectionError ? 'alert' : 'status'}>{models.connectionError || '正在读取模型配置…'}</p>}
      {!models.profiles.length && models.available && <p className="studio-index-empty">使用工具的角色需要支持工具调用，美术读取图片需要图像输入能力。</p>}
      {error && <p className="studio-dialog-error" role="alert">{error}</p>}
      {models.profiles.map(profile => <div className="studio-profile-row" key={profile.id}>
        <div className="studio-profile-identity"><StudioModelIcon model={profile.model} size={22} /><div><strong>{profile.label}</strong><code>{profile.model}</code><p title={profile.baseUrl}>{profile.baseUrl} · {profile.contextWindow !== undefined ? `${profile.contextWindow.toLocaleString()} Token` : '容量未配置'}
          {profile.contextWindowSource && ` · ${profile.contextWindowSource}`}
          {profile.reasoningEffort && supportedEffort(profile, profile.reasoningEffort) && ` · 思考${REASONING_LABELS[profile.reasoningEffort]}`}</p></div></div>
        <span className="studio-profile-state" data-connected={profile.configured}>{profile.configured ? '已配置' : '待连接'}</span>
        <Button size="sm" variant="outline" disabled={!models.available} onClick={() => setEditing({ profile })}>
          {profile.configured ? <><Pencil size={13} /> 编辑</> : <><Plug size={13} /> 连接</>}
        </Button>
        <Button size="icon-sm" variant="ghost" className="studio-danger-ghost" disabled={Boolean(removing)} onClick={() => void remove(profile.id)} title={`移除 ${profile.label}`} aria-label={`移除 ${profile.label}`}><Trash2 size={15} /></Button>
      </div>)}
    </section>
    <section className="studio-index-section" aria-label="角色与模型">
      <h2>角色与模型 <small>{SPECIALIST_ROLES.length + 1}</small></h2>
      {(['director', ...SPECIALIST_ROLES] as const).map(role => {
        const entry = STUDIO_ROLES[role];
        const assigned = models.roles[role]?.profileId;
        return <div className="studio-profile-row studio-role-row" data-role={role} key={role}>
          <div className="studio-role-name"><MemberIcon member={role} /><div><strong>{entry.name}</strong><p>{entry.description}</p><small>建议模型：{MODEL_TIER_LABELS[ROLE_PRESETS[role].recommendedModelTier]}</small></div></div>
          <Select value={assigned || 'auto'} onValueChange={value => models.configureRole(role, { profileId: value === 'auto' ? undefined : value })}>
            <SelectTrigger aria-label={`${entry.name}模型`} className="studio-default-select"><SelectValue /></SelectTrigger>
            <SelectContent className="studio-model-options">
              <SelectItem value="auto">{role === 'director' ? fallback ? `自动 · ${fallback.label}` : '自动选择' : '跟随导演'}</SelectItem>
              {assigned && !models.profiles.some(profile => profile.id === assigned) && <SelectItem value={assigned}>配置待连接</SelectItem>}
              {models.profiles.map(profile => <SelectItem value={profile.id} key={profile.id} textValue={profile.label}><span className="studio-model-choice"><StudioModelIcon model={profile.model} size={16} />{profile.label}{profile.configured ? '' : '（待连接）'}</span></SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" className="studio-role-edit" aria-label={`配置${entry.name}角色`} onClick={() => setEditingRole(role)}><SlidersHorizontal size={15} /><span>角色配置</span></Button>
        </div>;
      })}
    </section>
    <section className="studio-index-section studio-timing-card" aria-label="运行时限">
      <div className="studio-capability-row">
        <span className="studio-capability-icon"><Clock3 size={19} aria-hidden="true" /></span>
        <div className="studio-capability-copy">
          <h2>运行时限</h2>
          {timing ? <div className="studio-timing-pills">
            <span>无进展 <strong>{timing.modelIdleSeconds} 秒</strong></span>
            <span>子 Agent <strong>{timing.memberMaxMinutes} 分钟</strong></span>
            <span>整轮 <strong>{timing.roundMaxMinutes} 分钟</strong></span>
          </div>
            : <p>{capabilities.settings ? '当前导演服务版本尚不支持设置运行时限' : capabilities.toolError || '正在读取运行时限…'}</p>}
        </div>
        <Button variant="outline" size="sm" disabled={!timing} onClick={() => { setTimingSaved(false); setEditingTiming(true); }}><SlidersHorizontal size={14} /> 配置时限</Button>
      </div>
      {timingSaved && <p className="studio-config-help" role="status">已保存，从下一轮群聊起生效。</p>}
    </section>
    <p className="studio-index-foot">角色分配保存在当前浏览器。模型配置和 API Key 保存在导演服务的配置目录。</p>
    </div>
    {editing && <ModelDialog initial={editing.profile} preset={editing.provider} profiles={models.profiles} available={models.available} onClose={() => setEditing(undefined)} onChange={models.upsert} />}
    {editingTiming && timing && <AgentTimingDialog timing={timing} onSave={async value => {
      await capabilities.updateTools({ type: 'agent-timing', timing: value });
      setTimingSaved(true);
    }} onClose={() => setEditingTiming(false)} />}
    {editingRole && <RoleDialog role={editingRole} instructions={models.roles[editingRole]} capabilities={capabilities} onClose={() => setEditingRole(undefined)} onSave={instructions => {
      models.configureRole(editingRole, instructions);
      setEditingRole(undefined);
    }} />}
  </section>;
}
