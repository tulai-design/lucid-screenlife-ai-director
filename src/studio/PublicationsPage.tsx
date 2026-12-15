import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, EyeOff, Link2, RefreshCw } from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EXAMPLES_HEADER, PORTFOLIO_API, PUBLISH_API, REVISION_HEADER, workHref, type PublishedWork } from '../portfolio/publication';
import { STUDIO_SESSION_EXPIRED } from '../director/studioAuth';
import { PRODUCTION_MANIFESTS } from '../stages/registry';
import { directorFetch } from './demoConfig';
import { GalleryImage } from './ProjectArtwork';
import StudioPageFrame from './StudioPageFrame';
import StudioModal from './StudioModal';
import { StudioOptionsMenu } from './StudioLibraryMenu';
import { CatalogSearch } from './StudioCatalog';
import { defaultLandscape, formatUpdated } from './projectGallery';

type Catalog = { works: PublishedWork[]; revision: string; examples: boolean };
type Removal = { title: string; detail: string; body:
  | { scope: 'all'; revision: string }
  | { scope: 'work'; projectId: string; updatedAt: number }
  | { projectId: string; episodeId: string; updatedAt: number }
};

type Props = {
  onOpenEpisodes(): void;
  onNotice(message: string, status?: 'done' | 'error'): void;
};

function stageFor(work: PublishedWork) {
  return PRODUCTION_MANIFESTS.find(item => item.id === work.episodes[0]?.stageBinding?.stageId);
}

function Work({ work, pending, onRemove, onNotice }: Pick<Props, 'onNotice'> & {
  work: PublishedWork; pending: boolean; onRemove(target: Removal): void;
}) {
  const { id: projectId, title, episodes, updatedAt } = work;
  const stage = stageFor(work);
  const fallback = stage?.defaultPublicationCover ?? defaultLandscape(projectId).url;
  const series = episodes.length > 1;
  const href = workHref(projectId);

  async function copyLink(path: string) {
    try {
      await navigator.clipboard.writeText(new URL(path, location.origin).href);
      onNotice('已复制' + (path === href ? '作品' : '本集') + '链接');
    } catch { onNotice('复制失败，请打开作品后复制地址栏链接', 'error'); }
  }

  return <>
    <section className="studio-episode-hero pub-work" aria-label="已发布作品">
      <div className="studio-episode-still" key={work.coverUrl}>
        <GalleryImage picture={{ url: work.coverUrl }} fallback={fallback} />
      </div>
      <div className="studio-episode-heading" aria-live="polite" aria-atomic="true">
        <div className="studio-episode-facts">
          <span className="pub-live">已发布</span>
          {stage && <span>{stage.name}</span>}
          {work.genre && <span>{work.genre}</span>}
          <span title={new Date(updatedAt).toLocaleString('zh-CN')}>{formatUpdated(updatedAt)}</span>
        </div>
        <h2 title={title}>{title}</h2>
        {work.description && <p title={work.description}>{work.description}</p>}
      </div>
      <div className="studio-episode-actions">
        <Button asChild className="studio-episode-continue"><a href={href} target="_blank" rel="noreferrer" aria-label={`在放映厅查看《${title}》`}>查看作品<ArrowUpRight /></a></Button>
        <Button variant="ghost" onClick={() => void copyLink(href)}><Link2 />复制链接</Button>
      </div>
    </section>
    <section className="pub-episodes" aria-label="已发布剧集">
      <header className="studio-episode-nav-tools">
        <h2 className="studio-page-subheading">公开剧集<span>{episodes.length} 集</span></h2>
        <Button variant="ghost" className="studio-danger-ghost" disabled={pending} aria-label={`下架《${title}》`}
          onClick={() => onRemove({
            title: series ? '下架整部作品' : '下架作品', detail: `《${title}》${series ? `全部 ${episodes.length} 集` : ''}`,
            body: { scope: 'work', projectId, updatedAt },
          })}><EyeOff />{series ? '下架整部' : '下架作品'}</Button>
      </header>
      <ul>{episodes.map(ep => {
        const url = workHref(projectId, ep.id);
        const label = `第 ${ep.number} 集`;
        return <li key={ep.id} className="pub-episode">
          <Button asChild variant="ghost" className="pub-episode-link">
            <a href={url} target="_blank" rel="noreferrer" title={ep.title}>
              <span className="studio-episode-thumb">
                <GalleryImage picture={{ url: ep.coverUrl }} fallback={fallback} thumbnail />
                <span>{String(ep.number).padStart(2, '0')}</span>
              </span>
              <span className="studio-episode-caption">
                <strong>{ep.title || label}</strong>
                <span>{ep.title && ep.title !== label && `${label} · `}{ep.videoUrl ? 'MP4 视频' : '浏览器回放'}<time title={new Date(ep.updatedAt).toLocaleString('zh-CN')}>{formatUpdated(ep.updatedAt)}</time></span>
              </span>
              <ArrowUpRight />
            </a>
          </Button>
          <Button variant="ghost" size="icon" title="复制本集链接" aria-label={`复制${label}链接`} onClick={() => void copyLink(url)}><Link2 /></Button>
          {series && <Button variant="ghost" size="icon" className="studio-danger-ghost" title="下架本集" disabled={pending} aria-label={`下架《${title}》${label}`}
            onClick={() => onRemove({
              title: '下架本集', detail: `《${title}》${label} · ${ep.title}`,
              body: { projectId, episodeId: ep.id, updatedAt },
            })}><EyeOff /></Button>}
        </li>;
      })}</ul>
    </section>
  </>;
}

export default function PublicationsPage({ onOpenEpisodes, onNotice }: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const [catalog, setCatalog] = useState<Catalog>();
  const [target, setTarget] = useState<Removal>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const works = catalog?.works ?? [];
  const matches = works.length <= 1 ? works : works.filter(work => !term || work.title.toLowerCase().includes(term));
  const current = matches.find(work => work.id === selected) ?? matches[0];
  const count = works.reduce((sum, work) => sum + work.episodes.length, 0);

  async function load(signal?: AbortSignal) {
    setPending(true);
    setError('');
    try {
      const response = await directorFetch(PORTFOLIO_API, { signal, cache: 'no-store' });
      const revision = response.headers.get(REVISION_HEADER);
      if (!response.ok || !revision) throw new Error('无法读取发布清单');
      const works = await response.json();
      if (!signal?.aborted) setCatalog({ works, revision, examples: response.headers.get(EXAMPLES_HEADER) === 'visible' });
    } catch {
      if (!signal?.aborted) setError('无法读取发布清单，请刷新重试。');
    } finally {
      if (!signal?.aborted) setPending(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  async function change(body: Removal['body'] | { showExamples: boolean }) {
    setPending(true);
    setError('');
    try {
      const response = await directorFetch(PUBLISH_API, {
        method: 'showExamples' in body ? 'PATCH' : 'DELETE',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (response.status === 401) window.dispatchEvent(new Event(STUDIO_SESSION_EXPIRED));
      if (!response.ok) throw new Error((await response.json()).message);
      if ('showExamples' in body) setCatalog(current => current && { ...current, examples: body.showExamples });
      else await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '操作失败，请刷新重试。');
    } finally {
      setPending(false);
      setTarget(undefined);
    }
  }

  return <StudioPageFrame diffuse scrollRef={scroll} title="发布管理" className="studio-episode-page studio-publications-page"
    tools={<div className="pub-summary">
      <label className="pub-setting">首页显示示例
        <Switch checked={catalog?.examples ?? false} disabled={pending || !catalog}
          onCheckedChange={showExamples => void change({ showExamples })} />
      </label>
      <StudioOptionsMenu title="发布选项" label="发布选项" disabled={pending}>{choose => <>
        <Menu.Item onClick={() => void load()}><RefreshCw />刷新发布清单</Menu.Item>
        {catalog && works.length > 0 && <Menu.Item className="studio-project-remove" onClick={() => choose(() => setTarget({
          title: '下架全部作品', detail: `${works.length} 部作品，共 ${count} 集${catalog.examples ? '。首页仍显示内置示例' : ''}。`,
          body: { scope: 'all', revision: catalog.revision },
        }))}><EyeOff />下架全部作品</Menu.Item>}
      </>}</StudioOptionsMenu>
    </div>}
    action={<Button className="studio-page-action" asChild><a href="/" target="_blank" rel="noreferrer">查看放映厅<ArrowUpRight /></a></Button>}>
    {error && <div className="pub-error" role="alert">{error}<Button variant="ghost" disabled={pending} onClick={() => void load()}><RefreshCw />重试</Button></div>}
    {!catalog && pending && <p className="studio-index-empty" role="status">正在读取发布清单…</p>}
    {catalog && !works.length && <section className="studio-project-hero pub-empty">
      <span className="studio-project-art"><GalleryImage picture={{ url: '/brand/studio-dv.webp' }} fallback={defaultLandscape('publications').url} /></span>
      <div className="studio-project-intro">
        <div className="studio-project-kicker"><span>放映厅</span></div>
        <h2>发布第一部作品</h2>
        <p>在「剧集」中选择要公开的一集，设置封面和简介。发布后，就可以在这里管理作品、分享链接。</p>
        <div className="studio-project-actions"><Button className="studio-project-continue" onClick={onOpenEpisodes}>选择剧集<ArrowRight /></Button></div>
      </div>
    </section>}
    {works.length > 0 && <div className="studio-episode-layout" data-single={works.length === 1 || undefined}>
      {current ? <Work work={current} pending={pending} onRemove={setTarget} onNotice={onNotice} /> :
        <p className="studio-episode-nav-empty" role="status">没有匹配的作品</p>}
      {works.length > 1 && <nav className="studio-episode-navigator" aria-label="切换作品">
        <div className="studio-episode-nav-tools">
          <h2 className="studio-page-subheading">已发布<span>{works.length} 部</span></h2>
          <CatalogSearch label="搜索作品" query={query} onChange={setQuery} />
        </div>
        <ul className="studio-episode-nav-list">{matches.map(work => <li key={work.id}>
          <Button variant="ghost" className="studio-episode-nav-item" aria-current={current?.id === work.id || undefined}
            title={work.title} onClick={() => {
              setSelected(work.id);
              scroll.current?.scrollTo({ top: 0 });
            }}>
            <span className="studio-episode-thumb">
              <GalleryImage picture={{ url: work.coverUrl }} fallback={defaultLandscape(work.id).url} thumbnail />
              <span>{work.episodes.length} 集</span>
            </span>
            <span className="studio-episode-caption"><strong>{work.title}</strong>
              <span>{work.genre || stageFor(work)?.name || '已发布'}<time title={new Date(work.updatedAt).toLocaleString('zh-CN')}>{formatUpdated(work.updatedAt)}</time></span>
            </span>
          </Button>
        </li>)}</ul>
      </nav>}
    </div>}
    {target && <Dialog open onOpenChange={open => { if (!open && !pending) setTarget(undefined); }}>
      <StudioModal className="studio-delete-dialog" showCloseButton={!pending}>
        <DialogHeader><DialogTitle>{target.title}</DialogTitle><DialogDescription>{target.detail}</DialogDescription></DialogHeader>
        <p className="studio-modal-body">{'episodeId' in target.body ? '本集链接将失效，其他已发布剧集仍可观看。' : '下架后，相关的公开回放链接将失效。'}导演台中的剧本和素材会保留。</p>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setTarget(undefined)}>取消</Button>
          <Button variant="destructive" disabled={pending} onClick={() => void change(target.body)}>{pending ? '正在下架…' : '确认下架'}</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>}
  </StudioPageFrame>;
}
