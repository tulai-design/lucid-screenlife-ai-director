import React, { useState } from 'react';
import { AppId } from '../../types/os';
import { XP_VFS, VfsNode } from '../../data/vfs';
import {
  DriveIcon,
  FolderIcon,
  IE6Icon,
  MinesweeperIcon,
  MyComputerIcon,
  MyDocumentsIcon,
  NotepadIcon,
} from '../icons/XpIcons';
import { QQPenguinIcon } from '../icons/QQIcons';

interface MyComputerProps {
  initialPath?: string;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
}

export const MyComputer: React.FC<MyComputerProps> = ({ initialPath = '计算机', onOpenApp }) => {
  const safeInit = XP_VFS[initialPath] ? initialPath : '计算机';
  const [history, setHistory] = useState<string[]>([safeInit]);
  const [histIdx, setHistIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const currentPath = history[histIdx];
  const nodes = XP_VFS[currentPath] || [];
  const selectedNode = nodes.find((n) => n.id === selectedId);

  const navigate = (nextPath: string) => {
    if (!XP_VFS[nextPath]) return;
    const nextHist = history.slice(0, histIdx + 1);
    nextHist.push(nextPath);
    setHistory(nextHist);
    setHistIdx(nextHist.length - 1);
    setSelectedId(null);
  };

  const goBack = () => {
    if (histIdx > 0) {
      setHistIdx(histIdx - 1);
      setSelectedId(null);
    }
  };

  const goForward = () => {
    if (histIdx < history.length - 1) {
      setHistIdx(histIdx + 1);
      setSelectedId(null);
    }
  };

  const renderNodeIcon = (node: VfsNode) => {
    switch (node.icon) {
      case 'drive-os':
        return <DriveIcon size={40} isOs />;
      case 'drive':
        return <DriveIcon size={40} />;
      case 'my-documents':
        return <MyDocumentsIcon size={40} />;
      case 'notepad':
        return <NotepadIcon size={38} />;
      case 'qq':
        return <QQPenguinIcon size={38} />;
      case 'ie6':
        return <IE6Icon size={38} />;
      case 'minesweeper':
        return <MinesweeperIcon size={38} />;
      default:
        return <FolderIcon size={40} />;
    }
  };

  const handleOpenNode = (node: VfsNode) => {
    if (node.type === 'folder' || node.type === 'drive') {
      navigate(node.name);
    } else if (node.type === 'file') {
      onOpenApp('notepad', { title: `${node.name} - 记事本`, content: node.content || '' });
    } else if (node.type === 'app' && node.appId) {
      onOpenApp(node.appId as AppId);
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: '#FFFFFF' }}>
      {/* Windows 7 Aero Address Bar */}
      <div className="xp-address-bar">
        <button
          className="xp-tool-btn"
          style={{ borderRadius: '50%', width: 24, height: 24, padding: 0, justifyContent: 'center', background: 'linear-gradient(180deg, #5EB7FA, #1C7AD4)', color: '#FFF' }}
          disabled={histIdx === 0}
          onClick={goBack}
          title="后退"
        >
          ◀
        </button>
        <button
          className="xp-tool-btn"
          style={{ borderRadius: '50%', width: 24, height: 24, padding: 0, justifyContent: 'center', background: 'linear-gradient(180deg, #5EB7FA, #1C7AD4)', color: '#FFF' }}
          disabled={histIdx >= history.length - 1}
          onClick={goForward}
          title="前进"
        >
          ▶
        </button>

        {/* Breadcrumb Address Box */}
        <div
          style={{
            flex: 1,
            height: 22,
            background: 'rgba(255,255,255,0.92)',
            border: '1px solid #8DA8C6',
            borderRadius: 2,
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '0 7px',
            color: '#1E395B',
          }}
        >
          <MyComputerIcon size={15} />
          <span style={{ cursor: 'pointer' }} onClick={() => navigate('计算机')}>
            计算机
          </span>
          {currentPath !== '计算机' && (
            <>
              <span style={{ color: '#6E8BA8' }}>▸</span>
              <span>{currentPath}</span>
            </>
          )}
        </div>
      </div>

      {/* Windows 7 Command Bar */}
      <div className="xp-toolbar">
        <button className="xp-tool-btn" onClick={() => navigate('计算机')}>
          组织 ▾
        </button>
        <button className="xp-tool-btn" onClick={() => onOpenApp('display-props')}>
          系统属性 / 个性化
        </button>
        <button className="xp-tool-btn" onClick={() => navigate('QQ2010')}>
          <QQPenguinIcon size={15} /> QQ2010 安装目录
        </button>
      </div>

      {/* Body: Win7 Light Navigation Pane + White Content Pane */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        <div className="w7-explorer-nav">
          <div className="w7-nav-section">★ 收藏夹</div>
          <div className={`w7-nav-item ${currentPath === 'QQ2010' ? 'active' : ''}`} onClick={() => navigate('QQ2010')}>
            <QQPenguinIcon size={16} /> <span>QQ2010 目录</span>
          </div>
          <div className={`w7-nav-item ${currentPath === 'Administrator 的文档' ? 'active' : ''}`} onClick={() => navigate('Administrator 的文档')}>
            <MyDocumentsIcon size={16} /> <span>文档</span>
          </div>

          <div className="w7-nav-section">💻 计算机</div>
          <div className={`w7-nav-item ${currentPath === '计算机' ? 'active' : ''}`} onClick={() => navigate('计算机')}>
            <MyComputerIcon size={16} /> <span>计算机</span>
          </div>
          <div className={`w7-nav-item ${currentPath === '本地磁盘 (C:)' ? 'active' : ''}`} onClick={() => navigate('本地磁盘 (C:)')}>
            <DriveIcon size={16} isOs /> <span>本地磁盘 (C:)</span>
          </div>
          <div className={`w7-nav-item ${currentPath === '软件与游戏 (D:)' ? 'active' : ''}`} onClick={() => navigate('软件与游戏 (D:)')}>
            <DriveIcon size={16} /> <span>软件与游戏 (D:)</span>
          </div>
        </div>

        {/* Right File & Drive Tiles */}
        <div
          style={{ flex: 1, background: '#FFFFFF', padding: 16, overflowY: 'auto' }}
          onClick={() => setSelectedId(null)}
        >
          {currentPath === '计算机' && (
            <div style={{ fontSize: 13, fontWeight: 600, color: '#1E395B', borderBottom: '1px solid #D8E4F2', paddingBottom: 4, marginBottom: 14 }}>
              硬盘驱动器 (2) & 常用目录
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            {nodes.map((node) => {
              const sel = selectedId === node.id;
              return (
                <div
                  key={node.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(node.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleOpenNode(node);
                  }}
                  style={{
                    width: node.type === 'drive' ? 228 : 176,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '7px 9px',
                    borderRadius: 3,
                    border: sel ? '1px solid #7DA2CE' : '1px solid transparent',
                    background: sel ? 'linear-gradient(180deg, #E8F3FE 0%, #C7E0FC 100%)' : 'transparent',
                    cursor: 'default',
                  }}
                >
                  <div style={{ flexShrink: 0 }}>{renderNodeIcon(node)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: '#111', fontWeight: node.type === 'drive' ? 600 : 400 }}>
                      {node.name}
                    </div>
                    {node.type === 'drive' && node.usedPercent !== undefined && (
                      <div style={{ marginTop: 4, height: 11, background: '#E6E6E6', border: '1px solid #BCBCBC', borderRadius: 2, overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${node.usedPercent}%`,
                            height: '100%',
                            background: 'linear-gradient(180deg, #6CE3FF 0%, #26A0DA 50%, #1686BE 100%)',
                          }}
                        />
                      </div>
                    )}
                    {(node.desc || node.size) && (
                      <div style={{ fontSize: 11, color: '#667588', marginTop: 2 }}>
                        {node.desc || node.size}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Win7 Details Pane Footer */}
      <div className="xp-statusbar" style={{ height: 34, background: 'linear-gradient(180deg, #F4F8FD 0%, #E3EEF9 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MyComputerIcon size={20} />
          <span>
            <b>{selectedNode ? selectedNode.name : currentPath}</b> &nbsp;
            {selectedNode ? selectedNode.desc || selectedNode.size : `${nodes.length} 个项目`}
          </span>
        </div>
        <span>Windows 7 旗舰版 (64 位)</span>
      </div>
    </div>
  );
};
