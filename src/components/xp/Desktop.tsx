import React, { useEffect, useState, useRef } from 'react';
import { AppId, DesktopIconItem } from '../../types/os';
import { renderAppIcon } from './XpWindow';

export type IconHydrateState = 'hidden' | 'placeholder' | 'ready';

interface DesktopProps {
  icons: DesktopIconItem[];
  recycleFull: boolean;
  iconHydration?: Record<string, IconHydrateState> | null;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onMoveIcon: (id: string, col: number, row: number) => void;
  onDeleteIcon: (id: string) => void;
  onRenameIcon: (id: string, nextLabel: string) => void;
  onCreateTextFile: () => void;
  onArrangeIcons: () => void;
  onCloseStartMenu: () => void;
}

const PROTECTED_IDS = new Set(['ic-computer', 'ic-recycle']);

export const Desktop: React.FC<DesktopProps> = ({
  icons,
  recycleFull,
  iconHydration = null,
  onOpenApp,
  onMoveIcon,
  onDeleteIcon,
  onRenameIcon,
  onCreateTextFile,
  onArrangeIcons,
  onCloseStartMenu,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; iconItem?: DesktopIconItem } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || renamingId) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        const deletable = selectedIds.filter((id) => !PROTECTED_IDS.has(id));
        if (deletable.length > 0) {
          e.preventDefault();
          deletable.forEach((id) => onDeleteIcon(id));
          setSelectedIds([]);
        }
      } else if (e.key === 'F2' && selectedIds.length === 1) {
        const target = icons.find((ic) => ic.id === selectedIds[0]);
        if (target && !PROTECTED_IDS.has(target.id)) {
          setRenamingId(target.id);
          setRenameDraft(target.label);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedIds, renamingId, icons, onDeleteIcon]);

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      onRenameIcon(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
  };

  const handleDesktopMouseDown = (e: React.MouseEvent) => {
    onCloseStartMenu();
    setCtxMenu(null);
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.w7-desktop-icon')) return;

    setSelectedIds([]);
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;
    setMarquee({ x1: startX, y1: startY, x2: startX, y2: startY });

    const onMove = (ev: MouseEvent) => {
      const curX = ev.clientX - rect.left;
      const curY = ev.clientY - rect.top;
      setMarquee({ x1: startX, y1: startY, x2: curX, y2: curY });

      const left = Math.min(startX, curX);
      const right = Math.max(startX, curX);
      const top = Math.min(startY, curY);
      const bottom = Math.max(startY, curY);

      const hit: string[] = [];
      icons.forEach((ic) => {
        const ix = 12 + ic.col * 86;
        const iy = 12 + ic.row * 88;
        if (ix + 74 >= left && ix <= right && iy + 74 >= top && iy <= bottom) {
          hit.push(ic.id);
        }
      });
      setSelectedIds(hit);
    };

    const onUp = () => {
      setMarquee(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleContextMenu = (e: React.MouseEvent, iconItem?: DesktopIconItem) => {
    e.preventDefault();
    e.stopPropagation();
    onCloseStartMenu();
    if (iconItem) {
      setSelectedIds([iconItem.id]);
    }
    const rect = areaRef.current?.getBoundingClientRect();
    const scaleX = rect && areaRef.current?.offsetWidth ? rect.width / areaRef.current.offsetWidth : 1;
    const scaleY = rect && areaRef.current?.offsetHeight ? rect.height / areaRef.current.offsetHeight : 1;
    const localX = rect ? (e.clientX - rect.left) / scaleX : e.clientX;
    const localY = rect ? (e.clientY - rect.top) / scaleY : e.clientY;
    const maxW = areaRef.current?.offsetWidth || window.innerWidth;
    const maxH = areaRef.current?.offsetHeight || window.innerHeight;
    const x = Math.max(4, Math.min(localX, maxW - 185));
    const y = Math.max(4, Math.min(localY, maxH - 220));
    setCtxMenu({ x, y, iconItem });
  };

  const triggerRefresh = () => {
    setCtxMenu(null);
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 110);
  };

  return (
    <div
      ref={areaRef}
      data-director-id="desktop.surface"
      className="w7-desktop-area"
      onMouseDown={handleDesktopMouseDown}
      onContextMenu={(e) => handleContextMenu(e)}
    >
      {icons.map((ic) => {
        const selected = selectedIds.includes(ic.id);
        const hState = iconHydration ? (iconHydration[ic.id] || 'hidden') : 'ready';
        return (
          <div
            key={ic.id}
            data-director-id={`desktop.icon:${ic.icon}`}
            data-director-subid={`desktop.file:${ic.id}`}
            className={`w7-desktop-icon ${selected ? 'selected' : ''} ${refreshing ? 'refreshing' : ''} ${
              hState === 'hidden' ? 'icon-hidden' : iconHydration ? 'icon-appearing' : ''
            }`}
            style={{
              left: 12 + ic.col * 86,
              top: 12 + ic.row * 88,
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
              onCloseStartMenu();
              setCtxMenu(null);
              if (e.button !== 0) return;
              if (e.ctrlKey || e.metaKey) {
                setSelectedIds((prev) =>
                  prev.includes(ic.id) ? prev.filter((id) => id !== ic.id) : [...prev, ic.id]
                );
              } else {
                setSelectedIds([ic.id]);
              }

              const startX = e.clientX;
              const startY = e.clientY;
              const origCol = ic.col;
              const origRow = ic.row;
              let moved = false;

              const onMove = (ev: MouseEvent) => {
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                if (!moved && Math.hypot(dx, dy) < 8) return;
                moved = true;
                const maxCol = Math.max(0, Math.floor((window.innerWidth - 94) / 86));
                const maxRow = Math.max(0, Math.floor((window.innerHeight - 120) / 88));
                const nextCol = Math.max(0, Math.min(maxCol, origCol + Math.round(dx / 86)));
                const nextRow = Math.max(0, Math.min(maxRow, origRow + Math.round(dy / 88)));
                onMoveIcon(ic.id, nextCol, nextRow);
              };

              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
              };

              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (ic.placeholder || !ic.appId) return;
              onOpenApp(ic.appId, ic.payload);
            }}
            onContextMenu={(e) => handleContextMenu(e, ic)}
          >
            <div className="w7-desktop-icon-img">
              {hState === 'placeholder' ? (
                <img
                  src="/win7/icons/file.ico"
                  alt=""
                  width={36}
                  height={36}
                  draggable={false}
                  style={{ width: 36, height: 36, objectFit: 'contain', display: 'block', opacity: 0.9 }}
                />
              ) : (
                renderAppIcon(ic.icon, 38, recycleFull)
              )}
            </div>
            {renamingId === ic.id ? (
              <input
                value={renameDraft}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                style={{
                  width: 74,
                  fontSize: 11,
                  textAlign: 'center',
                  border: '1px solid #3C7FB1',
                  background: '#FFFFFF',
                  color: '#000',
                  outline: 'none',
                  padding: '0 2px',
                }}
              />
            ) : (
              <div className="w7-desktop-icon-label">{ic.label}</div>
            )}
          </div>
        );
      })}

      {/* Marquee selection box */}
      {marquee && (
        <div
          className="w7-selection-marquee"
          style={{
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
          }}
        />
      )}

      {/* Windows 7 Context Menu */}
      {ctxMenu && (
        <div className="xp-context-menu" style={{ left: ctxMenu.x, top: ctxMenu.y }} onMouseDown={(e) => e.stopPropagation()}>
          {ctxMenu.iconItem ? (
            <>
              <div
                className={`xp-context-item bold ${ctxMenu.iconItem.placeholder || !ctxMenu.iconItem.appId ? 'disabled' : ''}`}
                onClick={() => {
                  if (ctxMenu.iconItem!.placeholder || !ctxMenu.iconItem!.appId) return;
                  onOpenApp(ctxMenu.iconItem!.appId, ctxMenu.iconItem!.payload);
                  setCtxMenu(null);
                }}
              >
                <span>打开(O)</span>
              </div>
              <div className="xp-context-sep" />
              <div
                className={`xp-context-item ${PROTECTED_IDS.has(ctxMenu.iconItem.id) ? 'disabled' : ''}`}
                onClick={() => {
                  if (PROTECTED_IDS.has(ctxMenu.iconItem!.id)) return;
                  onDeleteIcon(ctxMenu.iconItem!.id);
                  setSelectedIds([]);
                  setCtxMenu(null);
                }}
              >
                <span>删除(D)</span>
              </div>
              <div
                className={`xp-context-item ${PROTECTED_IDS.has(ctxMenu.iconItem.id) ? 'disabled' : ''}`}
                onClick={() => {
                  if (PROTECTED_IDS.has(ctxMenu.iconItem!.id)) return;
                  setRenamingId(ctxMenu.iconItem!.id);
                  setRenameDraft(ctxMenu.iconItem!.label);
                  setCtxMenu(null);
                }}
              >
                <span>重命名(M)</span>
              </div>
              <div className="xp-context-sep" />
              <div
                className="xp-context-item"
                onClick={() => {
                  onOpenApp('display-props');
                  setCtxMenu(null);
                }}
              >
                <span>属性(R)</span>
              </div>
            </>
          ) : (
            <>
              <div data-director-id="desktop.ctx.arrange" className="xp-context-item" onClick={() => { onArrangeIcons(); setCtxMenu(null); }}>
                <span>排序方式(O)</span>
                <span>▸</span>
              </div>
              <div data-director-id="desktop.ctx.refresh" className="xp-context-item" onClick={triggerRefresh}>
                <span>刷新(E)</span>
              </div>
              <div className="xp-context-sep" />
              <div className="xp-context-item disabled"><span>粘贴(P)</span></div>
              <div className="xp-context-sep" />
              <div data-director-id="desktop.ctx.new-txt" className="xp-context-item" onClick={() => { onCreateTextFile(); setCtxMenu(null); }}>
                <span>新建 文本文档(W)</span>
              </div>
              <div className="xp-context-sep" />
              <div data-director-id="desktop.ctx.personalize" className="xp-context-item" onClick={() => { onOpenApp('display-props'); setCtxMenu(null); }}>
                <span>个性化(R)</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
