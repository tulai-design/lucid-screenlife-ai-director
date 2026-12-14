import StudioModal from './StudioModal';
import { BookOpen, Clapperboard, FolderOpen, Play, MessageCircle, Plus, Trash2 } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger } from '@/components/ui/select';
import { productionManifest } from '../stages/registry';
import { isLocalProject } from '../director/workspaceTools';
import type { ProjectSummary, StudioChat, StudioEpisode } from './projectStore';

export function ProjectPicker({ project, projects, loading, onSelect, side = 'top' }: {
  project: Pick<ProjectSummary, 'id' | 'title'>;
  projects: Pick<ProjectSummary, 'id' | 'title' | 'stageId'>[];
  loading: boolean;
  onSelect(id: string): void;
  side?: 'top' | 'bottom';
}) {
  const local = projects.filter(item => isLocalProject(item.id));
  const samples = projects.filter(item => !isLocalProject(item.id));
  return <Select value={project.id} disabled={loading} onValueChange={onSelect}>
    <SelectTrigger className="studio-project-picker" aria-label="选择项目" title={project.title}>
      <FolderOpen size={15} aria-hidden="true" /> <span>{isLocalProject(project.id) ? project.title : project.title.split('（')[0]}</span>
    </SelectTrigger>
    <SelectContent className="studio-project-options" position="popper" align="start" side={side} sideOffset={6} collisionPadding={10}>
      {local.length > 0 && <SelectGroup>
        <SelectLabel className="studio-menu-label">我的项目</SelectLabel>
        {local.map(({ id, title, stageId }) => <SelectItem key={id} value={id} textValue={title}>
          <span className="studio-menu-item-row">
            <span className="studio-menu-folder" data-stage={stageId} aria-hidden="true" />
            <span className="studio-menu-copy">
              <span className="studio-menu-text" title={title}>{title}</span>
              <small>{productionManifest(stageId).name}</small>
            </span>
          </span>
        </SelectItem>)}
      </SelectGroup>}
      {local.length > 0 && samples.length > 0 && <SelectSeparator className="studio-menu-sep" />}
      {samples.length > 0 && <SelectGroup>
        <SelectLabel className="studio-menu-label">示例剧本</SelectLabel>
        {samples.map(({ id, title }) => <SelectItem key={id} value={id} textValue={title}>
          <span className="studio-menu-item-row">
            <span className="studio-menu-icon"><BookOpen size={13} aria-hidden="true" /></span>
            <span className="studio-menu-text" title={title}>{title.split('（')[0]}</span>
          </span>
        </SelectItem>)}
      </SelectGroup>}
    </SelectContent>
  </Select>;
}

export function EpisodePicker({ projectTitle, episode, episodes, loading, onSelect, side }: {
  projectTitle: string;
  side: 'top' | 'bottom';
  episode: StudioEpisode;
  episodes: StudioEpisode[];
  loading: boolean;
  onSelect(id: string): void;
}) {
  return <Select value={episode.id} disabled={loading} onValueChange={onSelect}>
    <SelectTrigger className="studio-project-picker studio-episode-picker" aria-label="选择当前剧集" title={episode.title}>
      <Clapperboard size={15} aria-hidden="true" /> <span>第 {episode.number} 集</span>
    </SelectTrigger>
    <SelectContent className="studio-project-options studio-episode-options" position="popper" align="start" side={side} sideOffset={6} collisionPadding={10}>
      <SelectGroup>
        <SelectLabel className="studio-menu-label" title={projectTitle}>{projectTitle}</SelectLabel>
        {episodes.map(({ id, title, number, script, manuscriptApprovalId, selectedManuscriptId }) => {
          const status = script.trim() ? '已有剧本' : manuscriptApprovalId ? '原稿已定稿' : selectedManuscriptId ? '已选原稿' : '暂无剧本';
          const defaultTitle = title.replace(/\s/g, '') === `第${number}集`;
          return <SelectItem key={id} value={id} textValue={`第 ${number} 集 ${title}`}>
            <span className="studio-menu-item-row">
              <span className="studio-menu-slate" aria-hidden="true">
                {defaultTitle ? <Play fill="currentColor" strokeWidth={0} /> : String(number).padStart(2, '0')}
              </span>
              <span className="studio-menu-copy">
                {!defaultTitle && <span className="sr-only">第 {number} 集</span>}
                <span className="studio-menu-text" title={title}>{title}</span>
                <small>{status}</small>
              </span>
            </span>
          </SelectItem>;
        })}
      </SelectGroup>
    </SelectContent>
  </Select>;
}

interface ChatListProps {
  chats: StudioChat[];
  chatId?: string;
  activeChats: ReadonlySet<string>;
  onSelect(id: string): void;
  onDelete?(chat: StudioChat): void;
}

export function ChatList({ chats, chatId, activeChats, onSelect, onDelete }: ChatListProps) {
  return <div className="studio-modal-body studio-chat-links">
    {chats.map(chat => {
      const working = activeChats.has(chat.id);
      return <div key={chat.id} className="studio-chat-row">
        <Button variant="ghost" className="studio-chat-link" aria-current={chat.id === chatId ? 'true' : undefined}
          title={chat.title} aria-label={working ? `${chat.title}，正在生成` : undefined}
          onClick={() => onSelect(chat.id)}><MessageCircle size={15} aria-hidden="true" /><span>{chat.title}</span>
          {working && <i className="studio-chat-running-dot" aria-hidden="true" />}
        </Button>
        {onDelete && <Button variant="ghost" size="icon" className="studio-chat-delete studio-danger-ghost" disabled={working}
          title={`删除对话 ${chat.title}`} aria-label={`删除对话 ${chat.title}`}
          onClick={() => onDelete(chat)}><Trash2 size={14} /></Button>}
      </div>;
    })}
  </div>;
}

export function ChatPicker({ open, onClose, onCreate, loading, chats, chatId, activeChats, onSelect, onDelete, projectTitle, opener }: ChatListProps & {
  open: boolean;
  onClose(): void;
  onCreate(): void;
  loading: boolean;
  projectTitle: string;
  opener: RefObject<HTMLButtonElement | null>;
}) {
  return <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
    <StudioModal className="studio-chat-dialog" fallbackFocus={opener}>
      <DialogHeader>
        <DialogTitle>本集对话</DialogTitle>
        <DialogDescription title={projectTitle}>{projectTitle}</DialogDescription>
      </DialogHeader>
      <Button className="studio-chat-create" disabled={loading} variant="ghost" onClick={onCreate}><Plus /> 新建对话</Button>
      <ChatList chats={chats} chatId={chatId} activeChats={activeChats} onSelect={onSelect} onDelete={onDelete} />
    </StudioModal>
  </Dialog>;
}
