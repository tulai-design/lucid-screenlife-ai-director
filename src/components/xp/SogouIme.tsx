import React, { useState } from 'react';
import { SogouImeState } from '../../director/types';

interface SogouCandidatePopupProps {
  ime: SogouImeState;
}

/**
 * 1:1 Classic 2010 Sogou Pinyin 5.0 Candidate Window (搜狗拼音输入法 5.0 默认橙白候选框)
 * Floats right underneath the active text caret inside CameraStage so it scales smoothly with camera zoom.
 */
export const SogouCandidatePopup: React.FC<SogouCandidatePopupProps> = ({ ime }) => {
  if (!ime.visible || !ime.pinyin) return null;

  return (
    <div
      className="sogou-cand-box"
      style={{
        left: Math.round(ime.x),
        top: Math.round(ime.y),
      }}
    >
      {/* Top Row: Orange-accented Pinyin Composition Line + Classic Sogou Brand Mark */}
      <div className="sogou-cand-top">
        <div className="sogou-cand-pinyin">
          <span>{ime.pinyin}</span>
          <span className="sogou-cand-caret" />
        </div>
        <div className="sogou-cand-brand" aria-hidden="true">
          <span className="sogou-brand-s">S</span>
          <span className="sogou-brand-txt">搜狗</span>
        </div>
      </div>

      {/* Bottom Row: Horizontal 5 Candidates + Page Arrows */}
      <div className="sogou-cand-list">
        {ime.candidates.map((word, idx) => {
          const active = idx === (ime.selectedIdx ?? 0);
          return (
            <span
              key={`${word}-${idx}`}
              className={`sogou-cand-item ${active ? 'active' : ''}`}
            >
              <span className="sogou-cand-num">{idx + 1}.</span>
              <span className="sogou-cand-word">{word}</span>
            </span>
          );
        })}
        <span className="sogou-cand-arrows" aria-hidden="true">
          <svg width="16" height="10" viewBox="0 0 16 10">
            <polygon points="5,2 1,5 5,8" fill="#A5BCD4" />
            <polygon points="11,2 15,5 11,8" fill="#6F95BC" />
          </svg>
        </span>
      </div>
    </div>
  );
};

interface SogouStatusBarProps {
  visible: boolean;
  composing?: boolean;
}

/**
 * Classic 2010 Sogou Pinyin 5.0 Floating Status Bar (搜狗拼音输入法 5.0 悬浮状态条)
 * Anchored discreetly above the bottom-right Windows 7 taskbar tray.
 */
export const SogouStatusBar: React.FC<SogouStatusBarProps> = ({ visible, composing = false }) => {
  const [chineseMode, setChineseMode] = useState(true);
  const [chinesePunct, setChinesePunct] = useState(true);

  if (!visible) return null;

  return (
    <div
      className={`sogou-statusbar ${composing ? 'composing' : ''}`}
      title="搜狗拼音输入法 5.0"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Classic Orange Sogou 'S' Emblem */}
      <div className="sogou-sb-logo" aria-hidden="true">
        <span>S</span>
      </div>

      <div className="sogou-sb-sep" />

      {/* 中 / 英 Toggle */}
      <button
        type="button"
        className="sogou-sb-btn"
        title="切换中英文输入 (Shift)"
        onClick={() => setChineseMode((v) => !v)}
      >
        <span className="sogou-sb-lang">{chineseMode ? '中' : '英'}</span>
      </button>

      {/* Half-Width Crescent Icon */}
      <button type="button" className="sogou-sb-btn" title="半角/全角">
        <svg width="11" height="11" viewBox="0 0 12 12">
          <path
            d="M8.6 1.8 A4.4 4.4 0 1 0 10.2 9.4 A3.5 3.5 0 1 1 8.6 1.8 Z"
            fill="#3B6E9E"
          />
        </svg>
      </button>

      {/* Chinese / English Punctuation Toggle */}
      <button
        type="button"
        className="sogou-sb-btn"
        title="中文标点/英文标点"
        onClick={() => setChinesePunct((v) => !v)}
      >
        <span className="sogou-sb-punct">{chinesePunct ? '。，' : '.,'}</span>
      </button>

      {/* Soft Keyboard Icon */}
      <button type="button" className="sogou-sb-btn" title="软键盘">
        <svg width="13" height="10" viewBox="0 0 14 10">
          <rect x="1" y="1" width="12" height="8" rx="1" fill="#F8FBFE" stroke="#5A83AB" strokeWidth="1" />
          <rect x="2.5" y="2.8" width="1.5" height="1.4" fill="#5A83AB" />
          <rect x="5" y="2.8" width="1.5" height="1.4" fill="#5A83AB" />
          <rect x="7.5" y="2.8" width="1.5" height="1.4" fill="#5A83AB" />
          <rect x="10" y="2.8" width="1.5" height="1.4" fill="#5A83AB" />
          <rect x="3.5" y="5.6" width="7" height="1.6" fill="#5A83AB" />
        </svg>
      </button>

      {/* Wrench Settings Icon */}
      <button type="button" className="sogou-sb-btn" title="菜单与设置">
        <svg width="11" height="11" viewBox="0 0 12 12">
          <path
            d="M8.8 1.5a2.4 2.4 0 0 0-3 3L2 8.3a1.1 1.1 0 0 0 1.6 1.6l3.8-3.8a2.4 2.4 0 0 0 3-3L9 4.5 7.5 3l1.3-1.5z"
            fill="#567EA6"
          />
        </svg>
      </button>
    </div>
  );
};
