import { useRef } from 'react';
import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CatalogSearch({ label, query, onChange }: { label: string; query: string; onChange(value: string): void }) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="studio-page-search">
    <Search size={17} aria-hidden="true" />
    <Input ref={input} value={query} onChange={event => onChange(event.target.value)} placeholder={label} aria-label={label}
      onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) onChange(''); }} />
    {query && <Button variant="ghost" size="icon" aria-label="清空搜索" onClick={() => { onChange(''); input.current?.focus(); }}><X /></Button>}
  </div>;
}
