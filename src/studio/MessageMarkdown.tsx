import { Children, createContext, isValidElement, useContext, useId, useMemo, useState } from 'react';
import { Streamdown, defaultRehypePlugins, type Components } from 'streamdown';
import { cjk } from '@streamdown/cjk';
import { Button } from '@/components/ui/button';
import AICitation, { type CitationSource } from '@/components/kokonutui/ai-citations';
import { citationId, normalizeSourceUrl } from '../director/citations';
import type { SearchSource } from '../director/agentProtocol';

// The sanitizer drops unsafe protocols. Links and images below have stricter app-specific renderers.
const rehypePlugins = [defaultRehypePlugins.sanitize, defaultRehypePlugins.undoubleClobberPrefix];
const plugins = { cjk };
const isWebUrl = (value: string) => /^https?:\/\//i.test(value);
const ImageLibraryLink = createContext<((url: string) => void) | undefined>(undefined);

interface CitationLinks { byId: Map<string, CitationSource>; byUrl: Map<string, CitationSource> }
const CitationContext = createContext<CitationLinks | undefined>(undefined);

function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const [opened, setOpened] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const onSave = useContext(ImageLibraryLink);
  if (!src || !isWebUrl(src)) return <span className="studio-markdown-image">{alt || '图片'}</span>;
  if (failed === src) return <span className="studio-markdown-image">{alt || '图片'} · 加载失败</span>;
  return <span className="studio-markdown-image-actions">
    {opened === src ? <img className="studio-markdown-photo" src={src} alt={alt ?? ''} referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      : <a href={src} target="_blank" rel="noopener noreferrer" className="studio-markdown-image" onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setOpened(src);
      }}>显示外部图片{alt ? ` · ${alt}` : ''}</a>}
    {onSave && /^https:\/\//i.test(src) && <Button type="button" variant="ghost" size="xs" onClick={() => onSave(src)}>存入项目</Button>}
  </span>;
}

const MarkdownLink: NonNullable<Components['a']> = ({ href, children, id: anchor, 'aria-label': label }) => {
  const citations = useContext(CitationContext);
  if (Children.toArray(children).some(child => isValidElement(child) && child.type === components.img)) return <span>{children}</span>;
  if (!href) return <span>{children}</span>;
  const id = citationId(href);
  if (id && citations) {
    const source = citations.byId.get(id);
    return source ? <AICitation sources={[source]} /> : <sup title="这条引用没有对应来源">{children}</sup>;
  }
  if (href.startsWith('#')) return <a href={href} id={anchor} aria-label={label}>{children}</a>;
  if (!isWebUrl(href)) return <span>{children}</span>;
  const source = citations?.byUrl.get(normalizeSourceUrl(href) ?? '');
  if (source && (typeof children === 'number' || typeof children === 'string' && /^\[?\d{1,3}\]?$/.test(children.trim()))) return <AICitation sources={[source]} />;
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
};

const components: Components = {
  a: MarkdownLink,
  p: ({ children, node }) => {
    const only = node?.children.length === 1 ? node.children[0] : undefined;
    const lead = only?.type === 'element' && only.tagName === 'strong';
    return <p data-leadin={lead || undefined}>{children}</p>;
  },
  img: ({ src, alt }) => <MarkdownImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
};
const controls = { code: { copy: true, download: false }, table: false };

export default function MessageMarkdown({ text, streaming = false, manuscript = false, onSaveImage, sources }: {
  text: string; streaming?: boolean; manuscript?: boolean; onSaveImage?(url: string): void; sources?: SearchSource[];
}) {
  // Several messages can use the same footnote number in one transcript.
  const scope = useId();
  const footnotes = useMemo(() => ({ clobberPrefix: `user-content-${scope}-`, footnoteLabel: '脚注', footnoteBackLabel: '返回正文' }), [scope]);
  const links = useMemo(() => {
    if (!sources) return undefined;
    const byId = new Map<string, CitationSource>();
    const byUrl = new Map<string, CitationSource>();
    for (const source of sources) {
      const url = normalizeSourceUrl(source.url);
      if (!url) continue;
      const item = { id: source.citationId ?? url, url, title: source.title, snippet: source.snippet };
      byUrl.set(url, item);
      if (source.citationId) byId.set(source.citationId, item);
    }
    return { byId, byUrl };
  }, [sources]);
  return <ImageLibraryLink.Provider value={streaming ? undefined : onSaveImage}>
    <CitationContext.Provider value={links}>
      <Streamdown className={manuscript ? 'studio-markdown studio-manuscript' : 'studio-markdown'} mode={streaming ? 'streaming' : 'static'} isAnimating={streaming}
        remarkRehypeOptions={text.includes('[^') ? footnotes : undefined}
        skipHtml rehypePlugins={rehypePlugins} plugins={plugins} components={components} controls={controls} lineNumbers={false}>{text}</Streamdown>
    </CitationContext.Provider>
  </ImageLibraryLink.Provider>;
}
