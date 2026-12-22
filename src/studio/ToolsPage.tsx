import { demoWorkspace, tulaiWorkspace } from './demoConfig';
import CustomVoiceManager from './CustomVoiceManager';
import StudioPageFrame from './StudioPageFrame';
import StudioModal from './StudioModal';
import { CatalogSearch } from './StudioCatalog';
import StarterIcon from './StarterIcon';
import { CREW_ROLES } from '../director/crewProtocol';
import { useEffect, useId, useRef, useState } from 'react';
import { AudioLines, FileCode2, RotateCcw, Settings2, Trash2, Users, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfigInput } from './ConfigInput';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  DIRECTOR_TOOLS, IMAGE_MODELS, IMAGE_RESOLUTIONS, IMAGE_VERSIONS, SEARCH_NAMES, SEARCH_SERVICES, TOOL_IDS, connectionReady, isSearchService, selectedRoleTools,
  type DirectorToolId, type ImageOptions, type ToolSettingChange, type ToolSettings,
} from '../director/capabilities';
import { STUDIO_ROLES, type RoleSettings } from '../director/agentProtocol';
import { MODEL_PROVIDERS } from '../director/modelProviders';
import type { useCapabilities } from './useCapabilities';

const services = ['web_search', 'generate_image', 'generate_media', 'generate_speech'] as const;
type ExternalTool = typeof services[number];
const filters = ['全部', '外部服务', '项目工具', '团队协作', '已停用'] as const;

// Offline demos have no endpoint. A missing host must not prevent the tool list from rendering.
function serviceHost(baseUrl?: string) {
  if (!baseUrl) return '';
  try { return new URL(baseUrl).host; }
  catch { return ''; }
}

function ServiceIcon({ id }: { id: ExternalTool }) {
  const gradient = useId();
  if (id !== 'web_search') return <StarterIcon role={id === 'generate_image' ? 'art_director' : id === 'generate_speech' ? 'sound_designer' : 'cinematographer'} />;
  return <svg className="studio-starter-icon" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs><linearGradient id={gradient} x1=".1" x2=".88" y1=".1" y2="1">
      <stop stopColor="#90f9df" /><stop offset=".54" stopColor="#18baca" /><stop offset="1" stopColor="#3477ed" />
    </linearGradient></defs>
    <circle cx="18" cy="18" r="16" fill={`url(#${gradient})`} />
    <path d="M3 16h30M5 24h22M18 3C9 9 9 26 18 33C27 26 27 9 18 3Z" stroke="#efffff" strokeWidth="2" opacity=".72" />
    <path d="m31 31 6 6" stroke="#5ba3ff" strokeWidth="5" strokeLinecap="round" />
    <circle cx="26" cy="26" r="8" fill="#348ae0" fillOpacity=".76" stroke="#c5f4ff" strokeWidth="3" />
  </svg>;
}

function ServiceDialog({ tool, settings, update, onClose }: {
  tool: ExternalTool;
  settings: ToolSettings;
  update(change: ToolSettingChange): Promise<void>;
  onClose(): void;
}) {
  const [service, setService] = useState(settings.searchService);
  const [searchUrl, setSearchUrl] = useState(settings.search[service].baseUrl);
  const [imageUrl, setImageUrl] = useState(settings.image.baseUrl);
  const [image, setImage] = useState<ImageOptions>(settings.image);
  const [key, setKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const search = tool === 'web_search';
  const fish = tool === 'generate_speech';
  const hasKey = fish ? settings.fish?.hasKey : search ? settings.search[service].hasKey && settings.search[service].baseUrl === searchUrl.trim() : settings.image.hasKey;

  async function save() {
    setSaving(true);
    setError('');
    try {
      await update(fish ? { type: 'fish-config', apiKey: key, clearKey } : search ? { type: 'search-config', service, baseUrl: searchUrl, apiKey: key, clearKey }
        : { type: 'image-config', baseUrl: imageUrl, options: image, apiKey: key, clearKey });
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法保存服务');
    } finally { setSaving(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <StudioModal className="studio-service-dialog" showCloseButton={!saving}>
      <DialogHeader>
        <DialogTitle><ServiceIcon id={tool} />{fish ? '配置 Fish Audio' : search ? '配置搜索服务' : tool === 'generate_media' ? '配置 APIMart 媒体生成' : '配置 APIMart 生图'}</DialogTitle>
        <DialogDescription>{fish ? '密钥由导演服务保管。配音工作台与获授权的成员共用此连接。' : search ? '每家服务的地址和密钥独立保存。' : tool === 'generate_media' ? '音频、视频和图片生成共用 APIMart 地址与密钥。' : '指定生成图片时使用的模型、线路和分辨率。'}</DialogDescription>
      </DialogHeader>
      <form className="studio-details-form" autoComplete="off" onSubmit={event => { event.preventDefault(); void save(); }}>
        <div className="studio-modal-body">
          {fish ? <p className="studio-config-help">使用 s3-pro-free 开发档，受公平使用限额约束。生成时将文本、语速和选定的音色 ID 发送至 Fish Audio。{settings.fish?.environment && '服务端已配置环境密钥，移除手填密钥后仍可使用。'}</p> : search ? <>
            <Label htmlFor="studio-search-config-provider">搜索服务</Label>
            <Select value={service} disabled={saving} onValueChange={value => {
              if (!isSearchService(value)) return;
              setService(value); setSearchUrl(settings.search[value].baseUrl); setKey(''); setClearKey(false); setError('');
            }}>
              <SelectTrigger id="studio-search-config-provider"><SelectValue /></SelectTrigger>
              <SelectContent className="studio-project-options" position="popper">{SEARCH_SERVICES.map(item => <SelectItem key={item} value={item}>
                {SEARCH_NAMES[item]}{settings.search[item].configured ? ' · 已配置' : ''}
              </SelectItem>)}</SelectContent>
            </Select>
            <Label htmlFor="studio-search-url">API 地址</Label>
            <ConfigInput id="studio-search-url" type="url" maxLength={2048} value={searchUrl} required={service === 'searxng'}
              placeholder={service === 'searxng' ? 'https://searx.example.com' : '留空使用默认地址'} disabled={saving}
              onValueChange={setSearchUrl} />
            {service === 'searxng' && <p className="studio-config-help">SearXNG 实例需要启用 JSON 搜索格式。代理使用 Bearer 鉴权时可填写密钥。</p>}
          </> : <>
            <Label htmlFor="studio-image-url">API 地址</Label>
            <Select value={imageUrl} disabled={saving} onValueChange={setImageUrl}>
              <SelectTrigger id="studio-image-url"><SelectValue /></SelectTrigger>
              <SelectContent className="studio-project-options" position="popper" align="start">{MODEL_PROVIDERS.apimart.urls.map((url, index) =>
                <SelectItem key={url} value={url}>{index === 0 ? '主地址' : `备用 ${index}`} · {new URL(url).host}</SelectItem>)}</SelectContent>
            </Select>
            {tool === 'generate_media' ? <p className="studio-config-help">与图片生成共用 APIMart 地址和密钥。项目参考素材上传后保留 3 天，超免费额度可能按账户设置收费。生成模型及参数在每次调用中指定，角色授权默认关闭。</p> : <>
            <Label htmlFor="studio-image-model">图片模型</Label>
            <Select value={image.model} disabled={saving} onValueChange={value => setImage({ ...image, model: value as ImageOptions['model'] })}>
              <SelectTrigger id="studio-image-model"><SelectValue /></SelectTrigger>
              <SelectContent className="studio-project-options" position="popper">{Object.entries(IMAGE_MODELS).map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
            </Select>
            <div className="studio-config-columns">
              <div><Label htmlFor="studio-image-version">版本</Label>
                <Select value={image.version} disabled={saving} onValueChange={value => setImage({ ...image, version: value as ImageOptions['version'] })}>
                  <SelectTrigger id="studio-image-version"><SelectValue /></SelectTrigger>
                  <SelectContent className="studio-project-options" position="popper">{IMAGE_VERSIONS.map(version => <SelectItem key={version} value={version}>{version === 'flare' ? 'Flare' : 'Sunburst'}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label htmlFor="studio-image-resolution">分辨率</Label>
                <Select value={image.resolution} disabled={saving} onValueChange={value => setImage({ ...image, resolution: value as ImageOptions['resolution'] })}>
                  <SelectTrigger id="studio-image-resolution"><SelectValue /></SelectTrigger>
                  <SelectContent className="studio-project-options" position="popper">{IMAGE_RESOLUTIONS.map(resolution => <SelectItem key={resolution} value={resolution}>{resolution}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            </>}
          </>}
          <Label htmlFor="studio-service-key">API Key</Label>
          <div className="studio-key-field">
            <ConfigInput id="studio-service-key" type="password" maxLength={4096} value={key} disabled={saving || clearKey}
              placeholder={clearKey ? '保存后移除密钥' : hasKey ? '留空沿用已保存的密钥' : '输入此服务的 API Key'}
              onValueChange={setKey} />
            {hasKey && <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => { setClearKey(!clearKey); setKey(''); }}>{clearKey ? <><RotateCcw size={13} /> 撤销移除</> : <><Trash2 size={13} /> 移除密钥</>}</Button>}
          </div>
        </div>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" type="button" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving}>{saving ? '正在保存' : '保存配置'}</Button>
        </DialogFooter>
      </form>
    </StudioModal>
  </Dialog>;
}

export default function ToolsPage({ capabilities, roles, onSpeech }: { onSpeech?(): void; capabilities: ReturnType<typeof useCapabilities>; roles: RoleSettings }) {
  const { settings, updateTools, toolError } = capabilities;
  const imageHost = serviceHost(settings?.image.baseUrl);
  const [editing, setEditing] = useState<ExternalTool>();
  const [voicesOpen, setVoicesOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');

  async function update(change: ToolSettingChange) {
    setUpdating(true);
    setError('');
    try { await updateTools(change); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存工具配置'); }
    finally { setUpdating(false); }
  }

  function toggle(id: DirectorToolId) {
    return <Switch aria-label={`启用工具 ${DIRECTOR_TOOLS[id].name}`} disabled={!settings || updating} checked={!!settings && !settings.disabled.includes(id)}
      onCheckedChange={enabled => void update({ type: 'toggle', tool: id, enabled })} />;
  }

  const [filter, setFilter] = useState<typeof filters[number]>('全部');
  const [query, setQuery] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  const term = query.trim().toLocaleLowerCase();
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [filter, term]);
  const permissions = CREW_ROLES.map(role => ({ name: STUDIO_ROLES[role].name, tools: selectedRoleTools(role, roles[role]?.toolIds) }));
  function usage(id: DirectorToolId) {
    const names = permissions.filter(entry => entry.tools.includes(id)).map(entry => entry.name);
    return names.length === CREW_ROLES.length ? '全体成员' : names.join('、') || '尚未分配';
  }
  function matches(id: DirectorToolId) {
    const info = DIRECTOR_TOOLS[id];
    if (tulaiWorkspace && (!settings || settings.disabled.includes(id) || info.group === 'service')) return false;
    if (filter === '已停用' && !settings?.disabled.includes(id)) return false;
    if (filter === '外部服务' && info.group !== 'service' || filter === '项目工具' && info.group !== 'project' || filter === '团队协作' && info.group !== 'team') return false;
    const provider = id === 'web_search' ? SEARCH_NAMES[settings?.searchService ?? 'tavily']
      : id === 'generate_image' ? `APIMart ${IMAGE_MODELS[settings?.image.model ?? 'gpt-image-2.6-ext']}` : '';
    return !term || [id, info.name, info.description, provider, ...permissions.filter(entry => entry.tools.includes(id)).map(entry => entry.name)]
      .some(value => value.toLocaleLowerCase().includes(term));
  }
  const external = services.filter(matches);
  const groups = (['project', 'team'] as const).map(group => ({ key: group, title: group === 'team' ? '团队协作' : '项目工具',
    ids: TOOL_IDS.filter(id => DIRECTOR_TOOLS[id].group === group && matches(id)),
  }));

  return <>
    <StudioPageFrame diffuse className="studio-tools-page" title="工具" scrollRef={scroll}
      tools={<CatalogSearch label="搜索工具或角色" query={query} onChange={setQuery} />}>
      <div className="studio-tool-layout">
        <div className="studio-catalog-filters" role="group" aria-label="筛选工具">
          {filters.filter(value => !tulaiWorkspace || (value !== '外部服务' && value !== '已停用')).map(value => <Button variant="ghost" key={value} aria-pressed={value === filter} onClick={() => setFilter(value)}>{value}</Button>)}
        </div>
        {(toolError || error) && <p className="studio-dialog-error" role="alert">{error || toolError}</p>}
        {!settings && !toolError && <p className="studio-index-empty" role="status">正在读取工具配置…</p>}
        {external.length > 0 && <section className="studio-service-section">
          <h2 className="studio-page-subheading">外部服务 <small>{external.length}</small></h2>
          <div className="studio-service-grid">
            {external.map(id => {
              const info = DIRECTOR_TOOLS[id];
              const ready = connectionReady(settings, id);
              const enabled = settings && !settings.disabled.includes(id);
              return <section key={id} className="studio-service-card" data-tool={id} aria-label={info.name}>
                <div className="studio-service-head">
                  <ServiceIcon id={id} />
                  <span data-ready={enabled && ready}>{!settings ? '未读取' : !enabled ? '已停用' : demoWorkspace ? '示例' : ready ? '已配置' : '待配置'}</span>
                  {toggle(id)}
                </div>
                <h3>{info.name}</h3>
                <p>{info.description}</p>
                <div className="studio-service-fields">
                  {id === 'generate_speech' ? <><small>api.fish.audio</small><strong>S3 Pro · 免费开发档</strong></> : id === 'web_search' ? <>
                    <Label htmlFor="studio-active-search">当前搜索服务</Label>
                    <Select value={settings?.searchService ?? 'tavily'} disabled={!settings || updating} onValueChange={service => {
                      if (isSearchService(service)) void update({ type: 'search-service', service });
                    }}>
                      <SelectTrigger id="studio-active-search"><SelectValue /></SelectTrigger>
                      <SelectContent className="studio-project-options" position="popper">{SEARCH_SERVICES.map(key => <SelectItem key={key} value={key}>{SEARCH_NAMES[key]}</SelectItem>)}</SelectContent>
                    </Select>
                  </> : <>
                    <small>APIMart{imageHost && ` · ${imageHost}`}</small>
                    <strong>{id === 'generate_media' ? 'Suno · Seed Audio · 视频' : IMAGE_MODELS[settings?.image.model ?? 'gpt-image-2.6-ext']}</strong>
                  </>}
                </div>
                <div className="studio-tool-usage"><Users />{usage(id)}</div>
                <div className="studio-capability-footer">
                  {id === 'generate_speech' && <Button variant="ghost" disabled={!onSpeech || !enabled || !ready} onClick={onSpeech}><AudioLines />自由合成</Button>}
                  {id === 'generate_media' && <Button variant="ghost" disabled={!settings?.image.configured} onClick={() => setVoicesOpen(true)}><Users />声音管理</Button>}
                  <Button variant="ghost" disabled={demoWorkspace || !settings || updating} onClick={() => setEditing(id)} aria-label={`配置${info.name}`}><Settings2 />配置</Button>
                </div>
              </section>;
            })}
          </div>
        </section>}
        {groups.map(group => group.ids.length > 0 && <section key={group.key} className="studio-builtin-tools" aria-label={group.title}>
          <h2 className="studio-page-subheading">{group.title} <small>{group.ids.length}</small></h2>
          <ul>{group.ids.map(id => {
            const info = DIRECTOR_TOOLS[id];
            const Icon = info.group === 'team' ? UsersRound : FileCode2;
            return <li key={id} className="studio-capability-row">
              <Icon />
              <div><strong>{info.name}</strong><p>{info.description}</p><small>{usage(id)}</small></div>
              {!tulaiWorkspace && toggle(id)}
            </li>;
          })}</ul>
        </section>)}
        {!external.length && groups.every(group => !group.ids.length) && <p role="status" className="studio-index-empty">
          {filter === '已停用' && !term ? '没有已停用的工具' : '没有匹配的工具'}
        </p>}
        <p className="studio-tools-note">{demoWorkspace
          ? '自由体验使用示例数据，不会调用外部服务。工具开关和搜索服务的选择仅在本次体验中生效。'
          : '工具配置和 API Key 保存在导演服务的配置目录。每位成员的工具权限可在「角色与模型」中调整。'}</p>
      </div>
    </StudioPageFrame>
    {voicesOpen && <CustomVoiceManager onClose={() => setVoicesOpen(false)} />}
    {editing && settings && <ServiceDialog tool={editing} settings={settings} update={updateTools} onClose={() => setEditing(undefined)} />}
  </>;
}
