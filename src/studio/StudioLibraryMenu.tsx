import { useRef } from 'react';
import { Menu } from '@base-ui/react/menu';
import { Ellipsis, Image, Pencil, Trash2 } from 'lucide-react';

export default function StudioLibraryMenu({ kind, title, onEdit, onCover, onDelete }: {
  kind: '项目' | '剧集';
  title: string;
  onEdit(): void;
  onCover?(): void;
  onDelete?(): void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  function choose(action: () => void) {
    // Let the menu release its focus trap before the dialog captures the return target.
    requestAnimationFrame(() => {
      if (!trigger.current) return;
      trigger.current.focus({ preventScroll: true });
      action();
    });
  }
  return <Menu.Root>
    <Menu.Trigger ref={trigger} className="studio-project-more" aria-label={`${kind}选项 ${title}`} title={`${kind}选项`}><Ellipsis size={19} /></Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner align="end" sideOffset={5} className="z-50">
        <Menu.Popup className="studio-project-menu">
          <Menu.Item onClick={() => choose(onEdit)}><Pencil />编辑{kind}信息</Menu.Item>
          {onCover && <Menu.Item onClick={() => choose(onCover)}><Image />更换封面</Menu.Item>}
          {onDelete && <Menu.Item className="studio-project-remove" onClick={() => choose(onDelete)}><Trash2 />删除{kind}</Menu.Item>}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>;
}
