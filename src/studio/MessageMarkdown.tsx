import { Children, createContext, isValidElement, useContext, useState } from 'react';
import { Streamdown, defaultRehypePlugins, type Components } from 'streamdown';
import { cjk } from '@streamdown/cjk';
import { Button } from '@/components/ui/button';

// The sanitizer drops unsafe protocols. Links and images below have stricter app-specific renderers.
const rehypePlugins = [defaultRehypePlugins.sanitize];
const plugins = { cjk };
const isWebUrl = (value: string) => /^https?:\/\//i.test(value);
const ImageLibraryLink = createContext<((url: string) => void) | undefined>(undefined);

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

const components: Components = {
  a: ({ href, children }) => {
    if (Children.toArray(children).some(child => isValidElement(child) && child.type === components.img)) return <span>{children}</span>;
    if (!href) return <span>{children}</span>;
    if (href.startsWith('#')) return <a href={href}>{children}</a>;
    if (!isWebUrl(href)) return <span>{children}</span>;
    return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
  },
  img: ({ src, alt }) => <MarkdownImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
};
const controls = { code: { copy: true, download: false }, table: false };

export default function MessageMarkdown({ text, streaming = false, onSaveImage }: { text: string; streaming?: boolean; onSaveImage?(url: string): void }) {
  return <ImageLibraryLink.Provider value={streaming ? undefined : onSaveImage}>
    <Streamdown className="studio-markdown" mode={streaming ? 'streaming' : 'static'} isAnimating={streaming}
      skipHtml rehypePlugins={rehypePlugins} plugins={plugins} components={components} controls={controls} lineNumbers={false}>{text}</Streamdown>
  </ImageLibraryLink.Provider>;
}
