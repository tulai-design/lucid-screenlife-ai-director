import LucidLogo from '../components/LucidLogo';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  RiCloseLine, RiComputerLine, RiEditBoxLine, RiFolder3Line, RiFolderAddLine,
  RiImage2Line, RiMenuLine, RiSettings3Line, RiSpeakAiLine,
} from '@remixicon/react';
import { BookOpen, Globe, Heart, Layers, LogOut, Monitor, Moon, PlayCircle, Sun, Wrench } from 'lucide-react';
import { useStudioTheme } from './useStudioTheme';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { STUDIO_NAME, SUPPORT_PATH } from '../branding';
import { demoWorkspace, studioIdentity, tulaiWorkspace } from './demoConfig';
import { SIMULATOR_PATH, STUDIO_PATH, STUDIO_DEMO_PATH } from '../director/stageApi';
import type { ProjectSummary, StudioChatSummary, StudioEpisode } from './projectStore';
import StudioProjectTree from './StudioProjectTree';

const MOBILE_NAVIGATION = '(max-width: 810px)';

const NAVIGATION = [
  { section: 'create', label: '创作', Icon: RiSpeakAiLine },
  { section: 'projects', label: '项目', Icon: RiFolder3Line },
  { section: 'episodes', label: '剧集', Icon: Layers },
  { section: 'publications', label: '发布管理', Icon: Globe },
  { section: 'resources', label: '资源库', Icon: RiImage2Line },
  { section: 'skills', label: '技能', Icon: BookOpen },
  { section: 'tools', label: '工具', Icon: Wrench },
  { section: 'settings', label: '模型', Icon: RiSettings3Line },
] as const;

export type StudioSection = (typeof NAVIGATION)[number]['section'];

interface Props {
  section: StudioSection;
  pageTitle?: string;
  projectId: string;
  chatId?: string;
  projects: Pick<ProjectSummary, 'id' | 'title'>[];
  chats: StudioChatSummary[];
  activeChats: ReadonlySet<string>;
  episodes: StudioEpisode[];
  loading: boolean;
  canCreateChat: boolean;
  signingOut: boolean;
  activityAnchor(element: HTMLDivElement | null): void;
  href(section: StudioSection): string;
  onNavigate(section: StudioSection): void;
  onOpenProject(projectId: string, chatId?: string): void;
  onPin(chat: StudioChatSummary): void;
  onDeleteChat(chat: StudioChatSummary): void;
  onNewChat(): void;
  onNewProject(): void;
  onSignOut?: () => void;
}

export default function StudioNavigation({
  section, pageTitle, projectId, chatId, projects, chats, activeChats, episodes, loading, canCreateChat, signingOut, activityAnchor,
  href, onNavigate, onOpenProject, onPin, onDeleteChat, onNewChat, onNewProject, onSignOut,
}: Props) {
  const [mobile, setMobile] = useState(() => matchMedia(MOBILE_NAVIGATION).matches);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const openProjectAfterClose = useRef(false);
  const { mode: themeMode, cycle: cycleTheme } = useStudioTheme();
  const themeLabel = themeMode === 'dark' ? '深色模式' : themeMode === 'light' ? '浅色模式' : '跟随系统';
  const ThemeIcon = themeMode === 'dark' ? Moon : themeMode === 'light' ? Sun : Monitor;
  const title = pageTitle ?? (section === 'create' ? STUDIO_NAME : NAVIGATION.find(item => item.section === section)?.label);

  useEffect(() => {
    const media = matchMedia(MOBILE_NAVIGATION);
    function onResize() {
      setMobile(media.matches);
      if (!media.matches) setOpen(false);
    }
    function onBack() { setOpen(false); }
    media.addEventListener('change', onResize);
    window.addEventListener('popstate', onBack);
    onResize();
    return () => {
      media.removeEventListener('change', onResize);
      window.removeEventListener('popstate', onBack);
    };
  }, []);

  function choose(next: StudioSection, event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    setOpen(false);
    onNavigate(next);
  }

  function newProject() {
    if (!mobile) {
      onNewProject();
      return;
    }
    openProjectAfterClose.current = true;
    setOpen(false);
  }

  const brand = <LucidLogo className="studio-brand-link" />;
  const support = <Button asChild variant="ghost" size="sm" className="studio-support-link">
    <a href={SUPPORT_PATH} target="_blank" rel="noopener noreferrer" title="支持入戏与加入交流群（在新标签页打开）">
      <Heart size={15} aria-hidden="true" /> 支持入戏
    </a>
  </Button>;
  const content = <>
    <div className="studio-sidebar-body">
      {demoWorkspace && <aside className="studio-visitor">
      <strong>自由体验</strong><Button asChild size="sm" variant="ghost"><a href={STUDIO_PATH}>正式导演台 ↗</a></Button>
      <span>预设回复 · 刷新后重置</span>
    </aside>}
    <div className="studio-create-actions">
        <Button variant="ghost" className="studio-new-chat" disabled={!canCreateChat} onClick={() => { setOpen(false); onNewChat(); }}>
          <RiEditBoxLine size={17} aria-hidden="true" /> 新建对话
        </Button>
        <Button variant="ghost" size="icon-sm" className="studio-new-project" aria-label="新建项目" title="新建项目" disabled={loading}
          onClick={newProject}><RiFolderAddLine size={17} aria-hidden="true" /></Button>
      </div>
      <nav className="studio-main-nav" aria-label="导演台导航">
        {NAVIGATION.map(({ section: item, label, Icon }) => {
          if ((demoWorkspace || tulaiWorkspace) && item === 'publications') return null;
          const iconLabel = <><Icon size={17} aria-hidden="true" /><span>{label}</span></>;
          const current = section === item ? 'page' : undefined;
          return loading
            ? <Button key={item} disabled aria-current={current} size="sm" variant="ghost" className="studio-nav-link">{iconLabel}</Button>
            : <Button asChild key={item} size="sm" variant="ghost" className="studio-nav-link">
              <a href={href(item)} aria-current={current} onClick={event => choose(item, event)}>{iconLabel}</a>
            </Button>;
        })}
        {demoWorkspace && <Button asChild size="sm" variant="ghost" className="studio-nav-link">
          <a href={STUDIO_DEMO_PATH} target="_blank" rel="noopener noreferrer">
            <PlayCircle size={17} aria-hidden="true" /><span>15 秒引导</span>
          </a>
        </Button>}
      </nav>
      <StudioProjectTree projectId={projectId} chatId={chatId} projects={projects} chats={chats} episodes={episodes} loading={loading} expanded={expanded}
        activeChats={activeChats}
        onExpand={(id, next) => setExpanded(items => ({ ...items, [id]: next }))}
        onOpen={(id, threadId) => { setOpen(false); onOpenProject(id, threadId); }} onPin={onPin}
        onDeleteChat={chat => { setOpen(false); onDeleteChat(chat); }} />
    </div>
    <div className="studio-sidebar-footer">
      {tulaiWorkspace && <Button asChild variant="ghost" className="studio-desktop-link studio-linked-user">
        <a href={href('settings')} onClick={event => choose('settings', event)} title={'图来 UID ' + studioIdentity()!.uid}>
          <span>{studioIdentity()!.nickname}</span>
        </a>
      </Button>}
      {demoWorkspace && <Button asChild variant="ghost" className="studio-desktop-link"><a href={SIMULATOR_PATH} title="选择模拟器">
        <RiComputerLine size={17} aria-hidden="true" /> <span>体验模拟器</span>
      </a></Button>}
      <div className="studio-sidebar-footer-actions">
        <Button variant="ghost" size="icon-sm" className="studio-theme-toggle" title={`外观：${themeLabel}（点击切换）`} aria-label={`切换外观，当前${themeLabel}`}
          onClick={cycleTheme}><ThemeIcon size={16} aria-hidden="true" /></Button>
        {onSignOut && <Button variant="ghost" size="icon-sm" className="studio-sign-out" title="退出登录" aria-label="退出登录" disabled={signingOut}
          onClick={() => { setOpen(false); onSignOut(); }}><LogOut size={16} aria-hidden="true" /></Button>}
      </div>
    </div>
  </>;

  if (!mobile) return <aside className="studio-sidebar" aria-label="工作区">
    <div className="studio-brand">{brand}{support}</div>
    {content}
  </aside>;

  return <Dialog open={open} onOpenChange={setOpen}>
    <header className="studio-mobile-bar" aria-label={STUDIO_NAME}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="studio-mobile-menu" aria-label="打开工作区菜单"><RiMenuLine size={21} aria-hidden="true" /></Button>
      </DialogTrigger>
      <span className="studio-mobile-title">{title}</span>
      {demoWorkspace && <span className="studio-visitor-label">体验版 · 刷新重置</span>}
      <div ref={activityAnchor} className="studio-mobile-activity" />
    </header>
    <DialogContent className="studio-sidebar studio-navigation-drawer" overlayClassName="studio-navigation-overlay" showCloseButton={false} aria-describedby={undefined}
      onCloseAutoFocus={() => {
        if (!openProjectAfterClose.current) return;
        openProjectAfterClose.current = false;
        onNewProject();
      }}>
      <div className="studio-drawer-heading">
        <DialogTitle className="studio-brand">{brand}</DialogTitle>
        {support}
        <DialogClose asChild>
          <Button variant="ghost" size="icon-lg" className="studio-drawer-close" aria-label="关闭工作区菜单"><RiCloseLine size={20} aria-hidden="true" /></Button>
        </DialogClose>
      </div>
      {content}
    </DialogContent>
  </Dialog>;
}
