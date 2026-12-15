import { useEffect, useState } from 'react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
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
import './PublicationsPage.css';

type Catalog = { works: PublishedWork[]; revision: string; examples: boolean };
type Removal = { title: string; detail: string; body:
  | { scope: 'all'; revision: string }
  | { scope: 'work'; projectId: string; updatedAt: number }
  | { projectId: string; episodeId: string; updatedAt: number }
};

function Work({ work, pending, onRemove }: { work: PublishedWork; pending: boolean; onRemove(target: Removal): void }) {
  const { id: projectId, title, episodes, updatedAt } = work;
  const stage = PRODUCTION_MANIFESTS.find(item => item.id === episodes[0]?.stageBinding?.stageId);
  const series = episodes.length > 1;
  return <article className="pub-work">
    <Button asChild variant="ghost" className="studio-project-tile">
      <a href={workHref(projectId)} target="_blank" rel="noreferrer" aria-label={`在放映厅查看《${title}》`}>
        <span className="studio-project-poster">
          <GalleryImage picture={{ url: work.coverUrl }} fallback={stage?.defaultPublicationCover ?? work.coverUrl} />
          {stage && <span className="studio-project-stage">{stage.name}</span>}
          <span className="studio-project-enter"><ArrowUpRight /></span>
        </span>
      </a>
    </Button>
    <header>
      <h3>{title}</h3>
      <Button variant="ghost" className="studio-danger-ghost" disabled={pending} aria-label={`下架《${title}》`}
        onClick={() => onRemove({
          title: series ? '下架整部作品' : '下架作品', detail: `《${title}》${series ? `全部 ${episodes.length} 集` : ''}`,
          body: { scope: 'work', projectId, updatedAt },
        })}>{series ? '下架整部' : '下架'}</Button>
    </header>
    {episodes.map(ep => <div key={ep.id} className="pub-episode">
      <Button variant="link" asChild>
        <a href={workHref(projectId, ep.id)} target="_blank" rel="noreferrer">
          <span>第 {ep.number} 集</span><span>{ep.title}</span><ArrowUpRight />
        </a>
      </Button>
      {series && <Button variant="ghost" className="studio-danger-ghost" disabled={pending} aria-label={`下架《${title}》第 ${ep.number} 集`}
        onClick={() => onRemove({
          title: '下架本集', detail: `《${title}》第 ${ep.number} 集 · ${ep.title}`,
          body: { projectId, episodeId: ep.id, updatedAt },
        })}>下架本集</Button>}
    </div>)}
  </article>;
}

export default function PublicationsPage() {
  const [catalog, setCatalog] = useState<Catalog>();
  const [target, setTarget] = useState<Removal>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const works = catalog?.works ?? [];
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

  return <StudioPageFrame diffuse title="发布管理" className="studio-projects-page"
    tools={<label className="pub-setting">首页显示示例
      <Switch checked={catalog?.examples ?? false} disabled={pending || !catalog}
        onCheckedChange={showExamples => void change({ showExamples })} />
    </label>}
    action={<Button className="studio-page-action" asChild><a href="/" target="_blank" rel="noreferrer">查看放映厅<ArrowUpRight /></a></Button>}>
    <section className="studio-project-shelf">
      <header className="pub-summary">
        <h2 className="studio-page-subheading">已发布</h2>
        {catalog && <span>{works.length} 部 · {count} 集</span>}
        <Button variant="ghost" size="icon-lg" aria-label="刷新发布清单" title="刷新" disabled={pending} onClick={() => void load()}><RefreshCw /></Button>
        {catalog && works.length > 0 && <Button variant="ghost" className="studio-danger-ghost" disabled={pending} onClick={() => setTarget({
          title: '下架全部作品', detail: `${works.length} 部作品，共 ${count} 集${catalog.examples ? '。首页仍显示内置示例' : ''}。`,
          body: { scope: 'all', revision: catalog.revision },
        })}>全部下架</Button>}
      </header>
      {error && <p role="alert" className="studio-dialog-error">{error}</p>}
      {!catalog && pending && <p className="studio-index-empty" role="status">正在读取发布清单…</p>}
      {catalog && !works.length && <p className="studio-index-empty pub-empty">暂无已发布作品</p>}
      <div className="pub-gallery">
        {works.map(work => <Work key={work.id} work={work} pending={pending} onRemove={setTarget} />)}
      </div>
    </section>
    {target && <Dialog open onOpenChange={open => { if (!open && !pending) setTarget(undefined); }}>
      <StudioModal showCloseButton={!pending}>
        <DialogHeader><DialogTitle>{target.title}</DialogTitle><DialogDescription>{target.detail}</DialogDescription></DialogHeader>
        <p className="studio-modal-body">回放链接将失效，保留本地剧本和素材。</p>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setTarget(undefined)}>取消</Button>
          <Button variant="destructive" disabled={pending} onClick={() => void change(target.body)}>{pending ? '正在下架…' : '确认下架'}</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>}
  </StudioPageFrame>;
}
