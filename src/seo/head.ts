import { PRODUCT_NAME } from '../branding.ts';
import type { PageInfo } from './pages.ts';

export function escapeMarkup(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// JSON-LD and the public hydration snapshot are raw-text script elements.
// JSON strings must never contain a literal HTML end tag.
export function scriptJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

interface HeadTag {
  tag: 'link' | 'meta' | 'script';
  attributes: Record<string, string>;
  text?: string;
}

function headTags(page: PageInfo): HeadTag[] {
  if (!page.url) return [{ tag: 'meta', attributes: { name: 'robots', content: 'noindex' } }];
  const tags: HeadTag[] = [{ tag: 'link', attributes: { rel: 'canonical', href: page.url } }];
  const fields = {
    description: page.description, robots: 'max-image-preview:large',
    'og:type': 'website', 'og:site_name': PRODUCT_NAME, 'og:locale': 'zh_CN', 'og:url': page.url,
    'og:title': page.title, 'og:description': page.description, 'og:image': page.image, 'og:image:alt': page.imageAlt,
    'twitter:card': 'summary_large_image', 'twitter:title': page.title, 'twitter:description': page.description,
    'twitter:image': page.image, 'twitter:image:alt': page.imageAlt,
  };
  for (const [key, content] of Object.entries(fields)) {
    if (content) tags.push({ tag: 'meta', attributes: { [key.startsWith('og:') ? 'property' : 'name']: key, content } });
  }
  if (page.schema) tags.push({ tag: 'script', attributes: { type: 'application/ld+json' }, text: scriptJson(page.schema) });
  return tags;
}

export function renderHead(page: PageInfo) {
  const elements = headTags(page).map(({ tag, attributes, text }) => {
    const attrs = Object.entries(attributes).map(([name, value]) => `${name}="${escapeMarkup(value)}"`).join(' ');
    return `<${tag} data-lucid-head ${attrs}>` + (tag === 'script' ? `${text}</script>` : '');
  });
  return [`<title>${escapeMarkup(page.title)}</title>`, ...elements].join('\n    ');
}

export function updateHead(page: PageInfo) {
  document.title = page.title;
  document.head.querySelectorAll('[data-lucid-head]').forEach(element => element.remove());
  for (const { tag, attributes, text } of headTags(page)) {
    const element = document.createElement(tag);
    element.setAttribute('data-lucid-head', '');
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (text) element.textContent = text;
    document.head.appendChild(element);
  }
}
