import React, { useState } from 'react';
import { SogouImeState } from '../../director/types';

const SKIN_BASE = '/sogou/jiansuixin';

interface SogouCandidatePopupProps {
  ime: SogouImeState;
}

/**
 * 1:1 Unpacked Sogou Pinyin Skin: "简随心.ssf" ([Scheme_H1] skin1.png + skin.ini exact colors & margins)
 * Uses true CSS 9-slice border-image so the right-side tilted orange "S" badge never distorts at any width.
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
      {/* Top Row: Pinyin Composition Line (pinyin_color=0x61504a BGR -> #4a5061) */}
      <div className="sogou-cand-top">
        <div className="sogou-cand-pinyin">
          <span>{ime.pinyin}</span>
          <span className="sogou-cand-caret" />
        </div>
      </div>

      {/* Exact skin.ini separator=0xd8d8d8,15,44 */}
      <div className="sogou-cand-sep" />

      {/* Bottom Row: Horizontal 5 Candidates (1st=#ff0000, rest=#4a5061) + Page Arrows */}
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
          <svg width="16" height="11" viewBox="0 0 16 11">
            <polygon points="5,2 1,5.5 5,9" fill="#B8BEC8" />
            <polygon points="11,2 15,5.5 11,9" fill="#4A5061" />
          </svg>
        </span>
      </div>
    </div>
  );
};

interface SkinIconButtonProps {
  left: number;
  top: number;
  width?: number;
  height?: number;
  normalSrc: string;
  hoverSrc?: string;
  title: string;
  onClick?: () => void;
}

const SkinIconButton: React.FC<SkinIconButtonProps> = ({
  left,
  top,
  width = 22,
  height = 22,
  normalSrc,
  hoverSrc,
  title,
  onClick,
}) => {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      type="button"
      className="sogou-sb-sprite-btn"
      title={title}
      style={{ left, top, width, height }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onClick}
    >
      <img
        src={hovered && hoverSrc ? hoverSrc : normalSrc}
        alt={title}
        draggable={false}
        style={{ width, height, display: 'block' }}
      />
    </button>
  );
};

interface SogouStatusBarProps {
  visible: boolean;
  composing?: boolean;
}

/**
 * 1:1 Unpacked Sogou Pinyin Skin: "简随心.ssf" ([StatusBar] bar.png 186x44 + exact pixel coordinates from skin.ini)
 */
export const SogouStatusBar: React.FC<SogouStatusBarProps> = ({ visible, composing = false }) => {
  const [chineseMode, setChineseMode] = useState(true);
  const [fullWidth, setFullWidth] = useState(false);
  const [chinesePunct, setChinesePunct] = useState(true);

  if (!visible) return null;

  return (
    <div
      className={`sogou-statusbar ${composing ? 'composing' : ''}`}
      title="搜狗拼音输入法 · 简随心"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* menu_pos=6,5 -> menu1.png (35x32) */}
      <SkinIconButton
        left={6}
        top={5}
        width={35}
        height={32}
        normalSrc={`${SKIN_BASE}/menu1.png`}
        title="搜狗输入法菜单"
      />

      {/* cn_en_pos=41,12 -> cn1/cn2 or en1/en2 */}
      <SkinIconButton
        left={41}
        top={12}
        normalSrc={`${SKIN_BASE}/${chineseMode ? 'cn1.png' : 'en1.png'}`}
        hoverSrc={`${SKIN_BASE}/${chineseMode ? 'cn2.png' : 'en2.png'}`}
        title="切换中英文 (Shift)"
        onClick={() => setChineseMode((v) => !v)}
      />

      {/* quan_ban_pos=63,12 -> ban1/ban2 or quan1/quan2 */}
      <SkinIconButton
        left={63}
        top={12}
        normalSrc={`${SKIN_BASE}/${fullWidth ? 'quan1.png' : 'ban1.png'}`}
        hoverSrc={`${SKIN_BASE}/${fullWidth ? 'quan2.png' : 'ban2.png'}`}
        title="切换全角/半角"
        onClick={() => setFullWidth((v) => !v)}
      />

      {/* biaodian_pos=85,12 -> cn_biaodian1/2 or en_biaodian1/2 */}
      <SkinIconButton
        left={85}
        top={12}
        normalSrc={`${SKIN_BASE}/${chinesePunct ? 'cn_biaodian1.png' : 'en_biaodian1.png'}`}
        hoverSrc={`${SKIN_BASE}/${chinesePunct ? 'cn_biaodian2.png' : 'en_biaodian2.png'}`}
        title="切换中英文标点"
        onClick={() => setChinesePunct((v) => !v)}
      />

      {/* skinmanager_pos=107,12 -> skinmanager1/2 */}
      <SkinIconButton
        left={107}
        top={12}
        normalSrc={`${SKIN_BASE}/skinmanager1.png`}
        hoverSrc={`${SKIN_BASE}/skinmanager2.png`}
        title="更换皮肤 (简随心)"
      />

      {/* sogousearch_pos=129,12 -> ie1/2 */}
      <SkinIconButton
        left={129}
        top={12}
        normalSrc={`${SKIN_BASE}/ie1.png`}
        hoverSrc={`${SKIN_BASE}/ie2.png`}
        title="搜狗搜索"
      />
    </div>
  );
};
