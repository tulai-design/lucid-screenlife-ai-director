import { demoWorkspace, tulaiWorkspace } from './demoConfig';
import { TulaiModels } from './TulaiOrders';
import { rateText } from '../director/tulai';
import StudioPageFrame from './StudioPageFrame';
import StudioModal from './StudioModal';
import { CREW_ROLES, MODEL_TIER_LABELS, ROLE_PRESETS } from '../director/crewProtocol';
import { StudioModelIcon, StudioProviderIcon } from './StudioModelIcon';
import { useState } from 'react';
import { ChevronRight, Clock3, Link2, Pencil, Plug, Plus, RotateCcw, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
import { CrewPortrait } from './StudioTeam';
import type { useDirectorModels } from './useDirectorModels';
import type { useCapabilities } from './useCapabilities';

export const MODELS_PAGE_TITLE = '角色与模型';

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
    <StudioModal className="studio-timing-dialog" showCloseButton={!saving}>
      <DialogHeader>
        <DialogTitle>运行时限</DialogTitle>
        <DialogDescription>设置从下一轮群聊起生效。</DialogDescription>
      </DialogHeader>
      <form className="studio-settings-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <div className="studio-modal-body">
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
        </div>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" type="button" disabled={saving} onClick={() => { setValues({ ...DEFAULT_AGENT_TIMING }); setError(''); }}><RotateCcw size={14} /> 恢复默认</Button>
          <Button variant="ghost" type="button" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving || !isAgentTiming(values)}>{saving ? '正在保存' : '保存'}</Button>
        </DialogFooter>
      </form>
    </StudioModal>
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
  const [filter, setFilter] = useState('');
  const matches = (text: string) => text.toLowerCase().includes(filter.trim().toLowerCase());
  const visibleSkills = capabilities.skills.filter(skill => matches(`${skill.name} ${skill.description}`));
  const visibleTools = toolsForRole(role).filter(id => (!tulaiWorkspace || (capabilities.settings && !capabilities.settings.disabled.includes(id))) &&
    matches(`${DIRECTOR_TOOLS[id].name} ${DIRECTOR_TOOLS[id].description}`));

  function search(kind: string) {
    return <div className="studio-permission-filter">
      <Search size={16} aria-hidden="true" />
      <Input type="search" aria-label={`筛选${kind}`} placeholder={`搜索${kind}`} value={filter}
        onChange={event => setFilter(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
    </div>;
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <StudioModal className="studio-role-dialog" data-role={role}>
      <DialogHeader>
        <CrewPortrait role={role} />
        <DialogTitle>{definition.title}</DialogTitle>
        <DialogDescription>推荐模型 · {MODEL_TIER_LABELS[ROLE_PRESETS[role].recommendedModelTier]}</DialogDescription>
      </DialogHeader>
      <form className="studio-settings-form" onSubmit={event => {
        event.preventDefault();
        onSave({ responsibilities: skills.trim() || undefined, constraints: constraints.trim() || undefined, skillIds: capabilities.skills.filter(skill => skillIds.includes(skill.id)).map(skill => skill.id), toolIds });
      }}>
        {role === 'director' && <div className="studio-permission studio-solo-director">
          <Label htmlFor="studio-solo-director"><strong>单人导演</strong><span>关闭自动派工，仍可手动 @ 成员协作。</span></Label>
          <Switch id="studio-solo-director" aria-label="单人导演" checked={!toolIds.includes('delegate_to_member')}
            onCheckedChange={solo => setToolIds(ids => solo ? ids.filter(id => id !== 'delegate_to_member') : [...ids, 'delegate_to_member'])} />
        </div>}
        <Tabs defaultValue="skills" onValueChange={() => setFilter('')} className="studio-role-tabs">
          <TabsList aria-label="角色配置类别">
            <TabsTrigger value="skills">技能 <span>{skillIds.length}</span></TabsTrigger>
            <TabsTrigger value="tools">工具 <span>{toolIds.length}</span></TabsTrigger>
            <TabsTrigger value="brief">说明与约束</TabsTrigger>
          </TabsList>
          <TabsContent value="skills" className="studio-modal-body studio-role-permissions">
            {search('技能')}
            {!visibleSkills.length && <p className="studio-config-help" role="status">{filter ? '没有匹配的技能' : '暂无可分配的技能'}</p>}
            {visibleSkills.map(skill => {
              const disabled = capabilities.disabledSkills.includes(skill.id);
              return <div key={skill.id} className="studio-permission">
                <Label htmlFor={`role-skill-${skill.id}`}><strong>{skill.name}</strong><span>{disabled ? '已在技能库停用' : skill.description}</span></Label>
                <Switch id={`role-skill-${skill.id}`} aria-label={`分配技能 ${skill.name}`} checked={skillIds.includes(skill.id)} disabled={disabled}
                  onCheckedChange={checked => setSkillIds(ids => checked ? [...ids, skill.id] : ids.filter(id => id !== skill.id))} />
              </div>;
            })}
          </TabsContent>
          <TabsContent value="tools" className="studio-modal-body studio-role-permissions">
            {search('工具')}
            {!visibleTools.length && <p className="studio-config-help" role="status">没有匹配的工具</p>}
            {visibleTools.map(id => {
              const tool = tulaiWorkspace && id === 'save_asset'
                ? { name: '准备与登记素材', description: '起草素材供你确认，或登记已入库的文件。' }
                : DIRECTOR_TOOLS[id];
              const disabled = settings?.disabled.includes(id);
              return <div key={id} className="studio-permission">
                <Label htmlFor={`role-tool-${id}`}><strong>{tool.name}</strong><span>{disabled ? '已在工具页停用' : PROJECT_READ_TOOLS.includes(id) ? '项目内所有成员均可查阅' : connectionReady(settings, id) ? tool.description : '待配置服务'}</span></Label>
                <Switch id={`role-tool-${id}`} aria-label={`授权工具 ${tool.name}`} checked={toolIds.includes(id)} disabled={disabled || PROJECT_READ_TOOLS.includes(id)}
                  onCheckedChange={checked => setToolIds(ids => checked ? [...ids, id] : ids.filter(item => item !== id))} />
              </div>;
            })}
          </TabsContent>
          <TabsContent value="brief" className="studio-modal-body studio-role-brief">
            <Label htmlFor="studio-role-skills">补充职责</Label><p className="studio-role-default">{definition.skills}</p>
            <Textarea id="studio-role-skills" value={skills} maxLength={ROLE_INSTRUCTION_LIMIT} placeholder="添加需要使用的创作方法或交付要求" onChange={event => setSkills(event.target.value)} />
            <Label htmlFor="studio-role-constraints">补充约束</Label><p className="studio-role-default">{definition.constraints}</p>
            <Textarea id="studio-role-constraints" value={constraints} maxLength={ROLE_INSTRUCTION_LIMIT} placeholder="添加项目约定或创作限制" onChange={event => setConstraints(event.target.value)} />
          </TabsContent>
        </Tabs>
        <DialogFooter><Button variant="ghost" type="button" onClick={onClose}>取消</Button><Button type="submit">保存设置</Button></DialogFooter>
      </form>
    </StudioModal>
  </Dialog>;
}

export default function ModelsPage({ models, capabilities }: { models: ReturnType<typeof useDirectorModels>; capabilities: ReturnType<typeof useCapabilities> }) {
  const [editing, setEditing] = useState<{ profile?: ModelProfile; provider?: ModelProviderId }>();
  const [editingRole, setEditingRole] = useState<StudioRole>();
  const [editingTiming, setEditingTiming] = useState(false);
  const [timingSaved, setTimingSaved] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<ModelProfile>();
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState<{ role: StudioRole; revision: number }>();
  const fallback = tulaiWorkspace ? undefined : models.profiles.find(profile => profile.configured) ?? models.profiles[0];
  const byId = (id: string) => models.profiles.find(profile => profile.id === id);
  const director = models.roles.director?.profileId ? byId(models.roles.director.profileId) : fallback;
  const following = SPECIALIST_ROLES.filter(role => !models.roles[role]?.profileId);
  const followHint = following.length ? `${following.length} 位成员跟随导演` : '所有成员独立选择模型';
  const timing = capabilities.settings?.agentTiming;

  async function remove(profile: ModelProfile) {
    setBusy(true);
    setError('');
    try { await models.remove(profile.id); setRemoving(undefined); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法移除模型'); }
    finally { setBusy(false); }
  }

  return <>
    <StudioPageFrame className="studio-models-page" title={MODELS_PAGE_TITLE}
      tools={<small className="studio-model-overview" aria-live="polite">{followHint}</small>}
      action={!tulaiWorkspace && <Button className="studio-page-action" variant="secondary" onClick={() => setEditing({})} disabled={demoWorkspace || !models.available}><Plus />添加模型</Button>}>
      <div className="studio-model-layout" data-empty={!models.profiles.length}>
        <section className="studio-model-crew" aria-label="制作团队">
          <h2 className="studio-page-subheading">制作团队 <small aria-live="polite">{followHint}</small></h2>
          {CREW_ROLES.map((role, index) => {
            const entry = STUDIO_ROLES[role];
            const assigned = models.roles[role]?.profileId;
            const inherits = role !== 'director' && !assigned;
            const profile = assigned ? byId(assigned) : director;
            const label = profile?.label ?? (tulaiWorkspace ? (assigned || models.roles.director?.profileId ? '档位不可用' : '选择档位') :
              assigned || models.roles.director?.profileId ? '配置待连接' : '未配置模型');
            const mode = inherits ? '跟随导演' : assigned ? '独立指定' : tulaiWorkspace ? '图来 AI' : '自动选择';
            const changed = change?.role === role || (change?.role === 'director' && inherits);
            return <div className="studio-role-row" data-role={role} data-follows={inherits} key={role}>
              <Button variant="ghost" className="studio-role-edit" aria-label={`配置${entry.name}角色`} title={`配置${entry.name}的技能、工具和职责`}
                onClick={() => setEditingRole(role)}>
                <CrewPortrait role={role} />
                <span className="studio-role-name">
                  <strong>{entry.title}</strong><strong className="studio-role-short">{entry.name}</strong>
                  <small>{entry.description}</small>
                </span>
                <SlidersHorizontal size={16} />
              </Button>
              <Select disabled={tulaiWorkspace && !models.profiles.length} value={assigned || 'auto'} onValueChange={value => {
                models.configureRole(role, { profileId: value === 'auto' ? undefined : value });
                setChange(previous => ({ role, revision: (previous?.revision ?? 0) + 1 }));
              }}>
                <SelectTrigger aria-label={`${entry.name}模型`} className="studio-role-select" title={`${mode} · ${label}${profile ? ` · ${profile.model}` : ''}`}>
                  {change && changed && <span key={change.revision} className="studio-model-ripple" aria-hidden="true"
                    style={{ animationDelay: `${change.role === 'director' ? index * 58 : 0}ms` }} />}
                  <SelectValue>
                    {profile ? <StudioModelIcon model={profile.model} size={19} /> : <Plug size={18} />}
                    <span className="studio-assigned-model"><strong>{label}</strong>
                      <small data-pending={profile && !profile.configured}>{inherits && <Link2 size={12} />}{mode}{profile && !profile.configured && ' · 待连接'}</small>
                    </span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent position="popper" align="end" className="studio-model-options studio-settings-options">
                  <SelectItem value="auto">{role === 'director' ? tulaiWorkspace ? '暂不选择' : `自动选择${fallback ? ` · ${fallback.label}` : ''}` : `跟随导演${director ? ` · ${director.label}` : ''}`}</SelectItem>
                  {assigned && !profile && <SelectItem value={assigned} disabled={tulaiWorkspace}>{tulaiWorkspace ? '档位不可用' : '配置待连接'}</SelectItem>}
                  {models.profiles.map(item => <SelectItem value={item.id} key={item.id} textValue={item.label}>
                    <span className="studio-model-choice"><StudioModelIcon model={item.model} size={16} />{item.label}{item.tulai && ' · ' + rateText(item.tulai.rate)}{!item.configured && '（待连接）'}</span>
                  </SelectItem>)}
                </SelectContent>
              </Select>
            </div>;
          })}
          <p className="studio-model-note">角色分配仅保存在当前浏览器。</p>
        </section>
        {tulaiWorkspace ? <TulaiModels models={models} /> : <div className="studio-model-services">
          <section aria-label="模型配置">
            <h2 className="studio-page-subheading">我的模型 <small>{models.profiles.length}</small></h2>
            {!models.available && <p className="studio-model-note" role={models.connectionError ? 'alert' : 'status'}>{models.connectionError || '正在读取模型配置…'}</p>}
            {!models.profiles.length && models.available && <p className="studio-model-note">先为导演添加模型，其他成员会自动跟随。请选择支持工具调用的模型，美术还需要图像输入能力。</p>}
            {models.profiles.map(profile => {
              const capacity = profile.contextWindow ? `${profile.contextWindow.toLocaleString()} Token` : '容量未配置';
              const description = [profile.baseUrl, capacity, profile.contextWindowSource,
                profile.reasoningEffort && supportedEffort(profile, profile.reasoningEffort) && `思考${REASONING_LABELS[profile.reasoningEffort]}`].filter(Boolean).join(' · ');
              return <div className="studio-model-entry" key={profile.id}>
                <Button variant="ghost" disabled={demoWorkspace || !models.available} title={description} aria-label={`${profile.configured ? '编辑' : '连接'} ${profile.label}`} onClick={() => setEditing({ profile })}>
                  <StudioModelIcon model={profile.model} size={24} />
                  <span><strong>{profile.label}</strong><small>{profile.model}</small></span>
                  {profile.configured ? <Pencil size={15} /> : <span className="studio-model-pending"><Plug size={14} />待连接</span>}
                </Button>
                <Button size="icon" variant="ghost" className="studio-danger-ghost" disabled={demoWorkspace} onClick={() => { setError(''); setRemoving(profile); }} title={`移除 ${profile.label}`} aria-label={`移除 ${profile.label}`}><Trash2 size={15} /></Button>
              </div>;
            })}
          </section>
          <section aria-label="快捷配置供应商">
            <h2 className="studio-page-subheading">快捷添加</h2>
            <div className="studio-provider-presets">
              {MODEL_PROVIDER_IDS.map(provider => <Button key={provider} variant="ghost" disabled={demoWorkspace || !models.available}
                onClick={() => setEditing({ provider })}><StudioProviderIcon provider={provider} />{MODEL_PROVIDERS[provider].name}</Button>)}
            </div>
            <p className="studio-model-note">{demoWorkspace ? '可试用角色分工和模型切换。连接自己的模型请进入正式导演台。' : '模型和 API Key 由导演服务保存。'}</p>
          </section>
          <section aria-label="运行时限">
            <Button variant="ghost" className="studio-timing-button" disabled={!timing} onClick={() => { setTimingSaved(false); setEditingTiming(true); }}>
              <Clock3 size={19} />
              <span><strong>运行时限</strong>
                <small>{timing ? `无进展 ${timing.modelIdleSeconds} 秒 · 单次派工 ${timing.memberMaxMinutes} 分钟 · 整轮 ${timing.roundMaxMinutes} 分钟`
                  : capabilities.settings ? '当前导演服务不支持配置时限' : capabilities.toolError || '正在读取运行时限…'}</small>
              </span>
              <ChevronRight size={16} />
            </Button>
            {timingSaved && <p className="studio-model-note" role="status">已保存，从下一轮群聊起生效。</p>}
          </section>
        </div>}
      </div>
    </StudioPageFrame>
    {removing && <Dialog open onOpenChange={open => { if (!open && !busy) setRemoving(undefined); }}>
      <StudioModal className="studio-delete-dialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>移除「{removing.label}」？</DialogTitle>
          <DialogDescription>
            {models.available ? '将从导演服务和当前浏览器移除这项配置。' : '导演服务未连接，只会移除当前浏览器的记录。'}
            {models.roles.director?.profileId === removing.id && '导演会恢复自动选择。'}
            {SPECIALIST_ROLES.some(role => models.roles[role]?.profileId === removing.id) && '指定它的成员会重新跟随导演。'}
          </DialogDescription>
        </DialogHeader>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={() => setRemoving(undefined)}>取消</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void remove(removing)}>{busy ? '正在移除' : '移除模型'}</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>}
    {editing && <ModelDialog initial={editing.profile} preset={editing.provider} profiles={models.profiles} available={models.available} onClose={() => setEditing(undefined)} onChange={models.upsert} />}
    {editingTiming && timing && <AgentTimingDialog timing={timing} onSave={async value => {
      await capabilities.updateTools({ type: 'agent-timing', timing: value });
      setTimingSaved(true);
    }} onClose={() => setEditingTiming(false)} />}
    {editingRole && <RoleDialog role={editingRole} instructions={models.roles[editingRole]} capabilities={capabilities} onClose={() => setEditingRole(undefined)} onSave={instructions => {
      models.configureRole(editingRole, instructions);
      setEditingRole(undefined);
    }} />}
  </>;
}
