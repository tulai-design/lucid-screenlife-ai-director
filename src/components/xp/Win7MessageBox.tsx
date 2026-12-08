import React, { useEffect, useState } from 'react';
import { SystemDialogRequest } from '../../types/os';
import { soundEngine } from '../../utils/sound';

interface Win7MessageBoxProps {
  dialog: SystemDialogRequest;
  onDismiss: () => void;
}

const ICON_MAP: Record<Exclude<SystemDialogRequest['icon'], 'none'>, string> = {
  info: '/win7/icons/msgbox/info.png',
  warning: '/win7/icons/msgbox/warning.png',
  error: '/win7/icons/msgbox/error.png',
  question: '/win7/icons/msgbox/question.png',
};

export const Win7MessageBox: React.FC<Win7MessageBoxProps> = ({ dialog, onDismiss }) => {
  const [pos, setPos] = useState(() => ({
    x: Math.max(24, Math.round((window.innerWidth - 392) / 2)),
    y: Math.max(40, Math.round((window.innerHeight - 180) / 2) - 24),
  }));
  const [flashing, setFlashing] = useState(false);

  // Play authentic Windows 7 system sound matching the dialog icon type
  useEffect(() => {
    if (dialog.icon === 'error') soundEngine.playWin7CriticalStop();
    else if (dialog.icon === 'warning') soundEngine.playWin7Exclamation();
    else soundEngine.playXpDing();
  }, [dialog.id, dialog.icon]);

  const buttons =
    dialog.buttons && dialog.buttons.length > 0
      ? dialog.buttons
      : [{ label: '确定', primary: true }];

  // Support Enter / Escape keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const defBtn = buttons.find((b) => b.primary) || buttons[0];
        defBtn?.onClick?.();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [buttons, onDismiss]);

  const handleBackdropClick = () => {
    soundEngine.playXpDing();
    setFlashing(true);
    window.setTimeout(() => setFlashing(false), 320);
  };

  const startDrag = (e: React.MouseEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = pos.x;
    const origY = pos.y;

    const onMove = (ev: MouseEvent) => {
      setPos({
        x: Math.max(0, Math.min(window.innerWidth - 220, origX + (ev.clientX - startX))),
        y: Math.max(0, Math.min(window.innerHeight - 100, origY + (ev.clientY - startY))),
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 88000,
        background: 'transparent',
      }}
      onMouseDown={handleBackdropClick}
    >
      <div
        data-director-id="dialog.box"
        className={`w7-window dwm-opening ${flashing ? 'inactive' : ''}`}
        style={{
          left: pos.x,
          top: pos.y,
          minWidth: 336,
          maxWidth: 460,
          zIndex: 88001,
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Classic Win7 MessageBox Titlebar (no icon on left, matching screenshot) */}
        <div className="w7-titlebar" onMouseDown={startDrag}>
          <div className="w7-titlebar-left" style={{ paddingLeft: 2 }}>
            <span className="w7-titlebar-text">{dialog.title}</span>
          </div>
          {dialog.showClose !== false && (
            <div className="w7-caption-group">
              <button
                data-director-id="dialog.close"
                type="button"
                className="w7-cap-btn close"
                title="关闭"
                onClick={onDismiss}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" style={{ display: 'block' }}>
                  <path
                    d="M2.2 2.2 L4.4 2.2 L6 4.3 L7.6 2.2 L9.8 2.2 L7.2 5.9 L9.9 9.8 L7.7 9.8 L6 7.5 L4.3 9.8 L2.1 9.8 L4.8 5.9 Z"
                    fill="#FFFFFF"
                    stroke="#4E1610"
                    strokeWidth="0.85"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          )}
        </div>

        {/* Client Body: White upper content pane + Gray #F0F0F0 lower button strip */}
        <div className="w7-window-body" style={{ background: '#FFFFFF' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
              padding: '20px 24px 22px 18px',
              background: '#FFFFFF',
              minHeight: 74,
            }}
          >
            {dialog.icon !== 'none' && (
              <img
                src={ICON_MAP[dialog.icon]}
                alt={dialog.icon}
                width={32}
                height={32}
                draggable={false}
                style={{ width: 32, height: 32, flexShrink: 0, display: 'block', marginTop: 1 }}
              />
            )}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {dialog.heading && (
                <div style={{ fontSize: 14, color: '#003399', lineHeight: 1.35 }}>
                  {dialog.heading}
                </div>
              )}
              <div
                style={{
                  fontSize: 12,
                  color: '#000000',
                  lineHeight: 1.55,
                  whiteSpace: 'pre-line',
                }}
              >
                {dialog.message}
              </div>
            </div>
          </div>

          {/* Classic Win7 MessageBox Gray Footer Button Strip */}
          <div
            style={{
              background: '#F0F0F0',
              borderTop: '1px solid #DFDFDF',
              padding: '9px 12px',
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {buttons.map((btn, idx) => (
              <button
                key={`${btn.label}-${idx}`}
                data-director-id={`dialog.btn:${idx}`}
                type="button"
                className={`xp-btn ${btn.primary || (idx === 0 && !buttons.some((b) => b.primary)) ? 'primary' : ''}`}
                style={{ minWidth: 74, height: 24 }}
                onClick={() => {
                  btn.onClick?.();
                  onDismiss();
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
