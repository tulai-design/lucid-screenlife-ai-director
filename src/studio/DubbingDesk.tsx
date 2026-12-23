import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Download, ListMusic, Mic2, SlidersHorizontal, Square, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { lineSpeech, profileFor, profileSchema, speechFilename, speechSchema, type Speech, type VoiceProfile } from '../director/speech';
import { measure } from '../utils/measureAudio';
import { generateSpeech } from './agentClient';
import { takeMatches, type DubbingReview } from './dubbingReview';
import type { ProjectAsset, StudioEpisode } from './projectStore';
import type { useStudioProjects } from './useStudioProjects';
import type { useCapabilities } from './useCapabilities';
import StudioModal from './StudioModal';
import StarterIcon from './StarterIcon';
import StudioMediaPlayer from './StudioMediaPlayer';

import { tulaiWorkspace } from './demoConfig';
import { GenerationDialog, type Creation } from './TulaiGenerationDialog';
import { GenerationJobs } from './TulaiDeliveries';
import type { Submission } from './tulaiGenerationClient';
import { VoiceChoice, useVoices, voiceKey, type Voices } from './TulaiVoices';

type Row = DubbingReview['rows'][number];
type Role = Pick<VoiceProfile, 'actor' | 'speaker'>;
type Props = {
  chatId?: string; initialProfiles?: boolean; quick: boolean; review: DubbingReview; episode: StudioEpisode; projects: ReturnType<typeof useStudioProjects>;
  capabilities: ReturnType<typeof useCapabilities>; selectedLine: number; onClose(): void;
};
const roleKey = (role: Role) => JSON.stringify([role.actor, role.speaker]);
const defaults = { referenceId: '', direction: '', speed: 1 };
const cleanSettings = ({ referenceId, direction, speed }: typeof defaults) => ({ referenceId: referenceId.trim() || undefined, direction, speed });

async function duration(blob: Blob, signal: AbortSignal) {
  const url = URL.createObjectURL(blob);
  try { return await measure(url, AbortSignal.any([signal, AbortSignal.timeout(15000)])); }
  finally { URL.revokeObjectURL(url); }
}

function Recording({ asset, src }: { asset?: ProjectAsset; src?: string }) {
  const [url, setUrl] = useState(src);
  useEffect(() => {
    if (!asset) return;
    const url = URL.createObjectURL(asset.file);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [asset]);
  return url && <div className="dub-recording">
    <StudioMediaPlayer key={url} src={url} take={asset?.file} name={asset?.name ?? '当前录音'} />
    {asset && <Button variant="outline" size="icon-sm" asChild><a aria-label="下载录音" href={url} download={asset.name}><Download size={15} /></a></Button>}
  </div>;
}

function VoiceFields({ value, change, optional }: { value: typeof defaults; change(v: typeof defaults): void; optional?: boolean }) {
  return <div className="dub-fields">
    <div><Label htmlFor="dub-ref">Fish Audio 音色 ID{optional && '（可选）'}</Label>
      <Input id="dub-ref" autoComplete="off" value={value.referenceId} maxLength={128} placeholder={optional ? '留空使用默认声音' : '粘贴音色的 reference_id'} onChange={e => change({ ...value, referenceId: e.target.value })} /></div>
    <div><Label htmlFor="dub-speed">语速</Label>
      <Select value={String(value.speed)} onValueChange={speed => change({ ...value, speed: Number(speed) })}>
        <SelectTrigger id="dub-speed"><SelectValue /></SelectTrigger><SelectContent className="studio-project-options" position="popper">
          {[0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2].map(speed => <SelectItem key={speed} value={String(speed)}>{speed} ×</SelectItem>)}
        </SelectContent>
      </Select></div>
    <div><Label htmlFor="dub-direction">表演指示（可选）</Label>
      <Input id="dub-direction" value={value.direction} maxLength={120} placeholder="例如 轻声说，带一点笑意" onChange={e => change({ ...value, direction: e.target.value })} /></div>
  </div>;
}

function ProfileForm({ role, profile, save, busy, tryVoice, voices }: {
  voices: Voices;
  role: Role; profile?: VoiceProfile; save(value?: VoiceProfile): void; busy: boolean; tryVoice(value: VoiceProfile): void;
}) {
  const [value, change] = useState(profile ?? { ...defaults, actor: role.actor, speaker: role.speaker });
  const parsed = profileSchema.safeParse(value);
  const valid = !tulaiWorkspace || !!voices.items?.some(tier => voiceKey(tier) === value.referenceId);
  const edited = !profile || value.referenceId !== profile.referenceId || value.direction !== profile.direction || value.speed !== profile.speed;
  return <>
    <div className="dub-profile-title">
      <span aria-hidden="true">{Array.from(role.speaker)[0] || <Mic2 />}</span>
      <div><h3>{role.speaker || '新建角色档案'}</h3>
        <p>{role.actor && role.actor !== '@narrator' ? `${role.actor} · ` : ''}{profile ? tulaiWorkspace ? voices.items?.find(t => voiceKey(t) === profile.referenceId)?.tier ?? '已设置' : `语速 ${profile.speed}×` : '待设置音色'}</p></div>
    </div>
    {!role.actor && <div className="dub-cast">
      <div><Label htmlFor="dub-name">角色名</Label>
        <Input id="dub-name" maxLength={80} value={value.speaker} onChange={e => change({ ...value, speaker: e.target.value })} placeholder="例如 陆遥" /></div>
      <div><Label htmlFor="dub-actor">剧本角色 ID</Label>
        <Input id="dub-actor" maxLength={80} value={value.actor} onChange={e => change({ ...value, actor: e.target.value })} placeholder="例如 lu，以字母开头" /></div>
    </div>}
    {tulaiWorkspace ? <VoiceChoice voices={voices} disabled={busy} value={value.referenceId}
      onChange={referenceId => change({ ...value, referenceId, speed: 1, direction: '' })} /> : <>
      <p>同一项目中，角色 ID 和姓名相同的角色共用音色。修改后，已确认的台词会提示复核。</p>
      <VoiceFields value={value} change={v => change({ ...value, ...v })} />
    </>}
    <div className="dub-actions">
      <Button disabled={!valid || !parsed.success || busy} onClick={() => save(parsed.data)}>保存档案</Button>
      <Button variant="outline" disabled={!valid || !parsed.success || busy || edited} title={edited ? '请先保存档案' : undefined} onClick={() => parsed.success && tryVoice(parsed.data)}>去试音</Button>
      {profile && <Button variant="ghost" disabled={busy} onClick={() => save()}>移除档案</Button>}
    </div>
    {!parsed.success && value.referenceId && <p className="dub-warning">请检查角色名、角色 ID 和音色设置。</p>}
  </>;
}

/** Chat and the full desk commit the same approval, with the actual decoded duration. */
async function approveRecording(projects: Props['projects'], episode: StudioEpisode, row: Row, signal: AbortSignal, asset?: ProjectAsset, fromChat = false) {
  const take = asset && { assetId: asset.id, durationMs: await duration(asset.file, signal), fromChat };
  signal.throwIfAborted();
  return projects.approveVoice(episode, row.node, take);
}

export function ChatDubbing({ review, episode, projects, capabilities, disabled, chatId }: Pick<Props, 'chatId' | 'review' | 'episode' | 'projects' | 'capabilities'> & { disabled: boolean }) {
  const [expanded, expand] = useState(false);
  const [desk, openDesk] = useState<{ line: number; profiles: boolean }>();
  const [notice, setNotice] = useState<{ text: string; node?: string; assetId?: string }>();
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const total = review.rows.length;
  const rows = review.rows.filter(row => row.candidate || row.voice && row.status !== '已确认');
  // An unbound line with a candidate already appears in the review queue.
  const unrecorded = review.rows.filter(row => !row.voice && !row.candidate).length;
  const complete = total > 0 && !rows.length && !unrecorded;
  async function approve(row: Row, asset: ProjectAsset) {
    if (controller.current) return;
    const job = new AbortController();
    controller.current = job;
    setBusy(true); setNotice(undefined);
    try {
      const saved = await approveRecording(projects, episode, row, job.signal, asset, true);
      const receipt = saved.voiceApprovals?.find(item => item.node === row.node && item.assetId === asset.id);
      if (!receipt) throw new Error('没有收到本句的配音确认记录，请重新核对');
      setNotice({ text: `第 ${row.line} 行 · ${row.speaker}的录音已确认`, node: row.node, assetId: asset.id });
    } catch (error) {
      if (!job.signal.aborted) setNotice({ text: error instanceof Error ? error.message : '确认失败，请重试' });
    } finally { controller.current = null; setBusy(false); }
  }
  const noticeCurrent = notice && (!notice.node || review.rows.some(row => row.node === notice.node &&
    row.assetId === notice.assetId && row.status === '已确认'));
  const locked = busy || disabled;
  return <section className="dub-chat" aria-label="本集配音审核" data-complete={complete}>
    <div className="dub-chat-bar">
      {total > 0 ? <Button className="dub-chat-toggle" size="sm" variant="ghost" aria-expanded={expanded}
        title={`共 ${total} 句，已绑定 ${total - review.missing} 句，已确认 ${review.confirmed} 句，缺配 ${review.missing} 句`}
        onClick={() => { expand(!expanded); setNotice(undefined); }}>
        <StarterIcon role="sound_designer" />本集配音<ChevronDown aria-hidden="true" />
        <span className="dub-chat-progress">
          {complete ? <><Check aria-hidden="true" />{total} 句已确认</> : <>
            {rows.length > 0 && <span>{rows.length} 句待核对</span>}
            {unrecorded > 0 && <span>{unrecorded} 句待录制</span>}
          </>}
        </span>
      </Button> : <span>可先设置角色音色，应用剧本后逐句确认</span>}
      {(!total || expanded) && <div className="dub-chat-links">
        <Button size="sm" variant="ghost" disabled={locked} onClick={() => openDesk({ line: rows[0]?.line ?? 0, profiles: true })}>
          <Mic2 aria-hidden="true" />声音档案
        </Button>
        {total > 0 && <Button size="sm" variant="ghost" disabled={locked} onClick={() => openDesk({ line: rows[0]?.line ?? 0, profiles: false })}>
          <ListMusic aria-hidden="true" />全部 {total} 句
        </Button>}
      </div>}
    </div>
    {expanded && total > 0 && noticeCurrent && <p role="status">{notice.text}</p>}
    {expanded && total > 0 && unrecorded > 0 && !rows.length && <p>设置角色音色后，可以在群里点名试音。</p>}
    {expanded && rows.length > 0 && <div className="dub-chat-body">
      {rows.map(row => {
        const asset = row.status === '待核对' && row.current?.voiceTake ? row.current : row.candidate;
        return <article key={row.node}>
          <div className="dub-actions"><strong>{row.speaker} · 第 {row.line} 行</strong>
            <span>{asset && asset !== row.current ? '候选录音' : row.status}</span>
            <Button size="xs" variant="ghost" disabled={locked} onClick={() => openDesk({ line: row.line, profiles: false })}>查看版本</Button>
          </div>
          <p>{row.text}</p>
          {asset && <>
            <Recording key={asset.id} asset={asset} />
            <div className="dub-actions">
              <span>{asset.voiceTake?.referenceId ? `音色 ${asset.voiceTake.referenceId}` : '自由试音，未指定固定音色'}</span>
              <Button size="xs" disabled={locked} onClick={() => void approve(row, asset)}>
                <Check size={13} />{row.voice && asset !== row.current ? '确认替换' : '确认使用'}
              </Button>
            </div>
          </>}
        </article>;
      })}
    </div>}
    {desk && <DubbingDesk chatId={chatId} quick={false} initialProfiles={desk.profiles} review={review} episode={episode} projects={projects}
      capabilities={capabilities} selectedLine={desk.line} onClose={() => openDesk(undefined)} />}
  </section>;
}

export default function DubbingDesk({ chatId, initialProfiles, quick, review, episode, projects, capabilities, selectedLine, onClose }: Props) {
  const { project, assets } = projects;
  const voices = useVoices();
  const [creation, create] = useState<Creation>();
  const [submitted, setSubmitted] = useState<Submission>();
  const target = tulaiWorkspace && chatId ? { chatId, episodeId: episode.id, projectId: project.id, title: project.title } : undefined;
  const { rows, confirmed, missing, unverified, batch, files } = review;
  const [tab, setTab] = useState(initialProfiles ? 'profiles' : rows.length ? 'lines' : 'free');
  const [node, setNode] = useState(rows.find(item => item.line === selectedLine)?.node ?? rows[0]?.node);
  const row = rows.find(item => item.node === node) ?? rows[0];
  const narrator = { actor: '@narrator', speaker: '旁白' };
  const roles = [...new Map([...rows, ...(project.voiceProfiles ?? []), narrator].map(item => [roleKey(item), item])).values()];
  const [roleId, setRoleId] = useState(roleKey(row ?? narrator));
  const role = roleId === 'new' ? { actor: '', speaker: '' } : roles.find(item => roleKey(item) === roleId) ?? roles[0];
  const profile = profileFor(project.voiceProfiles, role);
  const [selected, select] = useState<string>();
  const [free, setFree] = useState(defaults);
  const [text, setText] = useState('');
  const [last, setLast] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [batchReady, setBatchReady] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const disabled = capabilities.settings?.disabled.includes('generate_speech');
  const available = tulaiWorkspace ? !!target && !!voices.items?.length : capabilities.settings?.fish?.configured && !disabled;
  const matchingVoice = (id: string) => voices.items?.find(item => voiceKey(item) === id);
  const freeRequest = speechSchema.safeParse({ ...cleanSettings(free), text });
  const audio = assets.filter(item => item.type.startsWith('audio/')).sort((a, b) => b.addedAt - a.addedAt);
  const initial = row?.status === '已确认' ? row.current : row?.candidate ?? row?.current ?? row?.versions[0];
  const picked = selected ? files.get(selected) : initial;
  const isBound = !!picked && picked.id === row?.assetId;
  const take = picked?.voiceTake;
  const otherTake = take?.node && row && !takeMatches(take, episode.id, row, row.profile);
  function navigate(next: string) { setTab(next); setError(''); setNotice(''); setBatchReady(false); }
  function focus(item: Row) { navigate('lines'); setNode(item.node); setRoleId(roleKey(item)); select(undefined); }
  function run(work: (signal: AbortSignal) => Promise<string>) {
    if (controller.current) return;
    const job = new AbortController();
    controller.current = job;
    setBusy(true); setError(''); setNotice(''); setBatchReady(false);
    void work(job.signal).then(setNotice).catch(reason => {
      if (job.signal.aborted) setNotice('已停止，已入库的录音会保留。');
      else { setError(reason instanceof Error ? reason.message : '操作失败，请重试'); setNotice(''); }
    }).finally(() => { setBusy(false); controller.current = null; });
  }
  async function record(request: Speech, signal: AbortSignal, line?: Row) {
    if (tulaiWorkspace) throw Error('请使用图来配音档位。');
    const blob = await generateSpeech(request, signal);
    const durationMs = await duration(blob, signal);
    signal.throwIfAborted();
    const take = { ...request, durationMs, ...(line && { episodeId: episode.id, node: line.node, actor: line.actor, speaker: line.speaker }) };
    const file = new File([blob], speechFilename(take, crypto.randomUUID()), { type: 'audio/mpeg' });
    const [asset] = await projects.addFiles(project.id, [file], { kind: 'generated' }, take);
    return asset.id;
  }
  function generate(lines: Row[]) {
    run(async signal => {
      for (const [i, item] of lines.entries()) {
        signal.throwIfAborted();
        setNotice(`正在合成 ${i + 1} / ${lines.length} · ${item.speaker} · 第 ${item.line} 行`);
        if (!item.profile) throw new Error('请先配置声音档案');
        try {
          const id = await record(lineSpeech(item, item.profile), signal, item);
          if (item.node === row.node) select(id);
        } catch (failure) {
          throw new Error(`第 ${item.line} 行未完成，已保存 ${i} 条。${failure instanceof Error ? failure.message : ''}`);
        }
      }
      return `已保存 ${lines.length} 条候选录音，试听确认后才会写入台词。`;
    });
  }
  const saveProfile = (value?: VoiceProfile) => run(async () => {
    if (roleId === 'new' && value && (value.actor.startsWith('@') || roles.some(item => item.actor === value.actor))) {
      throw new Error('角色 ID 已占用，请选择已有角色或换一个 ID');
    }
    await projects.saveVoiceProfile(project.id, value ?? role, value);
    if (value) setRoleId(roleKey(value));
    return value ? `已保存${value.speaker}的声音档案` : '档案已移除，录音仍保留在素材库。';
  });
  function apply(asset?: ProjectAsset) {
    run(async signal => {
      await approveRecording(projects, episode, row, signal, asset);
      select(asset?.id);
      return asset ? `第 ${row.line} 行已确认，预览和导出将使用这条录音。` : '已解除本句配音，原文件仍在素材库。';
    });
  }
  function tryVoice(value: VoiceProfile) {
    setFree({ referenceId: value.referenceId, speed: value.speed, direction: value.direction });
    setText(rows.find(item => roleKey(item) === roleKey(value))?.text ?? '你好，很高兴听到你的声音。');
    setLast(undefined); navigate('free');
  }
  const inUse = new Set(review.usage.filter(item => item.lines.length).map(item => item.assetId));
  const unbound = audio.filter(item => !inUse.has(item.id) && (!item.voiceTake?.episodeId || item.voiceTake.episodeId === episode.id));
  return <Dialog open onOpenChange={open => { if (!open) { controller.current?.abort(); onClose(); } }}>
    <StudioModal className="dub-desk" data-quick={quick}>
      <DialogHeader><DialogTitle><StarterIcon role="sound_designer" />{quick ? tulaiWorkspace ? '自由合成' : 'Fish Audio · 自由合成' : '配音工作台'}</DialogTitle>
        <DialogDescription>{quick ? project.title : `${episode.title} · 已确认 ${confirmed} / ${rows.length} · ${missing} 句未配音`}</DialogDescription>
      </DialogHeader>
      {!quick && <Tabs value={tab} onValueChange={navigate}><TabsList aria-label="配音功能">
        {Object.entries({ lines: '逐句配音', profiles: '声音档案', free: '自由合成', check: '成片检查' }).map(([id, title]) =>
          <TabsTrigger key={id} value={id} disabled={busy}>{title}</TabsTrigger>)}
      </TabsList></Tabs>}
      {target && <GenerationJobs speechEpisode={episode.id} projectId={project.id} submitted={submitted}
        onSaved={([asset]) => {
          if (!asset) return;
          projects.receiveGeneration(asset);
          if (asset.voiceTake?.node === row?.node) select(asset.id);
          if (!asset.voiceTake?.node) setLast(asset.id);
          setNotice(asset.voiceTake?.node ? '已存为候选录音，试听后可确认使用。' : '已保存到项目素材库。');
        }} />}
      {creation && target && <GenerationDialog target={target} creation={creation}
        onQueued={value => { setSubmitted(value); setNotice(''); }} close={() => create(undefined)} />}
      {tab === 'lines' && (row ? <div className="dub-split">
        <div className="dub-rail">
          <div className="dub-rail-head"><strong>本集台词</strong>
            {!tulaiWorkspace && <Button variant="outline" size="xs" disabled={busy || !available || !batch.length} onClick={() => setBatchReady(true)}>批量补录 {batch.length} 句</Button>}</div>
          {rows.map(item => <Button key={item.node} variant="ghost" className="dub-line" aria-pressed={item.node === row.node} disabled={busy} onClick={() => focus(item)}>
            <strong><small>{String(item.line).padStart(2, '0')}</small>{item.speaker}</strong><span data-status={item.status}>{item.status}</span><p>{item.text}</p>
          </Button>)}
        </div>
        <div className="dub-main" key={row.node}>
          {batchReady ? <><h3>确认补录 {batch.length} 句</h3>
            <p>仅合成已指定音色、缺录或需要更新的台词。已有可用候选的句子会跳过。逐条保存，随时可停止。</p>
            <div className="dub-actions"><Button onClick={() => generate(batch)}>开始合成</Button><Button variant="outline" onClick={() => setBatchReady(false)}>取消</Button></div>
            {batch.map(item => <p key={item.node}>第 {item.line} 行 · {item.speaker}　{item.text}</p>)}
          </> : <>
            <div className="dub-script-card">
              <div className="dub-meta"><strong>{row.speaker}</strong><span>L{row.line} · {row.node}</span><span className="dub-badge" data-status={row.status}>{row.status}</span></div>
              <blockquote>{row.text}</blockquote>
              <div className="dub-actions">
                {row.profile && <Button size="sm" disabled={busy || !available || tulaiWorkspace && !matchingVoice(row.profile.referenceId)}
                  onClick={() => tulaiWorkspace ? create({ kind: 'speech', line: row, voice: row.profile!.referenceId }) : generate([row])}><Mic2 size={14} />{row.versions.length ? '再录一版' : '生成本句'}</Button>}
                <Button size="sm" variant={row.profile ? 'outline' : 'default'} disabled={busy} onClick={() => { setRoleId(roleKey(row)); navigate('profiles'); }}><SlidersHorizontal size={14} />{row.profile ? tulaiWorkspace ? matchingVoice(row.profile.referenceId)?.tier ?? '更新声音档案' : `声音档案 · ${row.profile.speed}×` : '设置声音档案'}</Button>
              </div>
            </div>
            <div className="dub-takes">
              <div className="dub-takes-head"><Label htmlFor="dub-take">录音版本 <span>{row.versions.length}</span></Label>
                <Input hidden className="hidden" type="file" ref={upload} accept="audio/*" onChange={event => {
                  const file = event.target.files?.[0]; event.target.value = '';
                  if (file) run(async signal => {
                    await duration(file, signal);
                    const [asset] = await projects.addFiles(project.id, [file]); select(asset.id);
                    return '录音已导入，确认后写入本句。';
                  });
                }} />
                <Button variant="ghost" size="xs" disabled={busy} onClick={() => upload.current?.click()}><Upload size={13} /> 导入录音</Button></div>
              <Select value={picked?.id ?? ''} onValueChange={select} disabled={busy || !audio.length}>
                <SelectTrigger id="dub-take"><SelectValue placeholder={audio.length ? '从项目音频中选择' : '暂无录音，可导入或生成'} /></SelectTrigger>
                <SelectContent className="studio-project-options dub-options" position="popper">
                  {[...row.versions, ...audio.filter(asset => !row.versions.includes(asset))].map(item => <SelectItem key={item.id} value={item.id}>
                    {item.id === row.assetId ? '使用中 · ' : ''}{row.versions.includes(item) ? `第 ${row.versions.length - row.versions.indexOf(item)} 版 · ` : ''}{item.name}{!item.voiceTake && ` · ${item.id.slice(0, 6)}`}
                  </SelectItem>)}
                </SelectContent>
              </Select>
              {(picked || row.url) && <Recording key={picked?.id ?? row.url} asset={picked} src={row.url} />}
              {take && <p className="dub-take-meta">{take.speaker ?? '自由合成'} · {tulaiWorkspace ? matchingVoice(take.referenceId ?? '')?.tier ?? '项目录音' : take.speed + '×'}{take.direction && ` · ${take.direction}`} · 「{take.text}」</p>}
              {otherTake && !(isBound && row.status === '已确认') && <p className="dub-warning">录音来自不同的台词或音色，请试听核对。</p>}
              <div className="dub-takes-foot">
                {row.voice && <Button variant="ghost" size="sm" disabled={busy} onClick={() => apply()}>解除配音</Button>}
                <Button size="sm" disabled={busy || !picked || (isBound && row.status === '已确认')} onClick={() => apply(picked)}><Check size={14} />{isBound ? row.status === '已确认' ? '已确认' : '重新确认' : row.voice ? '确认替换' : '确认使用'}</Button>
              </div>
            </div>
          </>}
        </div>
      </div> : <div className="dub-main"><p>{review.error ?? '本集没有对白或旁白。'}</p></div>)}
      {tab === 'profiles' && <div className="dub-split">
        <div className="dub-rail"><div className="dub-rail-head"><strong>项目角色</strong><Button variant="outline" size="xs" disabled={busy} onClick={() => { setRoleId('new'); navigate('profiles'); }}>新建角色</Button></div>
          {roles.map(item => <Button variant="ghost" key={roleKey(item)} className="dub-line" aria-pressed={roleKey(role) === roleKey(item)} disabled={busy} onClick={() => { setRoleId(roleKey(item)); navigate('profiles'); }}>
            <strong>{item.speaker}</strong><span>{profileFor(project.voiceProfiles, item) ? '已配置' : '待设置'}</span><p>{item.actor === '@narrator' ? '未指定角色' : item.actor} · 本集 {rows.filter(row => roleKey(row) === roleKey(item)).length} 句</p>
          </Button>)}
        </div>
        <div className="dub-main" key={roleKey(role)}><ProfileForm voices={voices} key={roleKey(role) + JSON.stringify(profile)} role={role} profile={profile} busy={busy} save={saveProfile} tryVoice={tryVoice} /></div>
      </div>}
      {tab === 'free' && <div className="dub-main dub-single">
        {!!project.voiceProfiles?.length && <div className="dub-actions"><span>套用档案</span>{project.voiceProfiles.map(item => <Button variant="outline" size="xs" key={roleKey(item)} disabled={busy} onClick={() => setFree(item)}>{item.speaker}</Button>)}</div>}
        <div className="dub-read-head"><Label htmlFor="dub-text">朗读文本</Label><small>{text.length} / 2000</small></div>
        <Textarea id="dub-text" maxLength={2000} rows={4} value={text} placeholder="输入旁白、广播或试音台词，合成后保存到项目素材库…" onChange={event => setText(event.target.value)} />
        {tulaiWorkspace ? <>
          <VoiceChoice voices={voices} value={free.referenceId} disabled={busy}
            onChange={referenceId => setFree({ ...defaults, referenceId })} />
          <div className="dub-actions"><Button size="sm" disabled={!available || !text.trim() || !matchingVoice(free.referenceId)}
            onClick={() => create({ kind: 'speech', voice: free.referenceId, prompt: text })}><Mic2 size={14} />合成配音</Button></div>
        </> : <>
        <VoiceFields value={free} change={setFree} optional />
        <div className="dub-actions"><Button size="sm" disabled={!freeRequest.success || !available || busy} onClick={() => run(async signal => {
          setLast(await record(freeRequest.data!, signal)); return '已保存到项目素材库。';
        })}><Mic2 size={14} />合成并保存</Button></div></>}
        {last && files.has(last) && <><p className="dub-take-meta">{files.get(last)?.name}</p><Recording key={last} asset={files.get(last)} /></>}
      </div>}
      {tab === 'check' && <div className="dub-main dub-single">
        <div className="dub-stats">
          <div><strong>{confirmed}</strong><span>已确认</span></div>
          <div><strong>{unverified}</strong><span>待核对</span></div>
          <div><strong>{missing}</strong><span>未配音</span></div>
        </div>
        {(review.blocker || review.error) && <p className="dub-warning">{review.blocker ?? review.error}</p>}
        {rows.filter(item => item.status !== '已确认').map(item => <Button key={item.node} className="dub-audit" variant="ghost" onClick={() => focus(item)}><span className="dub-badge" data-status={item.status}>{item.status}</span><strong>L{item.line} · {item.speaker} · {item.text}</strong><ChevronRight size={14} /></Button>)}
        {review.visualNote && <p className="dub-warning">{review.visualNote}</p>}
        <h3>画面与音频</h3>
        {review.usage.map(item => {
          const line = item.assetId && item.id === `dub.${item.assetId}` ? rows.find(row => row.voice === item.id) : undefined;
          const file = item.assetId ? files.get(item.assetId) : undefined;
          const description = !item.assetId ? `舞台内置 · ${item.type === 'audio' ? '声音' : '画面'}`
            : !file ? '文件缺失' : line ? line.text : file.name;
          return <div className="dub-use" key={item.id}>
            <strong title={item.id}>{line ? `${line.speaker}配音` : item.id}</strong>
            <span title={file?.name}>{description}</span><small>{item.lines.length ? `L${item.lines.join('、')}` : '未调用'}</small>
          </div>;
        })}
        {!!unbound.length && <><h3>未使用音频 · {unbound.length}</h3>
          {unbound.map(item => <div className="dub-use" key={item.id}><strong>{item.voiceTake?.speaker ?? '项目音频'}</strong><span>{item.name}</span><small>{item.id.slice(0, 6)}</small></div>)}
        </>}
      </div>}
      <footer data-ready={!!available} data-busy={busy}><span className={error ? 'dub-warning' : ''} role={error ? 'alert' : 'status'}>{error || notice || (tulaiWorkspace ? !target ? '请先选中本集对话' : '' : available ? 'Fish Audio 已就绪' : disabled ? 'Fish Audio 已停用 · 前往工具页开启' : '未配置 Fish Audio · 前往工具页配置，或直接导入本地录音')}</span>
        {busy && <Button variant="outline" size="xs" onClick={() => controller.current?.abort()}><Square size={12} />停止</Button>}
      </footer>
    </StudioModal>
  </Dialog>;
}
