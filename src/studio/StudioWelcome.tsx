import { ROLE_PRESETS } from '../director/crewProtocol';
import { AudioLines, Camera, CheckCheck, ArrowUpRight, Clapperboard, CodeXml, FileText, FolderOpen, Image as ImageIcon, MessageCircle, Music2, Palette, PenLine, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SPECIALIST_ROLES, STUDIO_ROLES, type SpecialistRole, type StudioRole } from '../director/agentProtocol';
import type { ProjectAsset, ProjectResource, StudioChat, StudioEpisode } from './projectStore';
import { MemberIcon } from './StudioTeam';
import { useObjectUrl } from './MediaPreviewDialog';

const ROLE_ICONS = { clapperboard: Clapperboard, pen: PenLine, palette: Palette, camera: Camera, audio: AudioLines, code: CodeXml, check: CheckCheck };

function CrewPortrait({ role, available = true, animated = false }: { role: StudioRole; available?: boolean; animated?: boolean }) {
  const Icon = ROLE_ICONS[ROLE_PRESETS[role].portrait.icon];
  return <span className="studio-crew-portrait" data-role={role} data-joined={available}>
    <MemberIcon member={role} animated={animated} /><span className="studio-crew-role" aria-hidden="true"><Icon size={11} /></span>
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
            <CrewPortrait role={role} animated />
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
  onStart(text: string, member?: SpecialistRole): void;
  recentChats: StudioChat[];
  assets: ProjectAsset[];
  resources: ProjectResource[];
  onChat(id: string): void;
  onReference(id: string): void;
  onResources(tab: 'media' | 'manuscripts'): void;
}

function AssetThumbnail({ asset }: { asset?: ProjectAsset }) {
  const isImage = Boolean(asset?.type.startsWith('image/'));
  const url = useObjectUrl(isImage ? asset?.file : undefined);
  return url ? <img src={url} alt="" loading="lazy" /> : asset ? isImage ? <ImageIcon size={16} /> : <Music2 size={16} /> : <FileText size={16} />;
}

function displayAssetName(asset: ProjectAsset) {
  const name = asset.name.replace(/\.[^.]+$/, '');
  if (/^(微信图片|IMG[_-]|DSC[_-]|[a-f\d]{8}-[a-f\d-]{25}|\d{12,})/i.test(name)) {
    return asset.type.startsWith('image/') ? '项目配图' : '项目音频';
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

export default function StudioWelcome({ members, episode, projectTitle, busy, inviting, onStart, recentChats, assets, resources, onChat, onReference, onResources }: Props) {
  const starters: { role: StudioRole; title: string; detail: string; prompt: string }[] = [
    { role: 'director', title: '构思桌面微电影', detail: '从一个反转，搭出故事骨架', prompt: '帮我构思一幕桌面微电影，通过 QQ 聊天、窗口和桌面通知展开一个有反转的短故事。先给我故事节拍和人物设定。' },
    { role: 'writer', title: '写故事原稿', detail: '让人物、对白和场次成形', prompt: `@编剧 请为「${projectTitle}」第 ${episode.number} 集撰写一份故事原稿，包含场次节奏、人物对白和情绪转折。` },
    { role: 'script_engineer', title: episode.selectedManuscriptId ? '按定稿编排剧本' : '编排 JSONL 剧本', detail: '把剧情变成可回放的动作', prompt: `@脚本 ${episode.selectedManuscriptId ? '请根据本集选定的故事定稿' : '请根据我们已经确定的剧情'}编排可回放的 JSONL 剧本，试跑检查动作顺序，再交给导演审阅。` },
    { role: 'cinematographer', title: '设计桌面分镜', detail: '安排首帧布局、镜头与焦点', prompt: '@摄影 请先核对舞台能力，再为本集设计每场首帧布局、逐 Beat 镜头、光标与字幕安全区。' },
    { role: 'sound_designer', title: '编排声音节拍', detail: '用提示音、音乐和留白叙事', prompt: '@音效 请查看本集原稿、内置音效和项目音频，给出逐 Beat 声音触发、音量、静默与停止安排。缺失音源请明确列出。' },
    { role: 'qc_reviewer', title: '审片与节奏检查', detail: '核查阅读、遮挡和音画同步', prompt: '@审片 请对当前候选核查阅读时长、运镜频率、字幕遮挡和音画同步，逐项列出证据与 P0/P1。没有候选或测量证据时请明确说明。' },
    { role: 'art_director', title: '准备配图', detail: '为镜头寻找合适的画面', prompt: '@美术 请结合本集氛围，规划壁纸、聊天配图或角色头像。先查看可用素材，需要补图时再使用已授权的生图工具。' },
  ];
  const recent = [
    ...resources.filter(item => item.kind === 'manuscript').map(item => ({ id: item.id, title: item.title, time: item.createdAt, asset: undefined })),
    ...assets.map(asset => ({ id: asset.id, title: displayAssetName(asset), time: asset.addedAt, asset })),
  ].sort((a, b) => b.time - a.time).slice(0, recentChats.length ? 2 : 3);

  return <div className="studio-empty-deck">
    <div className="studio-starter-cards" aria-label="快捷开场">
      {starters.map(({ role, title, detail, prompt }) => {
        const joined = role === 'director' || members.includes(role);
        return <Button key={role} variant="ghost" className="studio-starter-card" data-role={role} data-joined={joined}
          disabled={busy || Boolean(inviting)} aria-busy={inviting === role || undefined} aria-label={`${joined ? '' : `邀请${STUDIO_ROLES[role].name}并`}${title}`}
          onClick={() => onStart(prompt, role === 'director' ? undefined : role)}>
          <CrewPortrait role={role} available={joined} />
          <span className="studio-starter-copy"><strong>{title}</strong><small>{detail}</small></span>
          <span className="studio-starter-action" aria-hidden="true">{inviting === role ? '…' : joined ? <ArrowUpRight size={14} /> : <Plus size={14} />}</span>
        </Button>;
      })}
    </div>
    {(recent.length > 0 || recentChats.length > 0) && <section className="studio-start-resources" aria-label="继续创作">
      <header><h3>继续创作</h3><Button variant="ghost" size="xs" onClick={() => onResources('media')}><FolderOpen size={13} /> 资源库</Button></header>
      <ul>
        {recentChats.slice(0, 2).map(chat => <li key={chat.id}>
          <Button variant="ghost" className="studio-start-resource" onClick={() => onChat(chat.id)} aria-label={`继续对话：${chat.title}`}>
            <span className="studio-start-thumbnail is-chat"><MessageCircle size={17} /></span>
            <span className="studio-start-name" title={chat.title}>{chat.title}</span>
            <time dateTime={new Date(chat.updatedAt).toISOString()}>{relative(chat.updatedAt)}</time>
            <span className="studio-start-action">继续对话 <ArrowUpRight size={12} /></span>
          </Button>
        </li>)}
        {recent.map(file => <li key={file.id}>
          <Button variant="ghost" className="studio-start-resource" title={file.asset?.name ?? file.title}
            aria-label={`${file.asset ? '引用到对话' : '打开原稿'}：${file.asset?.name ?? file.title}`}
            onClick={() => file.asset ? onReference(file.id) : onResources('manuscripts')}>
            <span className="studio-start-thumbnail"><AssetThumbnail asset={file.asset} /></span>
            <span className="studio-start-name">{file.title}</span>
            <time dateTime={new Date(file.time).toISOString()}>{relative(file.time)}</time>
            <span className="studio-start-action">{file.asset ? '引用到对话' : '打开原稿'} <ArrowUpRight size={12} /></span>
          </Button>
        </li>)}
      </ul>
    </section>}
  </div>;
}
