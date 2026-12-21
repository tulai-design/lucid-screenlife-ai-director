import { continuationInfo } from './manuscriptReview';
import type { ManuscriptResource, ProjectResource, StudioEpisode } from './projectStore';

export function ManuscriptSources({ draft, episodes, resources }: {
  draft: ManuscriptResource;
  episodes: StudioEpisode[];
  resources: ProjectResource[];
}) {
  const sources = continuationInfo(draft, episodes, resources);
  if (!sources.length) return null;
  return <div className="studio-manuscript-sources">
    续写时参考了{sources.map(({ label, change }, index) => <span key={label}>
      {index > 0 && '、'}{label}{change && <strong>（{change}）</strong>}
    </span>)}
    {sources.some(item => item.change) && '。本稿内容未变。'}
  </div>;
}
