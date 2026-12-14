import { useRef, type ComponentProps, type RefObject } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogClose, DialogContent } from '@/components/ui/dialog';

type Props = Omit<ComponentProps<typeof DialogContent>, 'overlayClassName' | 'onOpenAutoFocus' | 'onCloseAutoFocus'> & {
  focusInput?: boolean;
  initialFocus?: RefObject<HTMLInputElement | null>;
  fallbackFocus?: RefObject<HTMLElement | null>;
};

// Short Studio dialogs share the frame. Editors and previews keep their own canvas.
export default function StudioModal({ className, children, showCloseButton = true, focusInput, initialFocus, fallbackFocus, ...props }: Props) {
  const opener = useRef<Element | null>(null);
  return <DialogContent className={`studio-dialog studio-modal ${className ?? ''}`}
    overlayClassName="studio-modal-overlay" showCloseButton={false}
    onOpenAutoFocus={event => {
      opener.current = document.activeElement;
      if (initialFocus?.current) {
        event.preventDefault();
        initialFocus.current.focus();
        initialFocus.current.select();
        return;
      }
      // Keep the keyboard closed on touch screens. Let Radix focus the first field on desktop.
      if (focusInput && !matchMedia('(pointer: coarse), (max-width: 600px)').matches) return;
      event.preventDefault();
      if (event.target instanceof HTMLElement) event.target.focus({ preventScroll: true });
    }}
    onCloseAutoFocus={event => {
      // A dialog can be opened from several places, including outside its DialogTrigger.
      const target = opener.current instanceof HTMLElement && opener.current.isConnected && opener.current !== document.body
        ? opener.current : fallbackFocus?.current;
      if (!target) return;
      event.preventDefault();
      if (!document.activeElement?.closest('[role="dialog"]')) target.focus({ preventScroll: true });
    }} {...props}>
    {children}
    {showCloseButton && <DialogClose asChild>
      <Button variant="ghost" size="icon" className="studio-modal-close" aria-label="关闭弹窗"><X /></Button>
    </DialogClose>}
  </DialogContent>;
}
