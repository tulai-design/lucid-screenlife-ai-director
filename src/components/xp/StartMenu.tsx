import React, { useState } from 'react';
import { RiSearchLine } from '@remixicon/react';
import { AppId } from '../../types/os';
import {
  CalculatorIcon,
  CmdIcon,
  DisplayPropsIcon,
  IE6Icon,
  MinesweeperIcon,
  NotepadIcon,
  XpUserAvatar,
} from '../icons/XpIcons';
import { QQPenguinIcon } from '../icons/QQIcons';
import { MeituKanKanIcon, MeituXiuXiuIcon, QQMusicIcon, Safe360Icon, SoftMgr360Icon } from '../icons/App2010Icons';

interface StartMenuProps {
  username?: string;
  userAvatarUrl?: string;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onLogOff: () => void;
  onTurnOff: () => void;
  onClose: () => void;
}

export const StartMenu: React.FC<StartMenuProps> = ({
  username = 'Administrator',
  userAvatarUrl,
  onOpenApp,
  onLogOff,
  onTurnOff,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [showPowerFlyout, setShowPowerFlyout] = useState(false);

  const launch = (appId: AppId, payload?: Record<string, any>) => {
    onClose();
    onOpenApp(appId, payload);
  };

  const apps: Array<{ label: string; appId: AppId; icon: React.ReactNode; payload?: Record<string, any>; keywords: string }> = [
    { label: 'QQ2010', appId: 'qq-login', icon: <QQPenguinIcon size={26} />, keywords: 'qq 2010 腾讯 聊天' },
    { label: 'QQ音乐', appId: 'qq-music', icon: <QQMusicIcon size={26} />, keywords: 'qqmusic qq音乐 音乐 听歌 歌词' },
    { label: '360安全卫士', appId: '360-safe', icon: <Safe360Icon size={26} />, keywords: '360 安全卫士 体检 查杀木马 杀毒' },
    { label: '360软件管家', appId: '360-softmgr', icon: <SoftMgr360Icon size={26} />, keywords: '360 软件管家 装机 下载 卸载' },
    { label: '美图秀秀', appId: 'meitu-xiuxiu', icon: <MeituXiuXiuIcon size={26} />, keywords: 'meitu 美图秀秀 修图 滤镜 拼图' },
    { label: '美图看看', appId: 'meitu-kankan', icon: <MeituKanKanIcon size={26} />, keywords: 'meitu 美图看看 看图 相册' },
    { label: 'Internet Explorer', appId: 'ie6', icon: <IE6Icon size={26} />, keywords: 'ie 浏览器 上网 空间' },
    { label: '记事本', appId: 'notepad', icon: <NotepadIcon size={24} />, keywords: 'notepad 记事本 文本' },
    { label: '计算器', appId: 'calculator', icon: <CalculatorIcon size={24} />, keywords: 'calc 计算器' },
    { label: '扫雷', appId: 'minesweeper', icon: <MinesweeperIcon size={24} />, keywords: 'mine 扫雷 游戏' },
    { label: '命令提示符', appId: 'cmd', icon: <CmdIcon size={24} />, keywords: 'cmd 命令行 终端' },
    { label: '个性化', appId: 'display-props', icon: <DisplayPropsIcon size={24} />, keywords: 'wallpaper 壁纸 主题 个性化' },
    { label: '运行...', appId: 'run-dialog', icon: <CmdIcon size={24} />, keywords: 'run 运行' },
  ];

  const filtered = query.trim()
    ? apps.filter((a) => a.label.toLowerCase().includes(query.toLowerCase()) || a.keywords.includes(query.toLowerCase()))
    : apps;

  return (
    <div className="w7-start-menu" onMouseDown={(e) => e.stopPropagation()}>
      {/* Protruding Classic Windows 7 User Avatar */}
      <div className="w7-start-user-float">
        <div style={{ width: '100%', height: '100%', borderRadius: 3, overflow: 'hidden' }}>
          <XpUserAvatar size={46} src={userAvatarUrl} />
        </div>
      </div>

      {/* Left Crisp White Program Column */}
      <div className="w7-start-left">
        {filtered.map((item, idx) => (
          <React.Fragment key={item.label}>
            <div className="w7-start-item" onClick={() => launch(item.appId, item.payload)}>
              {item.icon}
              <span style={{ fontWeight: idx < 2 && !query ? 600 : 400 }}>{item.label}</span>
            </div>
            {idx === 1 && !query && <div className="w7-start-sep" />}
          </React.Fragment>
        ))}

        {filtered.length === 0 && (
          <div style={{ padding: 14, color: '#777', textAlign: 'center' }}>未找到匹配程序</div>
        )}

        {/* Windows 7 Instant Search Box */}
        <div className="w7-start-search-wrap">
          <div style={{ fontSize: 12, padding: '4px 7px 6px', color: '#222', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10 }}>▸</span> 所有程序
          </div>
          <div style={{ position: 'relative' }}>
            <input
              className="w7-start-search"
              placeholder="搜索程序和文件"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <span style={{ position: 'absolute', right: 7, top: 4, color: '#2C6CA8', pointerEvents: 'none', display: 'inline-flex' }}>
              <RiSearchLine size={14} />
            </span>
          </div>
        </div>
      </div>

      {/* Right Translucent Glass Places Column */}
      <div className="w7-start-right">
        <div className="w7-start-rlink" onClick={() => launch('my-computer', { initialPath: 'Administrator 的文档' })}>
          {username}
        </div>
        <div className="w7-start-rlink" onClick={() => launch('my-computer', { initialPath: 'Administrator 的文档' })}>
          文档
        </div>
        <div className="w7-start-rlink" onClick={() => launch('my-computer', { initialPath: '共享文档' })}>
          图片
        </div>
        <div className="w7-start-rlink" onClick={() => launch('my-computer', { initialPath: '软件与游戏 (D:)' })}>
          音乐
        </div>
        <div className="w7-start-rlink" onClick={() => launch('minesweeper')}>
          游戏
        </div>

        <div className="w7-start-rsep" />

        <div className="w7-start-rlink" onClick={() => launch('my-computer', { initialPath: '计算机' })}>
          计算机
        </div>
        <div className="w7-start-rlink" onClick={() => launch('display-props')}>
          控制面板
        </div>
        <div className="w7-start-rlink" onClick={() => launch('run-dialog')}>
          运行...
        </div>

        {/* Glossy Split Shut Down Button */}
        <div className="w7-shutdown-split" style={{ position: 'relative' }}>
          <button
            data-director-id="startmenu.shutdown"
            className="w7-glass-btn"
            style={{ flex: 1, borderRadius: '3px 0 0 3px' }}
            onClick={() => {
              onClose();
              onTurnOff();
            }}
          >
            关机
          </button>
          <button
            data-director-id="startmenu.shutdown.menu"
            className="w7-glass-btn"
            style={{ width: 22, padding: 0, borderRadius: '0 3px 3px 0' }}
            onClick={() => setShowPowerFlyout((v) => !v)}
          >
            ▸
          </button>

          {showPowerFlyout && (
            <div
              className="xp-context-menu"
              style={{ position: 'absolute', left: '100%', bottom: 0, minWidth: 128, whiteSpace: 'nowrap' }}
            >
              <div className="xp-context-item" style={{ whiteSpace: 'nowrap' }} onClick={() => { onClose(); onLogOff(); }}>
                注销(L)
              </div>
              <div className="xp-context-item" style={{ whiteSpace: 'nowrap' }} onClick={() => { onClose(); onTurnOff(); }}>
                重新启动(R)
              </div>
              <div className="xp-context-item" style={{ whiteSpace: 'nowrap' }} onClick={() => { onClose(); onLogOff(); }}>
                睡眠(S)
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
