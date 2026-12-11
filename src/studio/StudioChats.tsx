import { Clapperboard, Folder, FolderOpen, MessageCircle, MessageSquarePlus, Trash2 } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger } from '@/components/ui/select';
import type { ProjectSummary, StudioChat, StudioEpisode } from './projectStore';

export function ProjectPicker({ project, projects, loading, onSelect }: {
  project: Pick<ProjectSummary, 'id' | 'title'>;
  projects: Pick<ProjectSummary, 'id' | 'title'>[];
  loading: boolean;
  onSelect(id: string): void;
}) {
  return <Select value={project.id} disabled={loading} onValueChange={onSelect}>
    <SelectTrigger className="studio-project-picker" aria-label="选择项目" title={project.title}>
      <FolderOpen size={15} aria-hidden="true" /> <span>{project.title.split('（')[0]}</span>
    </SelectTrigger>
    <SelectContent className="studio-project-options" position="popper" align="start" side="top" sideOffset={6}>
      <SelectGroup>
        <SelectLabel>在项目中创作</SelectLabel>
        {projects.map(({ id, title }) => <SelectItem key={id} value={id} textValue={title}>
          <Folder size={16} aria-hidden="true" /> <span title={title}>{title.split('（')[0]}</span>
        </SelectItem>)}
      </SelectGroup>
    </SelectContent>
  </Select>;
}

export function EpisodePicker({ episode, episodes, loading, onSelect }: {
  episode: StudioEpisode;
  episodes: StudioEpisode[];
  loading: boolean;
  onSelect(id: string): void;
}) {
  return <Select value={episode.id} disabled={loading} onValueChange={onSelect}>
    <SelectTrigger className="studio-project-picker studio-episode-picker" aria-label="选择当前剧集" title={episode.title}>
      <Clapperboard size={15} aria-hidden="true" /> <span>第 {episode.number} 集</span>
    </SelectTrigger>
    <SelectContent className="studio-project-options" position="popper" align="start" side="top" sideOffset={6}>
      <SelectGroup>
        <SelectLabel>在剧集中创作</SelectLabel>
        {episodes.map(({ id, title, number }) => <SelectItem key={id} value={id} textValue={title}>
          <Clapperboard size={15} aria-hidden="true" /> <span title={title}>{title === `第 ${number} 集` ? title : `第 ${number} 集 · ${title}`}</span>
        </SelectItem>)}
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
  return <div className="studio-chat-links">
    {chats.map(chat => {
      const working = activeChats.has(chat.id);
      return <div key={chat.id} className="studio-chat-row">
        <Button variant="ghost" className="studio-chat-link" aria-current={chat.id === chatId ? 'true' : undefined}
          title={chat.title} aria-label={working ? `${chat.title}，正在生成` : undefined}
          onClick={() => onSelect(chat.id)}><MessageCircle size={15} aria-hidden="true" /><span>{chat.title}</span>
          {working && <i className="studio-chat-running-dot" aria-hidden="true" />}
        </Button>
        {onDelete && <Button variant="ghost" size="icon-xs" className="studio-chat-delete studio-danger-ghost" disabled={working}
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
    <DialogContent className="studio-dialog studio-chat-dialog" onCloseAutoFocus={event => {
      event.preventDefault();
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    }}>
      <DialogHeader>
        <DialogTitle>本集对话</DialogTitle>
        <DialogDescription>{projectTitle}</DialogDescription>
      </DialogHeader>
      <Button disabled={loading} variant="outline" onClick={onCreate}><MessageSquarePlus size={16} /> 新建对话</Button>
      <ChatList chats={chats} chatId={chatId} activeChats={activeChats} onSelect={onSelect} onDelete={onDelete} />
    </DialogContent>
  </Dialog>;
}
