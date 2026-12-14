import type { DragEventHandler, ReactNode, Ref } from 'react';

interface Props {
  className: string;
  title: string;
  label?: string;
  tools?: ReactNode;
  action?: ReactNode;
  diffuse?: boolean;
  overlay?: ReactNode;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDragLeave?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
  scrollRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

export default function StudioPageFrame({ className, title, label, tools, action, scrollRef, diffuse, overlay, children, ...events }: Props) {
  return <section className={`studio-index studio-page-frame ${className}`} aria-label={label ?? title} data-diffuse={diffuse || undefined} {...events}>
    <header className="studio-page-heading">
      <div className="studio-page-inner">
        <h1>{title}</h1>
        {tools}
        {action}
      </div>
    </header>
    <div className="studio-page-scroll" ref={scrollRef}>
      <div className="studio-page-inner studio-page-content">{children}</div>
    </div>
    {overlay}
  </section>;
}
