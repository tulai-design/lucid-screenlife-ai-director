import React, { useEffect, useMemo, useState } from 'react';
import { AppId } from '../../types/os';
import { createInitialVfs, VfsNode } from '../../data/vfs';
import {
  DriveIcon,
  FileDocIcon,
  FolderIcon,
  IE6Icon,
  MinesweeperIcon,
  MyComputerIcon,
  MyDocumentsIcon,
  NotepadIcon,
} from '../icons/XpIcons';
import { QQPenguinIcon } from '../icons/QQIcons';
import { QQPlayerIcon } from '../icons/App2010Icons';

interface MyComputerProps {
  initialPath?: string;
  vfs?: Record<string, VfsNode[]>;
  parentMap?: Record<string, string | null>;
  onCreateFolder?: (parentPath: string, name: string) => string;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
}

export const MyComputer: React.FC<MyComputerProps> = ({
  initialPath = '计算机',
  vfs: externalVfs,
  parentMap: externalParentMap,
  onCreateFolder,
  onOpenApp,
}) => {
  const [localState, setLocalState] = useState(() => createInitialVfs());
  const vfs = externalVfs ?? localState.vfs;
  const parentMap = externalParentMap ?? localState.parentMap;
  const safeInit = vfs[initialPath] ? initialPath : '计算机';
  const [history, setHistory] = useState<string[]>([safeInit]);
  const [histIdx, setHistIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'tiles' | 'details'>('tiles');

  const currentPath = vfs[history[histIdx]] ? history[histIdx] : '计算机';
  useEffect(() => {
    if (initialPath && vfs[initialPath] && initialPath !== history[histIdx]) {
      setHistory((prev) => [...prev.slice(0, histIdx + 1), initialPath]);
      setHistIdx((prev) => prev + 1);
      setSelectedId(null);
    }
  }, [initialPath]);
  const rawNodes = vfs[currentPath] || [];
  const nodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rawNodes;
    return rawNodes.filter((n) => n.name.toLowerCase().includes(q) || (n.fileType || '').toLowerCase().includes(q));
  }, [rawNodes, searchQuery]);

  const selectedNode = nodes.find((n) => n.id === selectedId);

  const breadcrumbs = useMemo(() => {
    const chain: string[] = [];
    let cur: string | null | undefined = currentPath;
    const guard = new Set<string>();
    while (cur && !guard.has(cur)) {
      guard.add(cur);
      chain.unshift(cur);
      cur = parentMap[cur];
    }
    return chain;
  }, [currentPath, parentMap]);

  const navigate = (nextPath: string) => {
    if (!vfs[nextPath]) return;
    if (nextPath === currentPath) return;
    const nextHist = history.slice(0, histIdx + 1);
    nextHist.push(nextPath);
    setHistory(nextHist);
    setHistIdx(nextHist.length - 1);
    setSelectedId(null);
    setSearchQuery('');
  };

  const goBack = () => {
    if (histIdx > 0) {
      setHistIdx(histIdx - 1);
      setSelectedId(null);
      setSearchQuery('');
    }
  };

  const goForward = () => {
    if (histIdx < history.length - 1) {
      setHistIdx(histIdx + 1);
      setSelectedId(null);
      setSearchQuery('');
    }
  };

  const handleNewFolder = () => {
    if (currentPath === '计算机') return;
    const existing = new Set((vfs[currentPath] || []).map((n) => n.name));
    let idx = 1;
    let name = '新建文件夹';
    while (existing.has(name)) {
      idx += 1;
      name = `新建文件夹 (${idx})`;
    }
    if (onCreateFolder) {
      const createdId = onCreateFolder(currentPath, name);
      setSelectedId(createdId);
      return;
    }
    const newNode: VfsNode = {
      id: `nf-${Date.now()}`,
      name,
      type: 'folder',
      icon: 'folder',
      fileType: '文件夹',
    };
    setLocalState((prev) => ({
      vfs: {
        ...prev.vfs,
        [currentPath]: [...(prev.vfs[currentPath] || []), newNode],
        [name]: [],
      },
      parentMap: { ...prev.parentMap, [name]: currentPath },
    }));
    setSelectedId(newNode.id);
  };

  const renderNodeIcon = (node: VfsNode, size = 40) => {
    if ((node.mediaKind === 'image' || node.icon === 'image') && node.imageUrl) {
      return (
        <img
          src={node.imageUrl}
          alt={node.name}
          draggable={false}
          style={{
            width: size,
            height: size,
            objectFit: 'cover',
            borderRadius: 2,
            border: '1px solid #B7C7DC',
            background: '#F4F7FB',
            display: 'block',
          }}
        />
      );
    }
    switch (node.icon) {
      case 'drive-os':
        return <DriveIcon size={size} isOs />;
      case 'drive-cd':
        return <DriveIcon size={size} isCd />;
      case 'drive-usb':
      case 'drive':
        return <DriveIcon size={size} />;
      case 'my-documents':
        return <MyDocumentsIcon size={size} />;
      case 'notepad':
        return <NotepadIcon size={size} />;
      case 'file':
      case 'image':
        return <FileDocIcon size={size} />;
      case 'video':
        return <QQPlayerIcon size={size} />;
      case 'qq':
        return <QQPenguinIcon size={size} />;
      case 'ie6':
        return <IE6Icon size={size} />;
      case 'minesweeper':
        return <MinesweeperIcon size={size} />;
      default:
        return <FolderIcon size={size} />;
    }
  };

  const handleOpenNode = (node: VfsNode) => {
    if (node.type === 'folder' || node.type === 'drive') {
      if (vfs[node.name]) navigate(node.name);
    } else if (node.type === 'file') {
      if ((node.mediaKind === 'image' || node.icon === 'image') && node.imageUrl) {
        onOpenApp('meitu-kankan', {
          initialPhoto: {
            url: node.imageUrl,
            name: node.name,
            ...(node.size ? { sizeLabel: node.size } : {}),
            ...(node.dimLabel ? { dimLabel: node.dimLabel } : {}),
            ...(node.date ? { date: node.date } : {}),
            ...(node.camera ? { camera: node.camera } : {}),
            ...(node.iso ? { iso: node.iso } : {}),
            ...(node.aperture ? { aperture: node.aperture } : {}),
            ...(node.baseBrightness !== undefined ? { baseBrightness: node.baseBrightness } : {}),
          },
        });
      } else if ((node.mediaKind === 'video' || node.icon === 'video') && node.videoUrl) {
        onOpenApp('qq-player', { src: node.videoUrl, title: node.name, autoPlay: true });
      } else {
        onOpenApp('notepad', { title: `${node.name} - 记事本`, content: node.content || '' });
      }
    } else if (node.type === 'app' && node.appId) {
      onOpenApp(node.appId as AppId);
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* DWM Extended Aero Glass Navigation & Search Bar (pixel-aligned to Screenshot 5) */}
      <div className="w7-glass-nav">
        <div className="w7-nav-circles">
          <button type="button" data-director-id="explorer.back" className="w7-nav-circle" disabled={histIdx === 0} onClick={goBack} title="后退">
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path d="M8 2 L3.5 6 L8 10" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" data-director-id="explorer.forward" className="w7-nav-circle" disabled={histIdx >= history.length - 1} onClick={goForward} title="前进">
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path d="M4 2 L8.5 6 L4 10" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {/* Breadcrumb Address Box */}
        <div className="w7-breadcrumb-box">
          <div className="w7-breadcrumb-trail">
            <MyComputerIcon size={15} />
            {breadcrumbs.map((seg, i) => (
              <React.Fragment key={seg}>
                {i > 0 && <span className="w7-crumb-arrow">▸</span>}
                <button type="button" className="w7-crumb-btn" onClick={() => navigate(seg)}>
                  {seg}
                </button>
              </React.Fragment>
            ))}
            <span className="w7-crumb-arrow">▸</span>
          </div>
          <button type="button" className="w7-crumb-refresh" title="刷新" onClick={() => setSelectedId(null)}>
            <svg width="13" height="13" viewBox="0 0 16 16">
              <path d="M12.5 8 A4.5 4.5 0 1 1 11 4.6" fill="none" stroke="#2D6EA8" strokeWidth="1.7" strokeLinecap="round" />
              <polygon points="11.5,1.8 13.8,5.6 9.5,5.5" fill="#2D6EA8" />
            </svg>
          </button>
        </div>

        {/* Right Search Box */}
        <div className="w7-glass-search">
          <input
            type="text"
            data-director-id="explorer.search"
            placeholder={`搜索 ${currentPath}`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <svg width="13" height="13" viewBox="0 0 16 16" style={{ flexShrink: 0 }}>
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="#2C6CA8" strokeWidth="1.6" />
            <line x1="10.4" y1="10.4" x2="14" y2="14" stroke="#2C6CA8" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      </div>

      {/* Main Client Frame */}
      <div className="w7-client-frame">
        {/* Windows 7 Explorer Command Bar (matching Screenshot 5) */}
        <div className="w7-exp-cmdbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button type="button" className="w7-exp-cmd-btn" onClick={() => navigate('计算机')}>
              组织 <span style={{ fontSize: 9 }}>▾</span>
            </button>
            {currentPath === '计算机' ? (
              <button type="button" className="w7-exp-cmd-btn" onClick={() => onOpenApp('display-props')}>
                个性化 / 系统属性
              </button>
            ) : (
              <button type="button" className="w7-exp-cmd-btn" onClick={handleNewFolder}>
                新建文件夹
              </button>
            )}
          </div>

          <button
            type="button"
            className="w7-exp-cmd-btn"
            title={viewMode === 'tiles' ? '切换为详细信息视图' : '切换为平铺视图'}
            onClick={() => setViewMode((v) => (v === 'tiles' ? 'details' : 'tiles'))}
          >
            <svg width="15" height="15" viewBox="0 0 16 16">
              <rect x="2" y="2" width="5" height="5" fill="#70A7DA" stroke="#2B5B8A" strokeWidth="0.8" />
              <line x1="9" y1="3.5" x2="14" y2="3.5" stroke="#4D6073" strokeWidth="1.2" />
              <line x1="9" y1="6" x2="13" y2="6" stroke="#7E90A2" strokeWidth="1.1" />
              <rect x="2" y="9" width="5" height="5" fill="#70A7DA" stroke="#2B5B8A" strokeWidth="0.8" />
              <line x1="9" y1="10.5" x2="14" y2="10.5" stroke="#4D6073" strokeWidth="1.2" />
              <line x1="9" y1="13" x2="13" y2="13" stroke="#7E90A2" strokeWidth="1.1" />
            </svg>
          </button>
        </div>

        {/* Explorer Split Body */}
        <div style={{ flex: 1, display: 'flex', minHeight: 0, background: '#FFFFFF' }}>
          {/* Left Navigation Pane (matching Screenshot 5) */}
          <div className="w7-exp-nav-pane">
            <div className="w7-exp-nav-group">
              <span style={{ color: '#E8B322', fontSize: 13 }}>★</span>
              <span>快速访问</span>
            </div>
            {(
              [
                ['桌面', '/win7/icons/desktop.ico'],
                ['下载', '/win7/icons/folder.ico'],
                ['文档', '/win7/icons/personal.ico'],
                ['音乐', '/win7/icons/folder.ico'],
                ['图片', '/win7/icons/folder.ico'],
                ['视频', '/win7/icons/folder.ico'],
                ['游戏', '/win7/icons/folder.ico'],
              ] as const
            ).map(([label, iconSrc]) => (
              <div
                key={label}
                className={`w7-exp-nav-item ${currentPath === label ? 'active' : ''}`}
                onClick={() => navigate(label)}
              >
                <img src={iconSrc} alt="" width={16} height={16} draggable={false} />
                <span>{label}</span>
              </div>
            ))}

            <div className="w7-exp-nav-group" style={{ marginTop: 10 }}>
              <MyComputerIcon size={16} />
              <span style={{ cursor: 'var(--w7-cur-default)' }} onClick={() => navigate('计算机')}>
                计算机
              </span>
            </div>
            {(vfs['计算机'] || []).map((drive) => (
              <div
                key={drive.id}
                className={`w7-exp-nav-item ${currentPath === drive.name ? 'active' : ''}`}
                onClick={() => navigate(drive.name)}
              >
                <DriveIcon size={16} isOs={drive.icon === 'drive-os'} isCd={drive.icon === 'drive-cd'} />
                <span>{drive.name}</span>
              </div>
            ))}
          </div>

          {/* Right File Content Area */}
          <div
            data-director-id="explorer.content"
            style={{ flex: 1, background: '#FFFFFF', padding: '14px 18px', overflowY: 'auto' }}
            onClick={() => setSelectedId(null)}
          >
            {currentPath === '计算机' && !searchQuery.trim() ? (() => {
              const hardDrives = nodes.filter((n) => n.icon !== 'drive-cd' && n.icon !== 'drive-usb');
              const removableDrives = nodes.filter((n) => n.icon === 'drive-cd' || n.icon === 'drive-usb');
              return (
              <>
                <div className="w7-pers-group-hdr" style={{ marginBottom: 10 }}>
                  <span>◢ 硬盘驱动器 ({hardDrives.length})</span>
                  <div className="w7-pers-group-line" />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
                  {hardDrives.map((node) => {
                      const sel = selectedId === node.id;
                      return (
                        <div
                          key={node.id}
                          data-director-id="explorer.item"
                          data-director-subid={`explorer.item:${node.id}`}
                          className={`w7-exp-tile ${sel ? 'selected' : ''}`}
                          style={{ width: 242 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(node.id);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            handleOpenNode(node);
                          }}
                        >
                          <div style={{ flexShrink: 0 }}>{renderNodeIcon(node, 42)}</div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12, color: '#000' }}>{node.name}</div>
                            {node.usedPercent !== undefined && (
                              <div style={{ marginTop: 3, height: 11, background: '#E6E6E6', border: '1px solid #BCBCBC', borderRadius: 2, overflow: 'hidden' }}>
                                <div
                                  style={{
                                    width: `${node.usedPercent}%`,
                                    height: '100%',
                                    background: 'linear-gradient(180deg, #6CE3FF 0%, #26A0DA 50%, #1686BE 100%)',
                                  }}
                                />
                              </div>
                            )}
                            {node.desc && <div style={{ fontSize: 11, color: '#5A6878', marginTop: 2 }}>{node.desc}</div>}
                          </div>
                        </div>
                      );
                    })}
                </div>

                <div className="w7-pers-group-hdr" style={{ marginBottom: 10 }}>
                  <span>◢ 有可移动存储的设备 ({removableDrives.length})</span>
                  <div className="w7-pers-group-line" />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {removableDrives.map((node) => {
                      const sel = selectedId === node.id;
                      return (
                        <div
                          key={node.id}
                          data-director-id="explorer.item"
                          data-director-subid={`explorer.item:${node.id}`}
                          className={`w7-exp-tile ${sel ? 'selected' : ''}`}
                          style={{ width: 242 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(node.id);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            handleOpenNode(node);
                          }}
                        >
                          <div style={{ flexShrink: 0 }}>{renderNodeIcon(node, 42)}</div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12, color: '#000' }}>{node.name}</div>
                            {node.usedPercent !== undefined && (
                              <div style={{ marginTop: 3, height: 11, background: '#E6E6E6', border: '1px solid #BCBCBC', borderRadius: 2, overflow: 'hidden' }}>
                                <div
                                  style={{
                                    width: `${node.usedPercent}%`,
                                    height: '100%',
                                    background: 'linear-gradient(180deg, #6CE3FF 0%, #26A0DA 50%, #1686BE 100%)',
                                  }}
                                />
                              </div>
                            )}
                            {node.desc && <div style={{ fontSize: 11, color: '#5A6878', marginTop: 2 }}>{node.desc}</div>}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
              );
            })() : nodes.length === 0 ? (
              <div style={{ color: '#6E7A88', textAlign: 'center', marginTop: 36 }}>
                {searchQuery.trim() ? '没有与搜索条件匹配的项。' : '此文件夹为空。'}
              </div>
            ) : viewMode === 'tiles' ? (
              /* Tiles View matching Screenshot 5 */
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                {nodes.map((node) => {
                  const sel = selectedId === node.id;
                  return (
                    <div
                      key={node.id}
                      data-director-id="explorer.item"
                      data-director-subid={`explorer.item:${node.id}`}
                      className={`w7-exp-tile ${sel ? 'selected' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(node.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleOpenNode(node);
                      }}
                    >
                      <div style={{ flexShrink: 0 }}>{renderNodeIcon(node, 40)}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, color: '#000', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {node.name}
                        </div>
                        <div style={{ fontSize: 11, color: '#667588' }}>
                          {node.fileType || (node.type === 'folder' ? '文件夹' : '文件')}
                        </div>
                        {node.size && <div style={{ fontSize: 11, color: '#667588' }}>{node.size}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Details View */
              <table className="w7-tm-table">
                <thead>
                  <tr>
                    <th>名称</th>
                    <th style={{ width: 110 }}>类型</th>
                    <th style={{ width: 84, textAlign: 'right' }}>大小</th>
                  </tr>
                </thead>
                <tbody>
                  {nodes.map((node) => (
                    <tr
                      key={node.id}
                      data-director-id="explorer.item"
                      data-director-subid={`explorer.item:${node.id}`}
                      className={selectedId === node.id ? 'selected' : ''}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(node.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleOpenNode(node);
                      }}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {renderNodeIcon(node, 16)}
                          <span>{node.name}</span>
                        </div>
                      </td>
                      <td>{node.fileType || (node.type === 'folder' ? '文件夹' : '文件')}</td>
                      <td style={{ textAlign: 'right' }}>{node.size || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Subtle Win7 Details Pane Footer */}
        <div
          style={{
            height: 30,
            padding: '0 12px',
            background: 'linear-gradient(180deg, #F4F8FD 0%, #E3EEF9 100%)',
            borderTop: '1px solid #C8D7E8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            color: '#1E395B',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {selectedNode ? renderNodeIcon(selectedNode, 18) : <MyComputerIcon size={18} />}
            <span>
              {selectedNode
                ? `${selectedNode.name}${selectedNode.size ? ` · ${selectedNode.size}` : ''}${selectedNode.desc ? ` · ${selectedNode.desc}` : ''}`
                : `${nodes.length} 个项目`}
            </span>
          </div>
          <span>Windows 7 旗舰版</span>
        </div>
      </div>
    </div>
  );
};
