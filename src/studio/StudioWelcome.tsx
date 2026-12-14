import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLE_PRESETS } from '../director/crewProtocol';
import { AudioLines, Camera, ScanEye, ArrowUpRight, Clapperboard, CodeXml, FileText, FolderOpen, Image as ImageIcon, MessageCircle, Film, Palette, PenLine, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SPECIALIST_ROLES, STUDIO_ROLES, type SpecialistRole, type StudioRole } from '../director/agentProtocol';
import type { ProjectAsset, ProjectResource, StudioChat, StudioEpisode } from './projectStore';
import { MemberIcon } from './StudioTeam';
import { useObjectUrl } from './MediaPreviewDialog';
import StarterIcon from './StarterIcon';
import './StudioWelcome.css';

const ROLE_ICONS = { clapperboard: Clapperboard, pen: PenLine, palette: Palette, camera: Camera, audio: AudioLines, code: CodeXml, check: ScanEye };

function CrewPortrait({ role }: { role: StudioRole }) {
  const Icon = ROLE_ICONS[ROLE_PRESETS[role].portrait.icon];
  return <span className="studio-crew-portrait" data-role={role}>
    <MemberIcon member={role} animated /><span className="studio-crew-role" aria-hidden="true"><Icon size={11} /></span>
  </span>;
}

export function WelcomeCrew({ members, onManage }: { members: SpecialistRole[]; onManage(): void }) {
  const roster: StudioRole[] = ['director', ...members];
  const label = roster.length > 4 ? '专业制作组' : roster.map(member => STUDIO_ROLES[member].name).join('、');
  return <div className="studio-chat-welcome">
    <TooltipProvider delayDuration={150}>
      <div className="studio-welcome-stack" aria-label="本群 AI 剧组">
        {roster.slice(0, 5).map(role => <Tooltip key={role}><TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="studio-welcome-person" aria-label={`查看${STUDIO_ROLES[role].name}的成员配置`} onClick={onManage}>
            <CrewPortrait role={role} />
          </Button>
        </TooltipTrigger><TooltipContent>{STUDIO_ROLES[role].name}</TooltipContent></Tooltip>)}
        {roster.length > 5 && <Button variant="ghost" size="icon" className="studio-welcome-overflow" aria-label={`查看全部 ${roster.length} 位 AI 成员`} onClick={onManage}>+{roster.length - 5}</Button>}
        {members.length < SPECIALIST_ROLES.length && <Tooltip><TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="studio-welcome-invite" aria-label="邀请剧组成员" onClick={onManage}><Plus size={18} /></Button>
        </TooltipTrigger><TooltipContent>邀请剧组成员</TooltipContent></Tooltip>}
      </div>
    </TooltipProvider>
    <p className="studio-welcome-roster" role="status">{label}<span>{roster.length} 位 AI 成员在群</span></p>
    <h2>让故事，从这块屏幕开始。</h2>
  </div>;
}

interface Props {
  members: SpecialistRole[];
  episode: StudioEpisode;
  projectTitle: string;
  busy: boolean;
  inviting?: SpecialistRole;
  onStart(text: string, member?: SpecialistRole): Promise<boolean>;
  recentChats: StudioChat[];
  assets: ProjectAsset[];
  resources: ProjectResource[];
  onChat(id: string): void;
  onReference(id: string): void;
  onResources(tab: 'media' | 'manuscripts', manuscriptId?: string): void;
}

const itemLabels = { chat: '对话', manuscript: '原稿', image: '配图', video: '视频', voice: '配音', audio: '音频' };

function mediaKind(asset: ProjectAsset): 'image' | 'video' | 'voice' | 'audio' {
  if (asset.type.startsWith('image/')) return 'image';
  if (asset.type.startsWith('video/')) return 'video';
  return asset.voiceTake ? 'voice' : 'audio';
}

function AssetThumbnail({ asset }: { asset: ProjectAsset }) {
  const kind = mediaKind(asset);
  const url = useObjectUrl(kind === 'image' ? asset.file : asset.cover);
  const [failed, setFailed] = useState<string>();
  if (url && failed !== url) return <img src={url} alt="" loading="lazy" onError={() => setFailed(url)} />;
  const Icon = kind === 'image' ? ImageIcon : kind === 'video' ? Film : AudioLines;
  return <Icon size={17} />;
}

function displayAssetName(asset: ProjectAsset) {
  const name = asset.name.replace(/\.[^.]+$/, '');
  if (/^(微信图片|IMG[_-]|DSC[_-]|[a-f\d]{8}-[a-f\d-]{25}|\d{12,})/i.test(name)) {
    return `项目${itemLabels[mediaKind(asset)]}`;
  }
  return name;
}

function relative(timestamp: number) {
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

// The invitation and editable prompt are committed before any visual feedback.
function flashStarter(button: HTMLButtonElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
  const rim = button.closest('.studio-conversation-footer')?.querySelector('.lucid-composer-overlay');
  const spark = button.querySelector('.studio-starter-spark');
  if (!rim || !spark) return [];
  const from = spark.getBoundingClientRect();
  const to = rim.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.bottom - (from.top + from.height / 2);
  const tint = getComputedStyle(button).getPropertyValue('--role-tint').trim();
  return [
    spark.animate([
      { opacity: 0, transform: 'scale(.4)' },
      { opacity: 1, transform: `translate(${dx * .2}px, ${dy * .4}px)` },
      { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(1.6)` },
    ], { duration: 330, easing: 'ease-in-out' }),
    rim.animate([
      { boxShadow: 'none' },
      { boxShadow: `inset 0 -2px 0 ${tint}, 0 5px 20px -7px ${tint}`, offset: .25 },
      { boxShadow: 'none' },
    ], { delay: 215, duration: 435, easing: 'ease-out' }),
  ];
}

export default function StudioWelcome({ members, episode, projectTitle, busy, inviting, onStart, recentChats, assets, resources, onChat, onReference, onResources }: Props) {
  const [hovered, setHovered] = useState<StudioRole>();
  const [focused, setFocused] = useState<StudioRole>();
  const feedback = useRef<Animation[]>([]);
  useEffect(() => () => feedback.current.forEach(animation => animation.cancel()), []);

  async function start(button: HTMLButtonElement, role: StudioRole, prompt: string) {
    const started = await onStart(prompt, role === 'director' ? undefined : role);
    if (!started || !button.isConnected) return;
    feedback.current.forEach(animation => animation.cancel());
    feedback.current = flashStarter(button);
  }

  const starters: { role: StudioRole; title: string; detail: string; prompt: string }[] = [
    { role: 'director', title: '构思故事', detail: '从一个反转，搭出故事骨架', prompt: '帮我构思一幕适合当前舞台的微电影，用一个容易被忽略的细节铺垫反转。先给我故事节拍和人物设定。' },
    { role: 'writer', title: '写原稿', detail: '让人物、对白和场次成形', prompt: `@编剧 请为「${projectTitle}」第 ${episode.number} 集撰写一份故事原稿，包含场次节奏、人物对白和情绪转折。` },
    { role: 'cinematographer', title: '设计分镜', detail: '安排首帧布局、镜头与焦点', prompt: '@摄影 请先核对舞台能力，再为本集设计每场首帧布局、逐 Beat 镜头、动作与字幕安全区。' },
    { role: 'art_director', title: '准备配图', detail: '为镜头寻找合适的画面', prompt: '@美术 请结合本集氛围，规划背景、场景配图或角色形象。先查看可用素材，需要补图时再使用已授权的生图工具。' },
    { role: 'script_engineer', title: '编排剧本', detail: episode.selectedManuscriptId ? '按本集定稿编排可回放的剧本' : '把剧情变成可回放的动作', prompt: `@脚本 ${episode.selectedManuscriptId ? '请根据本集选定的故事定稿' : '请根据我们已经确定的剧情'}编排可回放的 JSONL 剧本，试跑检查动作顺序，再交给导演审阅。` },
    { role: 'sound_designer', title: '设计声音', detail: '用提示音、音乐和留白叙事', prompt: '@音效 请查看本集原稿、内置音效和项目音频，给出逐 Beat 声音触发、音量、静默与停止安排。缺失音源请明确列出。' },
    { role: 'qc_reviewer', title: '审片', detail: '核查阅读、遮挡和音画同步', prompt: '@审片 请对当前候选核查阅读时长、运镜频率、字幕遮挡和音画同步，逐项列出证据与 P0/P1。没有候选或测量证据时请明确说明。' },
  ];
  const preview = starters.find(item => item.role === (inviting ?? hovered ?? focused));
  const recent = useMemo(() => {
    const files = [
      ...resources.filter(item => item.kind === 'manuscript').map(item => ({
        kind: 'manuscript' as const, id: item.id, title: item.title, time: item.createdAt, asset: undefined, action: '查看原稿',
      })),
      ...assets.map(asset => ({
        kind: mediaKind(asset), id: asset.id, title: displayAssetName(asset), time: asset.addedAt, asset, action: '引用到对话',
      })),
    ].sort((a, b) => b.time - a.time);
    const chats = recentChats.map(chat => ({
      kind: 'chat' as const, id: chat.id, title: chat.title, time: chat.updatedAt, asset: undefined, action: '继续对话',
    }));
    return [...chats, ...files.slice(0, recentChats.length ? 2 : 3)].sort((a, b) => b.time - a.time);
  }, [recentChats, resources, assets]);

  return <div className="studio-empty-deck">
    <div className="studio-starter-cards" role="group" aria-label="快捷开场">
      {starters.map(({ role, title, prompt }) => {
        const joined = role === 'director' || members.includes(role);
        const name = STUDIO_ROLES[role].name;
        return <Button key={role} variant="ghost" className="studio-starter-card" data-role={role} data-joined={joined}
          data-preview={preview?.role === role || undefined} disabled={busy || Boolean(inviting)} aria-busy={inviting === role || undefined}
          aria-label={`${title}，${joined ? '' : `邀请${name}入群并`}填入可编辑的提示词`}
          onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(role); }}
          onPointerLeave={() => setHovered(undefined)}
          onFocus={event => {
            if (!event.currentTarget.matches(':focus-visible')) return;
            setHovered(undefined);
            setFocused(role);
          }}
          onBlur={() => setFocused(undefined)}
          onClick={event => void start(event.currentTarget, role, prompt)}>
          <StarterIcon role={role} />
          <span className="studio-starter-spark" aria-hidden="true" />
          {title}
        </Button>;
      })}
    </div>
    <div className="studio-starter-hint" aria-hidden="true">
      {preview && <span key={preview.role} data-role={preview.role}>
        <MemberIcon member={preview.role} />
        <strong>{inviting ? `正在邀请${STUDIO_ROLES[inviting].name}` : preview.role === 'director' || members.includes(preview.role)
          ? STUDIO_ROLES[preview.role].name : `邀请${STUDIO_ROLES[preview.role].name}入群`}</strong>
        {preview.detail}
      </span>}
    </div>
    {recent.length > 0 && <section className="studio-start-resources" aria-label="继续创作">
      <header><h3>继续创作</h3><Button variant="ghost" size="xs" onClick={() => onResources('media')}><FolderOpen size={15} /> 资源库</Button></header>
      <ul>
        {recent.map(({ id, kind, title, time, asset, action }) => <li key={`${kind}:${id}`}>
          <Button variant="ghost" className="studio-start-resource" title={asset?.name ?? title} aria-label={`${action}：${asset?.name ?? title}`}
            onClick={() => asset ? onReference(id) : kind === 'chat' ? onChat(id) : onResources('manuscripts', id)}>
            <span className="studio-start-thumbnail" aria-hidden="true">
              {asset ? <AssetThumbnail asset={asset} /> : kind === 'chat' ? <MessageCircle size={17} /> : <FileText size={17} />}
            </span>
            <span className="studio-start-name">{title}</span>
            <span className="studio-start-kind">{itemLabels[kind]}</span>
            <time dateTime={new Date(time).toISOString()}>{relative(time)}</time>
            <span className="studio-start-action">{action} <ArrowUpRight size={14} /></span>
          </Button>
        </li>)}
      </ul>
    </section>}
  </div>;
}
