import StudioModal from './StudioModal';
import { StudioModelIcon, StudioProviderIcon } from './StudioModelIcon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfigInput } from './ConfigInput';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ModelProfile } from '../director/agentProtocol';
import { isContextWindow } from '../director/contextProtocol';
import { MODEL_PROVIDERS, MODEL_PROVIDER_IDS, modelProviderForUrl, sameCredentialScope, type ListedModel, type ModelProviderId } from '../director/modelProviders';
import { isModelProtocol, MODEL_PROTOCOL_HINTS, MODEL_PROTOCOL_LABELS, MODEL_PROTOCOLS, modelReasoning, reasoningParameters, REASONING_LABELS, supportedEffort,
  type ModelProtocol, type ReasoningEffort } from '../director/modelReasoning';
import { DEFAULT_MODEL_URL, fetchAvailableModels, setModelSettings } from './agentClient';

interface Props {
  initial?: ModelProfile;
  preset?: ModelProviderId;
  profiles: ModelProfile[];
  available: boolean;
  focusContextWindow?: boolean;
  onClose(): void;
  onChange(profile: ModelProfile): void;
}

function suggestedLabel(provider: ModelProviderId, profiles: ModelProfile[]) {
  const name = MODEL_PROVIDERS[provider].name;
  const used = new Set(profiles.map(profile => profile.label.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  let counter = 2;
  while (used.has(`${name.toLowerCase()} ${counter}`)) counter++;
  return `${name} ${counter}`;
}

export default function ModelDialog({ initial, preset, profiles, available, focusContextWindow = false, onClose, onChange }: Props) {
  const [label, setLabel] = useState(initial?.label ?? (preset ? suggestedLabel(preset, profiles) : ''));
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? (preset ? MODEL_PROVIDERS[preset].urls[0] : DEFAULT_MODEL_URL));
  const [provider, setProvider] = useState<ModelProviderId | 'custom'>(preset ?? modelProviderForUrl(initial?.baseUrl ?? '') ?? 'custom');
  const [model, setModel] = useState(initial?.model ?? '');
  const [protocol, setProtocol] = useState<ModelProtocol | 'auto'>(initial?.protocol ?? 'auto');
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort | 'default'>(initial?.reasoningEffort ?? 'default');
  const [capacityInputValue, setContextWindow] = useState(initial?.contextWindowSource ? undefined : initial?.contextWindow?.toString());
  const [apiKey, setKey] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalog, setCatalog] = useState<ListedModel[]>();
  const [catalogStale, setCatalogStale] = useState(false);
  const listed = catalogStale ? undefined : catalog?.find(entry => entry.id === model);
  const inferred = listed ?? (initial?.model === model && initial.baseUrl === baseUrl ? initial : undefined);
  const contextWindow = capacityInputValue ?? (listed?.contextWindowSource ? '' : listed?.contextWindow?.toString() ?? '');
  const capacityPlaceholder = inferred?.contextWindowSource && inferred.contextWindow
    ? `自动 · ${inferred.contextWindow.toLocaleString()}（${inferred.contextWindowSource}）` : '留空自动查询';
  const [query, setQuery] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const catalogRequest = useRef<AbortController>(null);
  const catalogPanel = useRef<HTMLElement>(null);
  const capacityInput = useRef<HTMLInputElement>(null);
  const keyProfiles = profiles.filter(profile => profile.hasKey && sameCredentialScope(profile.baseUrl, baseUrl.trim()));
  const [credential, setCredential] = useState<string>();
  const savedKey = keyProfiles.find(profile => profile.id === credential) ?? keyProfiles.find(profile => profile.id === initial?.id)
    ?? keyProfiles.find(profile => profile.baseUrl === baseUrl) ?? keyProfiles[0];
  const matching = catalog?.filter(entry => `${entry.id} ${entry.owner ?? ''} ${entry.tags?.join(' ') ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  const connection = { model, baseUrl, protocol: isModelProtocol(protocol) ? protocol : undefined };
  const efforts = modelReasoning(connection)?.efforts ?? [];
  const selectedEffort = supportedEffort(connection, reasoningEffort);
  const effectiveProtocol = reasoningParameters(connection, selectedEffort, true).protocol;
  const presetUrls = provider === 'custom' ? [] : MODEL_PROVIDERS[provider].urls;
  useEffect(() => () => catalogRequest.current?.abort(), []);

  useEffect(() => { catalogPanel.current?.scrollIntoView({ block: 'nearest' }); }, [catalog]);

  function selectModel(id: string) {
    if (model === id) return;
    setModel(id);
    setReasoningEffort('default');
    setContextWindow(undefined);
  }

  function resetCatalog(reason: 'connection' | 'credential' = 'connection') {
    catalogRequest.current?.abort();
    catalogRequest.current = null;
    setLoadingCatalog(false);
    setCatalogError('');
    setCatalogStale(reason === 'credential' && !!catalog);
    if (reason === 'connection') {
      setCatalog(undefined);
      setQuery('');
    }
  }

  async function loadCatalog() {
    catalogRequest.current?.abort();
    const controller = new AbortController();
    catalogRequest.current = controller;
    setLoadingCatalog(true);
    setCatalogError('');
    try {
      const results = await fetchAvailableModels({ baseUrl, apiKey, protocol: connection.protocol, credentialId: savedKey?.id }, controller.signal);
      if (!controller.signal.aborted) {
        setCatalog(results); setCatalogStale(false);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setCatalogError(failure instanceof Error ? failure.message : '无法读取模型列表');
    } finally {
      if (catalogRequest.current === controller) {
        catalogRequest.current = null;
        setLoadingCatalog(false);
      }
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const name = label.trim();
    if (!name || profiles.some(profile => profile.id !== initial?.id && profile.label.toLowerCase() === name.toLowerCase())) {
      setError('请输入一个未使用的配置名称');
      return;
    }
    const capacity = contextWindow.trim() ? Number(contextWindow) : undefined;
    if (capacity !== undefined && !isContextWindow(capacity)) { setError('请填写 1024 到 10000000 之间的整数 Token 数'); return; }
    setSaving(true);
    setError('');
    try { onChange(await setModelSettings({ id: initial?.id ?? crypto.randomUUID(), label: name, ...connection, reasoningEffort: selectedEffort,
      apiKey, credentialId: savedKey?.id, contextWindow: capacity })); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存模型配置'); }
    finally { setSaving(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <StudioModal className="studio-model-dialog" showCloseButton={!saving} initialFocus={focusContextWindow ? capacityInput : undefined}>
      <DialogHeader>
        <DialogTitle>{provider !== 'custom' && <StudioProviderIcon provider={provider} />}{initial ? '编辑模型' : '添加模型'}</DialogTitle>
        <DialogDescription>密钥保存在当前导演服务中。</DialogDescription>
      </DialogHeader>
      <form className="studio-settings-form" autoComplete="off" onSubmit={event => void save(event)}>
        <div className="studio-modal-body studio-model-fields">
          <div className="studio-config-columns">
            <div>
              <Label htmlFor="director-model-provider">供应商</Label>
              <Select value={provider} disabled={saving} onValueChange={value => {
                resetCatalog();
                setError(''); setKey(''); setCredential(undefined);
                setProtocol('auto'); setReasoningEffort('default');
                if (value === 'custom') { setProvider(value); return; }
                const next = value as ModelProviderId;
                setProvider(next);
                setBaseUrl(MODEL_PROVIDERS[next].urls[0]);
                setModel('');
                setContextWindow(undefined);
                if (!initial) setLabel(suggestedLabel(next, profiles));
              }}>
                <SelectTrigger id="director-model-provider"><SelectValue /></SelectTrigger>
                <SelectContent className="studio-model-options studio-settings-options" position="popper">
                  {MODEL_PROVIDER_IDS.map(id => <SelectItem key={id} value={id} textValue={MODEL_PROVIDERS[id].name}><span className="studio-model-choice"><StudioProviderIcon provider={id} />{MODEL_PROVIDERS[id].name}</span></SelectItem>)}
                  <SelectItem value="custom">自定义服务</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="director-model-label">配置名称</Label>
              <ConfigInput id="director-model-label" value={label} maxLength={60} onValueChange={setLabel} placeholder="例如：对白模型" required disabled={saving} />
            </div>
          </div>
          <Label htmlFor="director-model-url">API 地址</Label>
          {presetUrls.length < 2 ? <ConfigInput id="director-model-url" type="url" value={baseUrl} onValueChange={value => {
            resetCatalog();
            if (!sameCredentialScope(value, baseUrl)) setKey('');
            if (value !== baseUrl) setContextWindow(undefined);
            setBaseUrl(value);
          }} placeholder="https://api.example.com/v1" required disabled={saving} /> : <Select value={presetUrls.find(url => url === baseUrl) ?? presetUrls[0]} disabled={saving}
          onValueChange={value => { resetCatalog(); setBaseUrl(value); }}>
            <SelectTrigger id="director-model-url"><SelectValue /></SelectTrigger>
            <SelectContent className="studio-model-options studio-settings-options" position="popper" align="start">{presetUrls.map((url, index) => <SelectItem key={url} value={url}>
              {index === 0 ? '主地址' : `备用 ${index}`} · {new URL(url).host}
            </SelectItem>)}</SelectContent>
          </Select>}
          <Label htmlFor="director-model-key">API Key</Label>
          <ConfigInput id="director-model-key" type="password" value={apiKey} maxLength={4096} onValueChange={value => { resetCatalog('credential'); setKey(value); }}
            placeholder={savedKey ? '留空沿用已保存的密钥' : '填写所选服务的 API Key'} disabled={saving} />
          {!apiKey && keyProfiles.length > 1 && savedKey && <Select value={savedKey.id} disabled={saving} onValueChange={value => { resetCatalog('credential'); setCredential(value); }}>
            <SelectTrigger aria-label="选择已保存的密钥"><SelectValue /></SelectTrigger>
            <SelectContent className="studio-model-options studio-settings-options" position="popper">{keyProfiles.map(profile => <SelectItem key={profile.id} value={profile.id}>沿用 {profile.label} 的密钥</SelectItem>)}</SelectContent>
          </Select>}
          {!apiKey && keyProfiles.length === 1 && savedKey?.id !== initial?.id && <p className="studio-config-help">留空会使用「{savedKey?.label}」中已保存的密钥。</p>}
          <Label htmlFor="director-model-id">模型 ID</Label>
          <div className="studio-key-field">
            <div className="studio-model-id-field">
              {model.trim() && <StudioModelIcon model={model.trim()} size={16} />}
              <ConfigInput id="director-model-id" value={model} onValueChange={selectModel} required maxLength={150} placeholder="选择或输入模型 ID" disabled={saving} />
            </div>
            <Button type="button" variant="ghost" disabled={saving || loadingCatalog || !baseUrl.trim() || !available} onClick={() => void loadCatalog()}>
              <RefreshCw size={15} className={loadingCatalog ? 'animate-spin' : undefined} />{loadingCatalog ? '正在拉取' : '拉取列表'}
            </Button>
          </div>
          {catalogError && <p className="studio-dialog-error" role="alert">{catalogError}</p>}
          {catalog && <section ref={catalogPanel} className="studio-model-catalog" aria-label="服务商模型列表">
            <div className="studio-catalog-search"><Search size={15} aria-hidden="true" /><ConfigInput aria-label="筛选模型" placeholder="筛选模型 ID 或厂商" value={query} onValueChange={setQuery} /></div>
            <div className="studio-catalog-info" role="status">{matching.length} / {catalog.length} 个模型{catalogStale && ' · 密钥已更改，请重新拉取列表'}</div>
            {matching.length ? <ul className="studio-catalog-results">{matching.map(entry => <li key={entry.id}>
              <Button type="button" variant="ghost" aria-pressed={model === entry.id} title={entry.id} onClick={() => selectModel(entry.id)}>
                <StudioModelIcon model={entry.id} size={16} /><span>{entry.id}</span>{entry.contextWindow ? <small>{Math.round(entry.contextWindow / 1000)}k</small> : entry.owner && <small>{entry.owner}</small>}{model === entry.id && <Check size={15} />}
              </Button>
            </li>)}</ul> : <p className="studio-config-help">{catalog.length ? '没有匹配的模型。' : '服务商未返回模型，可以手动填写 ID。'}</p>}
          </section>}
          <div className="studio-config-columns">
            <div>
              <Label htmlFor="director-model-protocol">接口协议</Label>
              <Select value={protocol} disabled={saving} onValueChange={value => {
                if (value !== 'auto' && !isModelProtocol(value)) return;
                resetCatalog(); setProtocol(value); setReasoningEffort('default');
              }}>
                <SelectTrigger id="director-model-protocol"><SelectValue /></SelectTrigger>
                <SelectContent className="studio-model-options studio-settings-options" position="popper">
                  <SelectItem value="auto">自动 · {MODEL_PROTOCOL_LABELS[reasoningParameters({ model, baseUrl }, selectedEffort, true).protocol]}</SelectItem>
                  {MODEL_PROTOCOLS.map(id => <SelectItem key={id} value={id}>{MODEL_PROTOCOL_LABELS[id]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="director-model-effort">默认思考强度</Label>
              <Select value={selectedEffort ?? 'default'} disabled={saving || !efforts.length} onValueChange={value => {
                if (value === 'default') { setReasoningEffort(value); return; }
                const valid = supportedEffort(connection, value);
                if (valid) setReasoningEffort(valid);
              }}>
                <SelectTrigger id="director-model-effort"><SelectValue /></SelectTrigger>
                <SelectContent className="studio-model-options studio-settings-options" position="popper">
                  <SelectItem value="default">{efforts.length ? '自动' : '由服务商决定'}</SelectItem>
                  {efforts.map(level => <SelectItem key={level} value={level}>{REASONING_LABELS[level]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          {protocol !== 'auto' && protocol !== effectiveProtocol ? <p className="studio-config-help">当前模型的群聊工具调用将使用 {MODEL_PROTOCOL_LABELS[effectiveProtocol]}。</p>
            : protocol !== 'auto' && provider === 'custom' && <p className="studio-config-help">{MODEL_PROTOCOL_HINTS[protocol]}</p>}
          <Label htmlFor="director-context-window">上下文容量（Token）</Label>
          <ConfigInput ref={capacityInput} id="director-context-window" type="number" min={1024} max={10_000_000} step={1} value={contextWindow}
            onValueChange={setContextWindow} placeholder={capacityPlaceholder} aria-describedby="director-context-window-help" disabled={saving} />
          <p className="studio-config-help" id="director-context-window-help">手动填写的容量优先。留空时优先使用供应商提供的容量，缺失时按模型 ID 从 models.dev 查询。</p>
        </div>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        {!available && <p className="studio-dialog-error">导演服务未连接，请检查模型设置页的连接状态。</p>}
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={saving || !available}>{saving ? '正在保存' : '保存模型'}</Button>
        </DialogFooter>
      </form>
    </StudioModal>
  </Dialog>;
}
