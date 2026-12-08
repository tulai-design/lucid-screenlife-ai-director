import React, { useState } from 'react';
import { DeletedFile } from '../../types/os';
import { FolderIcon, NotepadIcon, RecycleBinIcon } from '../icons/XpIcons';

interface RecycleBinProps {
  items: DeletedFile[];
  onEmpty: () => void;
  onRestoreAll: () => void;
  onRestoreItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
}

export const RecycleBin: React.FC<RecycleBinProps> = ({
  items,
  onEmpty,
  onRestoreAll,
  onRestoreItem,
  onDeleteItem,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const selected = items.find((i) => i.id === selectedId) || null;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Windows 7 Explorer Command Bar */}
      <div className="w7-cmd-bar">
        <button
          type="button"
          className="w7-cmd-btn"
          disabled={items.length === 0}
          onClick={() => setConfirmEmpty(true)}
        >
          清空回收站
        </button>
        <button
          type="button"
          className="w7-cmd-btn"
          disabled={items.length === 0}
          onClick={() => {
            onRestoreAll();
            setSelectedId(null);
            setConfirmEmpty(false);
          }}
        >
          还原所有项目
        </button>
        {selected && (
          <>
            <button
              type="button"
              className="w7-cmd-btn"
              onClick={() => {
                onRestoreItem(selected.id);
                setSelectedId(null);
              }}
            >
              还原此项目
            </button>
            <button
              type="button"
              className="w7-cmd-btn"
              onClick={() => {
                onDeleteItem(selected.id);
                setSelectedId(null);
              }}
            >
              永久删除
            </button>
          </>
        )}
      </div>

      {/* Inline Win7 Empty Confirmation Bar */}
      {confirmEmpty && items.length > 0 && (
        <div
          style={{
            padding: '7px 12px',
            background: '#FFF8DC',
            borderBottom: '1px solid #DFC67A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
            color: '#4E3B00',
          }}
        >
          <span>确定要永久删除回收站中的这 {items.length} 个项目吗？</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="xp-btn primary"
              style={{ height: 22, padding: '0 10px' }}
              onClick={() => {
                onEmpty();
                setConfirmEmpty(false);
                setSelectedId(null);
              }}
            >
              是(Y)
            </button>
            <button
              type="button"
              className="xp-btn"
              style={{ height: 22, padding: '0 10px' }}
              onClick={() => setConfirmEmpty(false)}
            >
              否(N)
            </button>
          </div>
        </div>
      )}

      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        <div className="w7-explorer-nav">
          <div className="w7-nav-section">收藏夹</div>
          <div className="w7-nav-item" style={{ fontWeight: 700 }}>
            <RecycleBinIcon size={16} full={items.length > 0} /> 回收站
          </div>
          <div className="w7-nav-section" style={{ marginTop: 8 }}>操作</div>
          <div
            className="w7-nav-item"
            style={{ opacity: items.length ? 1 : 0.45 }}
            onClick={() => items.length && setConfirmEmpty(true)}
          >
            清空回收站
          </div>
          <div
            className="w7-nav-item"
            style={{ opacity: items.length ? 1 : 0.45 }}
            onClick={() => items.length && onRestoreAll()}
          >
            还原所有项目
          </div>
        </div>

        <div style={{ flex: 1, background: '#FFF', overflowY: 'auto' }} onClick={() => setSelectedId(null)}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F4F8 100%)', borderBottom: '1px solid #D5DEE8', textAlign: 'left', color: '#4B5B6B' }}>
                <th style={{ padding: '5px 8px', borderRight: '1px solid #E4EAF0', fontWeight: 400 }}>名称</th>
                <th style={{ padding: '5px 8px', borderRight: '1px solid #E4EAF0', fontWeight: 400 }}>原位置</th>
                <th style={{ padding: '5px 8px', borderRight: '1px solid #E4EAF0', fontWeight: 400 }}>删除日期</th>
                <th style={{ padding: '5px 8px', fontWeight: 400 }}>大小</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 36, textAlign: 'center', color: '#6E7F90' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <RecycleBinIcon size={44} full={false} />
                      <span>此文件夹为空。</span>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isSel = selectedId === item.id;
                  return (
                    <tr
                      key={item.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(item.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onRestoreItem(item.id);
                        setSelectedId(null);
                      }}
                      style={{
                        background: isSel ? '#DCEEFF' : undefined,
                        cursor: 'var(--w7-cur-pointer)',
                        borderBottom: '1px solid #F3F6FA',
                      }}
                    >
                      <td style={{ padding: '5px 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                        {item.type === '应用程序' ? <FolderIcon size={16} /> : <NotepadIcon size={16} />}
                        <span>{item.name}</span>
                      </td>
                      <td style={{ padding: '5px 8px', color: '#444' }}>{item.originalLocation}</td>
                      <td style={{ padding: '5px 8px', color: '#444' }}>{item.deletedDate}</td>
                      <td style={{ padding: '5px 8px', color: '#444' }}>{item.size}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="xp-statusbar" style={{ background: '#F1F5FB', borderTop: '1px solid #CCD8E6' }}>
        <span>{items.length} 个项目{selected ? ` · 已选定: ${selected.name}（双击可还原）` : ''}</span>
        <span>回收站</span>
      </div>
    </div>
  );
};
