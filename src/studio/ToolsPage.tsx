import CustomVoiceManager from './CustomVoiceManager';
import { useState } from 'react';
import { AudioLines, Check, FileCode2, Globe2, ImagePlus, RotateCcw, Settings2, Trash2, Users, UsersRound, Wrench, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfigInput } from './ConfigInput';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  DIRECTOR_TOOLS, IMAGE_MODELS, IMAGE_RESOLUTIONS, IMAGE_VERSIONS, SEARCH_NAMES, SEARCH_SERVICES, TOOL_IDS, connectionReady, isSearchService, selectedRoleTools,
  type DirectorToolId, type ImageOptions, type SearchService, type ToolSettingChange, type ToolSettings,
} from '../director/capabilities';
import { SPECIALIST_ROLES, STUDIO_ROLES, type RoleSettings } from '../director/agentProtocol';
import { MODEL_PROVIDERS } from '../director/modelProviders';
import type { useCapabilities } from './useCapabilities';

type ExternalTool = 'generate_speech' | 'web_search' | 'generate_image' | 'generate_media';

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
    <DialogContent className="studio-dialog studio-capability-dialog" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{fish ? '配置 Fish Audio' : search ? '配置搜索服务' : tool === 'generate_media' ? '配置 APIMart 媒体生成' : '配置 APIMart 生图'}</DialogTitle>
        <DialogDescription>{fish ? '密钥由导演服务保管。配音工作台与获授权的成员共用此连接。' : search ? '每家服务的地址和密钥独立保存。' : tool === 'generate_media' ? '音频、视频和图片生成共用 APIMart 地址与密钥。' : '指定生成图片时使用的模型、线路和分辨率。'}</DialogDescription>
      </DialogHeader>
      <form className="studio-dialog-form" autoComplete="off" onSubmit={event => { event.preventDefault(); void save(); }}>
        {fish ? <p className="studio-config-help">使用 s3-pro-free 开发档，受公平使用限额约束。生成时将文本、语速和选定的音色 ID 发送至 Fish Audio。{settings.fish?.environment && '服务端已配置环境密钥，移除手填密钥后仍可使用。'}</p> : search ? <>
          <Label htmlFor="studio-search-config-provider">搜索服务</Label>
          <Select value={service} disabled={saving} onValueChange={value => {
            if (!isSearchService(value)) return;
            setService(value); setSearchUrl(settings.search[value].baseUrl); setKey(''); setClearKey(false); setError('');
          }}>
            <SelectTrigger id="studio-search-config-provider"><SelectValue /></SelectTrigger>
            <SelectContent className="studio-model-options" position="popper">{SEARCH_SERVICES.map(item => <SelectItem key={item} value={item}>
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
            <SelectContent className="studio-model-options" position="popper" align="start">{MODEL_PROVIDERS.apimart.urls.map((url, index) =>
              <SelectItem key={url} value={url}>{index === 0 ? '主地址' : `备用 ${index}`} · {new URL(url).host}</SelectItem>)}</SelectContent>
          </Select>
          {tool === 'generate_media' ? <p className="studio-config-help">与图片生成共用 APIMart 地址和密钥。项目参考素材上传后保留 3 天，超免费额度可能按账户设置收费。生成模型及参数在每次调用中指定，角色授权默认关闭。</p> : <>
          <Label htmlFor="studio-image-model">图片模型</Label>
          <Select value={image.model} disabled={saving} onValueChange={value => setImage({ ...image, model: value as ImageOptions['model'] })}>
            <SelectTrigger id="studio-image-model"><SelectValue /></SelectTrigger>
            <SelectContent className="studio-model-options" position="popper">{Object.entries(IMAGE_MODELS).map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
          </Select>
          <div className="studio-config-columns">
            <div><Label htmlFor="studio-image-version">版本</Label>
              <Select value={image.version} disabled={saving} onValueChange={value => setImage({ ...image, version: value as ImageOptions['version'] })}>
                <SelectTrigger id="studio-image-version"><SelectValue /></SelectTrigger>
                <SelectContent className="studio-model-options" position="popper">{IMAGE_VERSIONS.map(version => <SelectItem key={version} value={version}>{version === 'flare' ? 'Flare' : 'Sunburst'}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label htmlFor="studio-image-resolution">分辨率</Label>
              <Select value={image.resolution} disabled={saving} onValueChange={value => setImage({ ...image, resolution: value as ImageOptions['resolution'] })}>
                <SelectTrigger id="studio-image-resolution"><SelectValue /></SelectTrigger>
                <SelectContent className="studio-model-options" position="popper">{IMAGE_RESOLUTIONS.map(resolution => <SelectItem key={resolution} value={resolution}>{resolution}</SelectItem>)}</SelectContent>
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
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" type="button" disabled={saving} onClick={onClose}><X size={14} /> 取消</Button>
          <Button type="submit" disabled={saving}><Check size={14} /> {saving ? '正在保存' : '保存配置'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function ToolsPage({ capabilities, roles, onSpeech }: { onSpeech?(): void; capabilities: ReturnType<typeof useCapabilities>; roles: RoleSettings }) {
  const { settings, updateTools, toolError } = capabilities;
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

  function usage(id: DirectorToolId) {
    const assigned = (['director', ...SPECIALIST_ROLES] as const).filter(role => selectedRoleTools(role, roles[role]?.toolIds).includes(id));
    return assigned.length ? assigned.map(role => STUDIO_ROLES[role].name).join('、') : '尚未分配';
  }

  return <section className="studio-index studio-capability-page studio-tools-page">
    <header className="studio-index-heading studio-capability-heading">
      <div><Wrench size={22} /><h1>工具</h1></div>
    </header>
    <div className="studio-index-body">
    {(toolError || error) && <p className="studio-dialog-error studio-capability-error" role="alert">{error || toolError}</p>}
    {!settings && !toolError && <p className="studio-index-empty" role="status">正在读取工具配置…</p>}
    <div className="studio-group-header">
      <h2>外部服务</h2>
      <span className="studio-count-pill">4</span>
    </div>
    <div className="studio-service-grid">
      {(['web_search', 'generate_image', 'generate_media', 'generate_speech'] as const).map(id => {
        const info = DIRECTOR_TOOLS[id];
        const Icon = id === 'web_search' ? Globe2 : id === 'generate_speech' ? AudioLines : ImagePlus;
        const ready = connectionReady(settings, id);
        const enabled = settings && !settings.disabled.includes(id);
        return <section key={id} className="studio-index-section studio-service-card" aria-label={info.name}>
          <div className="studio-capability-row">
            <span className="studio-capability-icon" data-tool={id}><Icon size={20} /></span>
            <div className="studio-capability-copy"><h2>{info.name}</h2><p>{info.description}</p></div>
            {toggle(id)}
          </div>
          <div className="studio-service-fields">
            {id === 'generate_speech' ? <><span className="studio-config-help">api.fish.audio</span><strong>S3 Pro · 免费开发档</strong></> : id === 'web_search' ? <>
              <Label htmlFor="studio-active-search">当前搜索服务</Label>
              <Select value={settings?.searchService ?? 'tavily'} disabled={!settings || updating} onValueChange={service => {
                if (isSearchService(service)) void update({ type: 'search-service', service });
              }}>
                <SelectTrigger id="studio-active-search"><SelectValue /></SelectTrigger>
                <SelectContent className="studio-model-options" position="popper">{SEARCH_SERVICES.map(key => <SelectItem key={key} value={key}>{SEARCH_NAMES[key]}</SelectItem>)}</SelectContent>
              </Select>
            </> : <>
              <span className="studio-config-help">APIMart · {settings ? new URL(settings.image.baseUrl).host : '生图模型'}</span>
              <strong>{id === 'generate_media' ? 'Suno · Seed Audio · 三种视频模型' : settings ? IMAGE_MODELS[settings.image.model] : IMAGE_MODELS['gpt-image-2.6-ext']}</strong>
            </>}
          </div>
          <div className="studio-capability-footer">
            {id === 'generate_speech' && <Button variant="ghost" size="sm" disabled={!onSpeech || !enabled || !ready} onClick={onSpeech}><AudioLines size={14} />自由合成</Button>}
            {id === 'generate_media' && <Button variant="ghost" size="sm" disabled={!settings?.image.configured} onClick={() => setVoicesOpen(true)}><Users size={14} />声音管理</Button>}
            <span className="studio-profile-state" data-connected={ready && enabled}>{!enabled && settings ? '已停用' : ready ? '已配置' : '待配置'}</span>
            <span className="studio-role-usage" title={usage(id)}><Users size={12} /> {usage(id)}</span>
            <Button variant="outline" size="sm" disabled={!settings || updating} onClick={() => setEditing(id)}><Settings2 size={14} /> 配置</Button>
          </div>
        </section>;
      })}
    </div>
    <section className="studio-index-section studio-builtin-tools" aria-labelledby="studio-builtin-tools">
      <h2 id="studio-builtin-tools">项目与协作 <small>{TOOL_IDS.filter(id => DIRECTOR_TOOLS[id].group !== 'service').length}</small></h2>
      <ul>{TOOL_IDS.filter(id => DIRECTOR_TOOLS[id].group !== 'service').map(id => {
        const info = DIRECTOR_TOOLS[id];
        const Icon = info.group === 'team' ? UsersRound : FileCode2;
        return <li key={id} className="studio-capability-row">
          <span className="studio-tool-badge-icon"><Icon size={16} /></span>
          <div className="studio-capability-copy"><strong>{info.name}</strong><p>{info.description}</p></div>
          <span className="studio-role-usage" title={usage(id)}><Users size={12} /> {usage(id)}</span>
          {toggle(id)}
        </li>;
      })}</ul>
    </section>
    <p className="studio-index-foot">工具配置和 API Key 保存在导演服务的配置目录。角色授权可在模型设置里调整。</p>
    </div>
    {voicesOpen && <CustomVoiceManager onClose={() => setVoicesOpen(false)} />}
    {editing && settings && <ServiceDialog tool={editing} settings={settings} update={updateTools} onClose={() => setEditing(undefined)} />}
  </section>;
}
