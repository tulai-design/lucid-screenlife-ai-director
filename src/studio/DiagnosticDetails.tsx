import { useState, type ReactNode } from 'react';
import { Copy, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { DiagnosticSection } from './diagnosticPresentation';

export default function DiagnosticDetails({ title, summary, sections, children, label = '查看诊断' }: {
  title: string;
  summary: string;
  sections: DiagnosticSection[];
  children?: ReactNode;
  label?: string;
}) {
  const [feedback, setFeedback] = useState('');

  async function copy() {
    const text = sections.map(section => `${section.title}\n${section.text}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('已复制');
    } catch {
      setFeedback('复制失败，可选中文本手动复制');
    }
  }

  return <Dialog onOpenChange={open => { if (open) setFeedback(''); }}>
    <DialogTrigger asChild><Button variant="ghost" size="xs" className="studio-diagnostic-trigger" aria-label={`${label} · ${title}`}>{label}</Button></DialogTrigger>
    <DialogContent className="studio-dialog studio-error-dialog" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{summary}</DialogDescription>
      </DialogHeader>
      <DialogClose asChild><Button variant="ghost" size="icon-sm" className="studio-error-dialog-close" aria-label="关闭诊断"><X size={16} /></Button></DialogClose>
      <div className="studio-error-dialog-body" role="region" aria-label="诊断内容" tabIndex={0}>
        {children}
        {sections.map((section, index) => <section key={`${section.title}:${index}`}>
          <h3>{section.title}</h3>
          <pre>{section.text}</pre>
        </section>)}
      </div>
      {sections.length > 0 && <div className="studio-error-dialog-footer">
        <span role="status">{feedback}</span>
        <Button variant="outline" size="sm" onClick={() => void copy()}><Copy size={13} />复制完整诊断</Button>
      </div>}
    </DialogContent>
  </Dialog>;
}
