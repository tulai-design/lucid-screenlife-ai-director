import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ScriptEditor, { focusScriptLine } from './ScriptEditor';

export interface StageCheckLineTarget {
  script: string;
  line: number;
  scene?: string;
}

export default function StageCheckScriptDialog({ target, onClose }: { target: StageCheckLineTarget; onClose(): void }) {
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const opener = useRef(document.activeElement);
  const [selectedLine, setSelectedLine] = useState(target.line);

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-check-dialog" showCloseButton={false} onOpenAutoFocus={event => {
      if (!editorRef.current) return;
      event.preventDefault();
      focusScriptLine(editorRef.current, target.line);
    }} onCloseAutoFocus={event => {
      if (!(opener.current instanceof HTMLElement) || !opener.current.isConnected) return;
      event.preventDefault();
      opener.current.focus({ preventScroll: true });
    }}>
      <DialogHeader>
        <DialogTitle>试跑剧本 · 第 {target.line} 行</DialogTitle>
        <DialogDescription>{target.scene ? `${target.scene} · ` : ''}试跑时使用的只读版本</DialogDescription>
      </DialogHeader>
      <DialogClose asChild><Button variant="ghost" size="icon-sm" className="studio-check-dialog-close" aria-label="关闭试跑剧本"><X size={16} /></Button></DialogClose>
      <ScriptEditor script={target.script} editorRef={editorRef} selectedLine={selectedLine} activeLine={0}
        errors={new Set()} disabled={false} readOnly onSelectLine={setSelectedLine} />
    </DialogContent>
  </Dialog>;
}
