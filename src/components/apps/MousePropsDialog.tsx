import React, { useState } from 'react';

interface MousePropsDialogProps {
  onClose: () => void;
}

const AERO_CURSOR_LIST = [
  { id: 'default', label: '正常选择', file: '/win7/cursors/arrow.png', css: 'var(--w7-cur-default)' },
  { id: 'help', label: '帮助选择', file: '/win7/cursors/help.png', css: 'var(--w7-cur-help)' },
  { id: 'progress', label: '后台运行', file: '/win7/cursors/progress.png', css: 'var(--w7-cur-progress)' },
  { id: 'wait', label: '忙', file: '/win7/cursors/wait.png', css: 'var(--w7-cur-wait)' },
  { id: 'crosshair', label: '精确选择', file: '/win7/cursors/crosshair.png', css: 'var(--w7-cur-crosshair)' },
  { id: 'text', label: '文本选择', file: '/win7/cursors/text.png', css: 'var(--w7-cur-text)' },
  { id: 'pen', label: '手写', file: '/win7/cursors/pen.png', css: "url('/win7/cursors/pen.png') 0 0, default" },
  { id: 'not-allowed', label: '不可用', file: '/win7/cursors/not-allowed.png', css: 'var(--w7-cur-not-allowed)' },
  { id: 'ns', label: '垂直调整大小', file: '/win7/cursors/ns-resize.png', css: 'var(--w7-cur-ns)' },
  { id: 'ew', label: '水平调整大小', file: '/win7/cursors/ew-resize.png', css: 'var(--w7-cur-ew)' },
  { id: 'nwse', label: '沿对角线调整大小 1', file: '/win7/cursors/nwse-resize.png', css: 'var(--w7-cur-nwse)' },
  { id: 'nesw', label: '沿对角线调整大小 2', file: '/win7/cursors/nesw-resize.png', css: 'var(--w7-cur-nesw)' },
  { id: 'move', label: '移动', file: '/win7/cursors/move.png', css: 'var(--w7-cur-move)' },
  { id: 'up', label: '候选选择', file: '/win7/cursors/up.png', css: "url('/win7/cursors/up.png') 15 4, default" },
  { id: 'pointer', label: '链接选择', file: '/win7/cursors/pointer.png', css: 'var(--w7-cur-pointer)' },
];

export const MousePropsDialog: React.FC<MousePropsDialogProps> = ({ onClose }) => {
  const [selectedId, setSelectedId] = useState('default');
  const [shadowEnabled, setShadowEnabled] = useState(true);
  const current = AERO_CURSOR_LIST.find((c) => c.id === selectedId) || AERO_CURSOR_LIST[0];

  return (
    <div className="w7-prop-dialog">
      <div className="w7-prop-tabs">
        <button type="button" className="w7-prop-tab" disabled>鼠标键</button>
        <button type="button" className="w7-prop-tab active">指针</button>
        <button type="button" className="w7-prop-tab" disabled>指针选项</button>
        <button type="button" className="w7-prop-tab" disabled>滑轮</button>
        <button type="button" className="w7-prop-tab" disabled>硬件</button>
      </div>

      <div className="w7-prop-panel">
        <div className="w7-groupbox" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className="w7-groupbox-title">方案</span>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <select className="w7-select" style={{ width: '100%' }} defaultValue="aero">
              <option value="aero">Windows Aero (系统方案)</option>
            </select>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="xp-btn" disabled>另存为...</button>
              <button type="button" className="xp-btn" disabled>删除</button>
            </div>
          </div>
          <div
            title="悬停此处预览当前指针效果"
            style={{
              width: 56,
              height: 56,
              border: '1px solid #9DA6B0',
              background: '#F4F7FA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: current.css,
            }}
          >
            <img src={current.file} alt={current.label} width={32} height={32} draggable={false} />
          </div>
        </div>

        <div style={{ fontSize: 12, color: '#111' }}>自定义(C)：（悬停右侧预览框或任意行可即时体验指针）</div>

        <div style={{ flex: 1, minHeight: 150, border: '1px solid #828790', background: '#FFF', overflowY: 'auto' }}>
          {AERO_CURSOR_LIST.map((item) => {
            const sel = item.id === selectedId;
            return (
              <div
                key={item.id}
                onClick={() => setSelectedId(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '3px 8px',
                  background: sel ? '#3399FF' : 'transparent',
                  color: sel ? '#FFFFFF' : '#000000',
                  cursor: item.css,
                }}
              >
                <span>{item.label}</span>
                <img src={item.file} alt={item.label} width={22} height={22} draggable={false} />
              </div>
            );
          })}
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-default)' }}>
          <input type="checkbox" checked={shadowEnabled} onChange={(e) => setShadowEnabled(e.target.checked)} />
          <span>启用指针阴影(E)</span>
        </label>
      </div>

      <div className="w7-prop-footer">
        <button type="button" className="xp-btn primary" onClick={onClose}>确定</button>
        <button type="button" className="xp-btn" onClick={onClose}>取消</button>
      </div>
    </div>
  );
};
