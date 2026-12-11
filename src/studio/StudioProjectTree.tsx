import { ChevronRight, Folder, FolderOpen, Pin, PinOff, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { ProjectSummary, StudioChatSummary, StudioEpisode } from './projectStore';

interface Props {
  projectId: string;
  chatId?: string;
  projects: Pick<ProjectSummary, 'id' | 'title'>[];
  chats: StudioChatSummary[];
  activeChats: ReadonlySet<string>;
  episodes: StudioEpisode[];
  loading: boolean;
  expanded: Record<string, boolean>;
  onExpand(projectId: string, open: boolean): void;
  onOpen(projectId: string, chatId?: string): void;
  onPin(chat: StudioChatSummary): void;
  onDeleteChat(chat: StudioChatSummary): void;
}

export default function StudioProjectTree({ projectId, chatId, projects, chats, activeChats, episodes, loading, expanded, onExpand, onOpen, onPin, onDeleteChat }: Props) {
  const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
  const pinned = sorted.filter(chat => chat.pinned);

  function renderChat(chat: StudioChatSummary, showProject = false) {
    const label = chat.pinned ? '取消置顶' : '置顶';
    const Icon = chat.pinned ? PinOff : Pin;
    const episode = episodes.find(item => item.id === chat.episodeId);
    const working = activeChats.has(chat.id);
    const title = [
      chat.title, episode && `第 ${episode.number} 集`,
      showProject && projects.find(project => project.id === chat.projectId)?.title,
      working && '正在生成',
    ].filter(Boolean).join(' · ');
    return <li key={chat.id} className="studio-tree-chat" data-pinned={chat.pinned || undefined}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" className="studio-tree-chat-link" aria-current={chat.id === chatId ? 'page' : undefined}
            aria-label={working ? `${chat.title}，正在生成` : undefined}
            disabled={loading} onClick={() => onOpen(chat.projectId, chat.id)}><span>{chat.title}</span>
              {working && <i className="studio-chat-running-dot" aria-hidden="true" />}
            </Button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={8}>{title}</TooltipContent>
      </Tooltip>
      <div className="studio-tree-chat-actions">
        <Button variant="ghost" size="icon-xs" className="studio-tree-pin" aria-label={`${label}${chat.title}`} title={label}
          disabled={loading} onClick={() => onPin(chat)}><Icon size={13} /></Button>
        <Button variant="ghost" size="icon-xs" className="studio-tree-delete studio-danger-ghost" aria-label={`删除对话 ${chat.title}`} title="删除对话"
          disabled={loading || working} onClick={() => onDeleteChat(chat)}><Trash2 size={13} /></Button>
      </div>
    </li>;
  }

  return <TooltipProvider delayDuration={500}><nav className="studio-project-tree" aria-label="项目目录">
    {pinned.length > 0 && <section className="studio-tree-pinned" aria-labelledby="studio-pinned-heading">
      <h2 id="studio-pinned-heading">已置顶</h2>
      <ul>{pinned.map(chat => renderChat(chat, true))}</ul>
    </section>}
    <section aria-labelledby="studio-projects-heading">
      <h2 id="studio-projects-heading">项目</h2>
      <ul>{projects.map(project => {
        const children = sorted.filter(chat => chat.projectId === project.id);
        const current = project.id === projectId;
        const open = children.length > 0 && (expanded[project.id] ?? current);
        const Icon = open ? FolderOpen : Folder;
        const childId = `studio-tree-${project.id}`;
        return <li key={project.id}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" className="studio-tree-folder" data-current={current} disabled={loading}
                aria-expanded={open} aria-controls={childId} onClick={() => {
                  onExpand(project.id, !open);
                  if (!children.length) onOpen(project.id);
                }}>
                <Icon size={16} aria-hidden="true" /><span>{project.title.split('（')[0]}</span><ChevronRight className="studio-tree-chevron" size={13} aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8}>{project.title}</TooltipContent>
          </Tooltip>
          <ul id={childId} className="studio-tree-children" hidden={!open}>{children.map(chat => renderChat(chat))}</ul>
        </li>;
      })}</ul>
    </section>
  </nav></TooltipProvider>;
}
