import React, { useState } from 'react';
import { ScreensaverId, WallpaperId } from '../../types/os';
import { SCREENSAVER_OPTIONS, WALLPAPER_STYLES } from './DisplayProps';

interface ScreenSaverDialogProps {
  currentWallpaper: WallpaperId;
  screensaver: ScreensaverId;
  screensaverWaitMin: number;
  screensaverText: string;
  onChangeScreensaver: (ss: ScreensaverId) => void;
  onChangeScreensaverWait: (min: number) => void;
  onChangeScreensaverText: (txt: string) => void;
  onPreviewScreensaver: (ss: Exclude<ScreensaverId, 'none'>) => void;
  onClose: () => void;
}

export const ScreenSaverDialog: React.FC<ScreenSaverDialogProps> = ({
  currentWallpaper,
  screensaver,
  screensaverWaitMin,
  screensaverText,
  onChangeScreensaver,
  onChangeScreensaverWait,
  onChangeScreensaverText,
  onPreviewScreensaver,
  onClose,
}) => {
  const [draftSs, setDraftSs] = useState<ScreensaverId>(screensaver);
  const [draftWait, setDraftWait] = useState<number>(screensaverWaitMin);
  const [draftText, setDraftText] = useState<string>(screensaverText);
  const [requireLogon, setRequireLogon] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [dirty, setDirty] = useState(false);

  const applyChanges = () => {
    onChangeScreensaver(draftSs);
    onChangeScreensaverWait(Math.max(1, Math.min(60, draftWait || 1)));
    onChangeScreensaverText(draftText || 'Windows 7');
    setDirty(false);
  };

  const handleOk = () => {
    applyChanges();
    onClose();
  };

  return (
    <div className="w7-prop-dialog">
      {/* Single Tab: 屏幕保护程序 (matching Screenshot 3) */}
      <div className="w7-prop-tabs">
        <button type="button" className="w7-prop-tab active">
          屏幕保护程序
        </button>
      </div>

      <div className="w7-prop-panel">
        {/* Authentic Windows 7 Silver LCD Monitor Frame with Live Preview */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0 8px 0' }}>
          <div
            style={{
              width: 176,
              padding: '8px 8px 14px 8px',
              background: 'linear-gradient(180deg, #F5F7FA 0%, #E4E8EE 55%, #CFD5DE 100%)',
              border: '1px solid #A8B0BA',
              borderRadius: '6px 6px 5px 5px',
              boxShadow: 'inset 0 1px 0 #FFFFFF, 0 3px 8px rgba(0,0,0,0.18)',
              position: 'relative',
            }}
          >
            {/* Monitor Inner Screen */}
            <div
              style={{
                width: 158,
                height: 112,
                border: '1px solid #5B6674',
                background: draftSs === 'bubbles' || draftSs === 'none' ? '#124685' : '#000000',
                position: 'relative',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                ...(draftSs === 'bubbles' || draftSs === 'none' ? WALLPAPER_STYLES[currentWallpaper].css : {}),
              }}
            >
              {/* Miniature desktop + Personalization window when Bubbles or None */}
              {(draftSs === 'bubbles' || draftSs === 'none') && (
                <>
                  <div
                    style={{
                      position: 'absolute',
                      top: 12,
                      left: 16,
                      width: 112,
                      height: 76,
                      background: '#FFFFFF',
                      border: '2px solid rgba(116,178,238,0.85)',
                      borderRadius: 2,
                      boxShadow: '0 2px 5px rgba(0,0,0,0.35)',
                    }}
                  >
                    <div style={{ height: 7, background: 'linear-gradient(180deg, #B5D9F8, #75B3EA)' }} />
                    <div style={{ display: 'flex', height: 65 }}>
                      <div style={{ width: 22, background: '#E9F0FA', borderRight: '1px solid #D0DCEB' }} />
                      <div style={{ flex: 1, padding: 5, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ height: 4, width: '65%', background: '#B9CCE4' }} />
                        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                          <div style={{ width: 20, height: 14, background: '#3A8CE0', borderRadius: 1 }} />
                          <div style={{ width: 20, height: 14, background: '#C57B44', borderRadius: 1 }} />
                          <div style={{ width: 20, height: 14, background: '#7898B5', borderRadius: 1 }} />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: 'rgba(18,52,88,0.8)' }} />
                </>
              )}

              {draftSs === 'bubbles' && (
                <svg width="158" height="112" viewBox="0 0 158 112" style={{ position: 'relative', zIndex: 2 }}>
                  <defs>
                    <radialGradient id="ss-b1" cx="35%" cy="30%" r="65%">
                      <stop offset="0%" stopColor="rgba(255,255,255,0.65)" />
                      <stop offset="60%" stopColor="rgba(160,220,255,0.18)" />
                      <stop offset="100%" stopColor="rgba(220,160,255,0.52)" />
                    </radialGradient>
                  </defs>
                  <circle cx="58" cy="64" r="22" fill="url(#ss-b1)" stroke="rgba(255,255,255,0.85)" strokeWidth="1" />
                  <circle cx="116" cy="40" r="16" fill="url(#ss-b1)" stroke="rgba(215,245,255,0.85)" strokeWidth="1" />
                  <circle cx="32" cy="30" r="11" fill="url(#ss-b1)" stroke="rgba(255,230,255,0.8)" strokeWidth="0.9" />
                </svg>
              )}

              {draftSs === 'mystify' && (
                <svg width="158" height="112" viewBox="0 0 158 112">
                  <polygon points="18,22 138,14 122,94 26,80" fill="none" stroke="#36D1FF" strokeWidth="1.5" />
                  <polygon points="24,28 130,20 115,86 33,73" fill="none" stroke="#FF58D8" strokeWidth="1.2" opacity="0.78" />
                  <polygon points="32,35 122,27 108,78 40,66" fill="none" stroke="#85FF7A" strokeWidth="1" opacity="0.58" />
                </svg>
              )}

              {draftSs === 'ribbons' && (
                <svg width="158" height="112" viewBox="0 0 158 112">
                  <path d="M8 88 Q62 12 150 68" fill="none" stroke="#FF5484" strokeWidth="4" strokeLinecap="round" />
                  <path d="M12 24 Q82 102 150 22" fill="none" stroke="#35D6FF" strokeWidth="4" strokeLinecap="round" opacity="0.88" />
                  <path d="M22 98 Q88 38 138 92" fill="none" stroke="#A4FF54" strokeWidth="3.5" strokeLinecap="round" opacity="0.82" />
                </svg>
              )}

              {draftSs === 'text3d' && (
                <span style={{ color: '#78D8FF', fontWeight: 700, fontSize: 17, textShadow: '2px 2px 0 #144B86' }}>
                  {draftText || 'Windows 7'}
                </span>
              )}
            </div>

            {/* Bottom Bezel Power LED & Silver Button */}
            <div style={{ position: 'absolute', bottom: 3, right: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 4, height: 4, borderRadius: '50%', background: '#4CC84C', boxShadow: '0 0 3px #4CC84C' }} />
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'linear-gradient(180deg, #FFFFFF, #B4BDC8)', border: '1px solid #8892A0' }} />
            </div>
          </div>
        </div>

        {/* GroupBox: 屏幕保护程序 (matching Screenshot 3) */}
        <div className="w7-groupbox">
          <span className="w7-groupbox-title">屏幕保护程序</span>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            <select
              data-director-id="screensaver.select"
              className="w7-select"
              style={{ flex: 1, minWidth: 0 }}
              value={draftSs}
              onChange={(e) => {
                setDraftSs(e.target.value as ScreensaverId);
                setDirty(true);
              }}
            >
              {SCREENSAVER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="xp-btn"
              style={{ minWidth: 62 }}
              disabled={draftSs === 'none'}
              onClick={() => setShowSettings((v) => !v)}
            >
              设置
            </button>
            <button
              data-director-id="screensaver.preview"
              type="button"
              className="xp-btn"
              style={{ minWidth: 62 }}
              disabled={draftSs === 'none'}
              onClick={() => {
                if (draftSs !== 'none') {
                  onChangeScreensaverText(draftText || 'Windows 7');
                  onPreviewScreensaver(draftSs);
                }
              }}
            >
              预览
            </button>
          </div>

          {showSettings && draftSs === 'text3d' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, padding: '6px 8px', background: '#F4F8FC', border: '1px solid #C8D7E6', borderRadius: 2 }}>
              <span>自定义文字:</span>
              <input
                type="text"
                className="xp-input"
                style={{ flex: 1 }}
                maxLength={24}
                value={draftText}
                onChange={(e) => {
                  setDraftText(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            <span>等待:</span>
            <input
              type="number"
              className="xp-input"
              style={{ width: 52 }}
              min={1}
              max={60}
              value={draftWait}
              onChange={(e) => {
                setDraftWait(Math.max(1, Math.min(60, Number(e.target.value) || 1)));
                setDirty(true);
              }}
            />
            <span>分钟</span>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-default)' }}>
            <input
              type="checkbox"
              checked={requireLogon}
              onChange={(e) => {
                setRequireLogon(e.target.checked);
                setDirty(true);
              }}
            />
            <span>在恢复时显示登录界面</span>
          </label>
        </div>
      </div>

      {/* Bottom OK / Cancel / Apply Row */}
      <div className="w7-prop-footer">
        <button type="button" className="xp-btn primary" onClick={handleOk}>
          确定
        </button>
        <button type="button" className="xp-btn" onClick={onClose}>
          取消
        </button>
        <button type="button" className="xp-btn" disabled={!dirty} onClick={applyChanges}>
          应用
        </button>
      </div>
    </div>
  );
};
