import React, { useEffect, useMemo, useState } from 'react';
import type { XunleiTaskItem } from './Thunder5';

export interface Thunder5Config {
  autoStart: boolean;
  autoLogin: boolean;
  startMinimized: boolean;
  playFinishSound: boolean;
  shutdownAfterDone: boolean;
  showFloatWindow: boolean;
  floatOpacity: number;
  maxConcurrentTasks: number;
  defaultSaveDir: string;
  downloadMode: 'fast' | 'limit';
  maxDownKB: number;
  maxUpKB: number;
  globalMaxConn: number;
  supportDcdn: boolean;
  monitorClipboard: boolean;
  monitorIE: boolean;
  monitor360: boolean;
  monitorTheWorld: boolean;
  monitorExts: string;
  btDht: boolean;
  btTcpPort: number;
  btUdpPort: number;
  emuleEd2k: boolean;
  emuleKad: boolean;
  proxyMode: 'direct' | 'ie' | 'custom';
  proxyHost: string;
  proxyPort: string;
  tipFinish: boolean;
  tipVideoBalloon: boolean;
  tipSoftCheck: boolean;
  autoScanVirus: boolean;
  checkHosts: boolean;
  diskCacheMinMB: number;
  diskCacheMaxMB: number;
  halfOpenLimit: number;
}

export const DEFAULT_THUNDER5_CONFIG: Thunder5Config = {
  autoStart: false,
  autoLogin: false,
  startMinimized: false,
  playFinishSound: true,
  shutdownAfterDone: false,
  showFloatWindow: false,
  floatOpacity: 90,
  maxConcurrentTasks: 5,
  defaultSaveDir: 'D:\\TDDOWNLOAD\\',
  downloadMode: 'fast',
  maxDownKB: 200,
  maxUpKB: 30,
  globalMaxConn: 200,
  supportDcdn: true,
  monitorClipboard: true,
  monitorIE: true,
  monitor360: true,
  monitorTheWorld: false,
  monitorExts: '.EXE;.ZIP;.RAR;.ISO;.7Z;.MP3;.MP4;.RMVB;.MKV;.AVI;.WMV;.TORRENT;',
  btDht: true,
  btTcpPort: 15000,
  btUdpPort: 15001,
  emuleEd2k: true,
  emuleKad: true,
  proxyMode: 'direct',
  proxyHost: '',
  proxyPort: '8080',
  tipFinish: true,
  tipVideoBalloon: true,
  tipSoftCheck: true,
  autoScanVirus: false,
  checkHosts: true,
  diskCacheMinMB: 2,
  diskCacheMaxMB: 16,
  halfOpenLimit: 100,
};

export type Thunder5DialogState =
  | { type: 'new-task'; mode: 'normal' | 'bt' | 'batch' | 'magnet' }
  | { type: 'config'; section?: ConfigSectionId }
  | { type: 'props'; taskId: string }
  | { type: 'rename'; taskId: string }
  | { type: 'scheme' }
  | { type: 'md5'; taskId?: string }
  | { type: 'safe-check' }
  | { type: 'vip'; tab?: 'speed' | 'offline' | 'noad' | 'level' }
  | { type: 'login' }
  | { type: 'skin' }
  | { type: 'speed-limit' }
  | { type: 'about' }
  | { type: 'info'; title: string; message: string; icon?: 'info' | 'hint' | 'warn' | 'tip' };

export type ConfigSectionId =
  | 'normal'
  | 'task'
  | 'default'
  | 'conn'
  | 'monitor'
  | 'appearance'
  | 'bt'
  | 'emule'
  | 'proxy'
  | 'msg'
  | 'safe'
  | 'advance';

const CONFIG_SECTIONS: { id: ConfigSectionId; label: string }[] = [
  { id: 'normal', label: '常规设置' },
  { id: 'task', label: '任务管理' },
  { id: 'default', label: '任务默认属性' },
  { id: 'conn', label: '连接管理' },
  { id: 'monitor', label: '监视设置' },
  { id: 'appearance', label: '图形/外观设置' },
  { id: 'bt', label: 'BT设置' },
  { id: 'emule', label: 'eMule下载' },
  { id: 'proxy', label: '代理设置' },
  { id: 'msg', label: '消息提示' },
  { id: 'safe', label: '下载安全' },
  { id: 'advance', label: '高级设置' },
];

function computePseudoMd5(seed: string): string {
  let h1 = 0x6a09e667;
  let h2 = 0xbb67ae85;
  let h3 = 0x3c6ef372;
  let h4 = 0xa54ff53a;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 2246822519) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31), 3266489917) >>> 0;
    h4 = Math.imul(h4 ^ (c * 131), 668265263) >>> 0;
  }
  return [h1, h2, h3, h4].map((v) => v.toString(16).padStart(8, '0')).join('').toUpperCase();
}

const DialogShell: React.FC<{
  title: string;
  sizeClass?: 't5-dlg-lg' | 't5-dlg-md' | 't5-dlg-sm';
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, sizeClass = 't5-dlg-md', onClose, children }) => (
  <div className="t5-dlg-backdrop" onClick={onClose}>
    <div
      className={`t5-dlg ${sizeClass}`}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-label={title}
    >
      <div className="t5-dlg-title">{title}</div>
      <button type="button" className="t5-dlg-close" aria-label="关闭" onClick={onClose} />
      {children}
    </div>
  </div>
);

interface Thunder5DialogsProps {
  dialog: Thunder5DialogState;
  config: Thunder5Config;
  tasks: XunleiTaskItem[];
  onClose: () => void;
  onSaveConfig: (next: Thunder5Config) => void;
  onAddTask: (nameOrUrl: string, options?: { paused?: boolean; saveDir?: string }) => void;
  onRenameTask: (id: string, newName: string) => void;
  onLogin: (username: string) => void;
  onToast: (msg: string) => void;
}

export const Thunder5Dialogs: React.FC<Thunder5DialogsProps> = ({
  dialog,
  config,
  tasks,
  onClose,
  onSaveConfig,
  onAddTask,
  onRenameTask,
  onLogin,
  onToast,
}) => {
  if (dialog.type === 'new-task') {
    return (
      <NewTaskDialog
        initialMode={dialog.mode}
        defaultSaveDir={config.defaultSaveDir}
        onClose={onClose}
        onAddTask={onAddTask}
        onToast={onToast}
      />
    );
  }
  if (dialog.type === 'config') {
    return (
      <ConfigDialog
        initialSection={dialog.section ?? 'normal'}
        config={config}
        onClose={onClose}
        onSave={onSaveConfig}
      />
    );
  }
  if (dialog.type === 'props') {
    const task = tasks.find((t) => t.id === dialog.taskId);
    if (!task) return null;
    return (
      <TaskPropsDialog
        task={task}
        defaultSaveDir={config.defaultSaveDir}
        onClose={onClose}
        onRenameTask={onRenameTask}
      />
    );
  }
  if (dialog.type === 'rename') {
    const task = tasks.find((t) => t.id === dialog.taskId);
    if (!task) return null;
    return <RenameDialog task={task} onClose={onClose} onRenameTask={onRenameTask} />;
  }
  if (dialog.type === 'scheme') {
    return <SchemeDialog config={config} onClose={onClose} onSaveConfig={onSaveConfig} onToast={onToast} />;
  }
  if (dialog.type === 'md5') {
    return <Md5Dialog tasks={tasks} initialTaskId={dialog.taskId} onClose={onClose} />;
  }
  if (dialog.type === 'safe-check') {
    return <SafeCheckDialog config={config} onClose={onClose} />;
  }
  if (dialog.type === 'vip') {
    return <VipDialog initialTab={dialog.tab ?? 'speed'} onClose={onClose} onToast={onToast} />;
  }
  if (dialog.type === 'login') {
    return <LoginDialog onClose={onClose} onLogin={onLogin} />;
  }
  if (dialog.type === 'skin') {
    return (
      <DialogShell title="更换皮肤" sizeClass="t5-dlg-md" onClose={onClose}>
        <div className="t5-dlg-body">
          <div style={{ fontSize: 12, color: '#2b5384' }}>已安装皮肤（Skin2 目录）：</div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: 10,
              background: '#ffffff',
              border: '2px solid #4d8fd6',
              borderRadius: 3,
            }}
          >
            <div
              style={{
                width: 96,
                height: 60,
                borderRadius: 3,
                background: 'linear-gradient(180deg, #83b6f6 0%, #689de2 30%, #edf4ff 31%, #dbe9fb 100%)',
                border: '1px solid #3c78c2',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: 4,
                boxSizing: 'border-box',
                color: '#fff',
                fontSize: 10,
              }}
            >
              <span style={{ fontWeight: 700 }}>迅雷 5.9</span>
              <span style={{ color: '#2b5994', fontSize: 9 }}>default.tzs</span>
            </div>
            <div style={{ flex: 1, lineHeight: '20px' }}>
              <div style={{ fontWeight: 700, color: '#0e3c75' }}>经典蓝（当前使用）</div>
              <div style={{ fontSize: 11, color: '#5c789a' }}>名称：0 blue classics · 版本：5.9.13</div>
              <div style={{ fontSize: 11, color: '#5c789a' }}>作者：Thunder Networking Technologies</div>
            </div>
          </div>
          <div className="t5-dlg-actions">
            <button
              type="button"
              className="t5-dlg-btn"
              onClick={() => onToast('当前为离线模拟环境，无法连接皮肤中心获取新皮肤。')}
            >
              获取新皮肤...
            </button>
            <button type="button" className="t5-dlg-btn" onClick={onClose}>
              确定
            </button>
          </div>
        </div>
      </DialogShell>
    );
  }
  if (dialog.type === 'speed-limit') {
    return <SpeedLimitDialog config={config} onClose={onClose} onSaveConfig={onSaveConfig} />;
  }
  if (dialog.type === 'about') {
    return (
      <DialogShell title="关于迅雷" sizeClass="t5-dlg-md" onClose={onClose}>
        <div className="t5-dlg-banner-about" />
        <div className="t5-dlg-body" style={{ lineHeight: '20px', color: '#1b3554' }}>
          <div style={{ fontWeight: 700, fontSize: 13, color: '#0d3d78' }}>
            迅雷 5.9（Thunder 5.9.13.1128 正式版）
          </div>
          <div style={{ fontSize: 11, color: '#4c6a8e' }}>
            发布日期：2010 年 9 月 · 皮肤引擎：SkinEngine2 (default.tzs)
          </div>
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #c3d8f0',
              padding: '8px 10px',
              fontSize: 11,
              color: '#324e70',
              lineHeight: '18px',
            }}
          >
            <div>迅雷是一款基于多资源超线程技术的下载软件，采用 P2SP 架构为您整合 HTTP、FTP、BT 及 eMule 资源。</div>
            <div style={{ marginTop: 4 }}>官方网站：http://www.xunlei.com</div>
            <div>版权所有 © 2003-2010 深圳市迅雷网络技术有限公司。保留所有权利。</div>
          </div>
          <div className="t5-dlg-actions">
            <button type="button" className="t5-dlg-btn" onClick={onClose}>
              确定
            </button>
          </div>
        </div>
      </DialogShell>
    );
  }
  // info dialog
  const iconFile =
    dialog.icon === 'warn'
      ? 'dlg_warn.png'
      : dialog.icon === 'hint'
        ? 'dlg_hint.png'
        : dialog.icon === 'tip'
          ? 'dlg_tip.png'
          : 'dlg_info.png';
  return (
    <DialogShell title={dialog.title} sizeClass="t5-dlg-sm" onClose={onClose}>
      <div className="t5-dlg-body">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0' }}>
          <img src={`/thunder5/ui/${iconFile}`} alt="" width={42} height={42} />
          <div style={{ fontSize: 12, lineHeight: '20px', color: '#173252' }}>{dialog.message}</div>
        </div>
        <div className="t5-dlg-actions">
          <button type="button" className="t5-dlg-btn" onClick={onClose}>
            确定
          </button>
        </div>
      </div>
    </DialogShell>
  );
};

/* ---------- 1. New Task Dialog (Normal / BT / Batch / Magnet) ---------- */
const NewTaskDialog: React.FC<{
  initialMode: 'normal' | 'bt' | 'batch' | 'magnet';
  defaultSaveDir: string;
  onClose: () => void;
  onAddTask: (nameOrUrl: string, options?: { paused?: boolean; saveDir?: string }) => void;
  onToast: (msg: string) => void;
}> = ({ initialMode, defaultSaveDir, onClose, onAddTask, onToast }) => {
  const [mode, setMode] = useState(initialMode);
  const [url, setUrl] = useState(
    initialMode === 'batch'
      ? 'http://down.sandai.net/pack/file_(*).rar'
      : initialMode === 'magnet'
        ? 'magnet:?xt=urn:btih:4A9E8D7C6B5A4F3E2D1C0B9A8F7E6D5C&dn=Ubuntu_10.04.iso'
        : '',
  );
  const [saveDir, setSaveDir] = useState(defaultSaveDir);
  const [batchFrom, setBatchFrom] = useState(1);
  const [batchTo, setBatchTo] = useState(3);
  const [batchPad, setBatchPad] = useState(2);
  const [startMode, setStartMode] = useState<'now' | 'manual'>('now');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'bt') {
      const name = url.trim() || 'Avatar_2009_Extended_720p.torrent';
      onAddTask(name, { paused: startMode === 'manual', saveDir });
      onClose();
      return;
    }
    if (mode === 'batch') {
      const pattern = url.trim();
      if (!pattern.includes('(*)')) {
        onToast('批量任务地址请包含通配符 (*)，例如 file_(*).rar');
        return;
      }
      const count = Math.min(10, Math.max(1, batchTo - batchFrom + 1));
      for (let i = 0; i < count; i++) {
        const num = String(batchFrom + i).padStart(Math.max(1, Math.min(3, batchPad)), '0');
        onAddTask(pattern.replace('(*)', num), { paused: startMode === 'manual', saveDir });
      }
      onToast(`已成功添加 ${count} 个批量下载任务。`);
      onClose();
      return;
    }
    const trimmed = url.trim();
    if (!trimmed) return;
    onAddTask(trimmed, { paused: startMode === 'manual', saveDir });
    onClose();
  };

  return (
    <DialogShell title="建立新的下载任务" sizeClass="t5-dlg-md" onClose={onClose}>
      <div className="t5-dlg-tabs">
        {[
          { id: 'normal' as const, label: '普通任务' },
          { id: 'bt' as const, label: 'BT种子任务' },
          { id: 'batch' as const, label: '批量任务' },
          { id: 'magnet' as const, label: '磁力链接' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={`t5-dlg-tab ${mode === t.id ? 'active' : ''}`}
            onClick={() => setMode(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <form className="t5-dlg-body" onSubmit={handleSubmit}>
        <div className="t5-field-row">
          <label>{mode === 'bt' ? '种子文件：' : mode === 'magnet' ? '磁力链接：' : '网址 (URL)：'}</label>
          <input
            type="text"
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={
              mode === 'bt'
                ? '例如：D:\\Downloads\\movie.torrent'
                : mode === 'batch'
                  ? 'http://example.com/file_(*).zip'
                  : 'http://down.sandai.net/WinRAR_3.93.exe'
            }
          />
        </div>
        {mode === 'batch' && (
          <div className="t5-field-row">
            <label>通配符范围：</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
              <span>从</span>
              <input
                type="number"
                value={batchFrom}
                onChange={(e) => setBatchFrom(Number(e.target.value) || 1)}
                style={{ width: 52, flex: 'none' }}
              />
              <span>到</span>
              <input
                type="number"
                value={batchTo}
                onChange={(e) => setBatchTo(Number(e.target.value) || 1)}
                style={{ width: 52, flex: 'none' }}
              />
              <span>位数</span>
              <input
                type="number"
                min={1}
                max={3}
                value={batchPad}
                onChange={(e) => setBatchPad(Number(e.target.value) || 1)}
                style={{ width: 42, flex: 'none' }}
              />
            </div>
          </div>
        )}
        <div className="t5-field-row">
          <label>存储目录：</label>
          <input type="text" value={saveDir} onChange={(e) => setSaveDir(e.target.value)} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 116 }}>
          <button
            type="button"
            className="t5-mini-btn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onClick={() => setSaveDir('C:\\Users\\Administrator\\Desktop\\')}
          >
            <img src="/thunder5/ui/ico_desktop.png" alt="" width={12} height={12} />
            桌面
          </button>
          <button
            type="button"
            className="t5-mini-btn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onClick={() => setSaveDir('C:\\Users\\Administrator\\Documents\\')}
          >
            <img src="/thunder5/ui/ico_docs.png" alt="" width={12} height={12} />
            我的文档
          </button>
        </div>
        <div className="t5-field-row">
          <label>下载方式：</label>
          <div style={{ display: 'flex', gap: 16 }}>
            <label style={{ width: 'auto', textAlign: 'left', color: '#1b3554' }}>
              <input
                type="radio"
                checked={startMode === 'now'}
                onChange={() => setStartMode('now')}
              />{' '}
              立即下载
            </label>
            <label style={{ width: 'auto', textAlign: 'left', color: '#1b3554' }}>
              <input
                type="radio"
                checked={startMode === 'manual'}
                onChange={() => setStartMode('manual')}
              />{' '}
              手动下载
            </label>
          </div>
        </div>
        <div className="t5-safe-badge">
          <span className="t5-safe-ico" style={{ backgroundPosition: '-28px 0' }} />
          <span>URL 安全扫描已开启：未发现已知恶意挂马链接，可放心下载。</span>
        </div>
        <div className="t5-dlg-actions">
          <button type="submit" className="t5-dlg-btn" style={{ fontWeight: 700 }}>
            立即下载
          </button>
          <button type="button" className="t5-dlg-btn" onClick={onClose}>
            取消
          </button>
        </div>
      </form>
    </DialogShell>
  );
};

/* ---------- 2. Configuration Dialog (12 official ConfigPaneDll.xml sections) ---------- */
const ConfigDialog: React.FC<{
  initialSection: ConfigSectionId;
  config: Thunder5Config;
  onClose: () => void;
  onSave: (next: Thunder5Config) => void;
}> = ({ initialSection, config, onClose, onSave }) => {
  const [section, setSection] = useState<ConfigSectionId>(initialSection);
  const [draft, setDraft] = useState<Thunder5Config>(config);
  const set = <K extends keyof Thunder5Config>(k: K, v: Thunder5Config[K]) =>
    setDraft((prev) => ({ ...prev, [k]: v }));

  return (
    <DialogShell title="配置面板" sizeClass="t5-dlg-lg" onClose={onClose}>
      <div className="t5-dlg-body">
        <div className="t5-config-split">
          <div className="t5-config-tree">
            {CONFIG_SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`t5-config-node ${section === s.id ? 'active' : ''}`}
                onClick={() => setSection(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="t5-config-pane">
            {section === 'normal' && (
              <>
                <div className="t5-config-title">常规设置</div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.autoStart} onChange={(e) => set('autoStart', e.target.checked)} />
                  开机自动启动迅雷
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.autoLogin} onChange={(e) => set('autoLogin', e.target.checked)} />
                  启动时自动登录迅雷账号
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.startMinimized} onChange={(e) => set('startMinimized', e.target.checked)} />
                  启动后自动最小化到系统托盘
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.playFinishSound} onChange={(e) => set('playFinishSound', e.target.checked)} />
                  下载完成播放提示音
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.shutdownAfterDone} onChange={(e) => set('shutdownAfterDone', e.target.checked)} />
                  所有任务下载完成后自动关机
                </label>
              </>
            )}
            {section === 'task' && (
              <>
                <div className="t5-config-title">任务管理</div>
                <div className="t5-field-row">
                  <label>最大同时任务数：</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={draft.maxConcurrentTasks}
                    onChange={(e) => set('maxConcurrentTasks', Number(e.target.value) || 1)}
                  />
                </div>
                <div className="t5-field-row">
                  <label>下载模式：</label>
                  <select
                    value={draft.downloadMode}
                    onChange={(e) => set('downloadMode', e.target.value as 'fast' | 'limit')}
                  >
                    <option value="fast">高速下载模式（不限速）</option>
                    <option value="limit">自定义限速模式</option>
                  </select>
                </div>
                <div className="t5-field-row">
                  <label>最大下载速度：</label>
                  <input
                    type="number"
                    min={10}
                    value={draft.maxDownKB}
                    disabled={draft.downloadMode === 'fast'}
                    onChange={(e) => set('maxDownKB', Number(e.target.value) || 50)}
                  />
                  <span>KB/s</span>
                </div>
                <div className="t5-field-row">
                  <label>最大上传速度：</label>
                  <input
                    type="number"
                    min={5}
                    value={draft.maxUpKB}
                    onChange={(e) => set('maxUpKB', Number(e.target.value) || 10)}
                  />
                  <span>KB/s</span>
                </div>
              </>
            )}
            {section === 'default' && (
              <>
                <div className="t5-config-title">任务默认属性</div>
                <div className="t5-field-row">
                  <label>默认存储目录：</label>
                  <input
                    type="text"
                    value={draft.defaultSaveDir}
                    onChange={(e) => set('defaultSaveDir', e.target.value)}
                  />
                </div>
                <div style={{ fontSize: 11, color: '#5b7696', paddingLeft: 116 }}>
                  新建任务时将默认使用此目录保存文件，可在新建弹窗中随时切换。
                </div>
              </>
            )}
            {section === 'conn' && (
              <>
                <div className="t5-config-title">连接管理</div>
                <div className="t5-field-row">
                  <label>全局最大连接数：</label>
                  <input
                    type="number"
                    min={20}
                    max={1000}
                    value={draft.globalMaxConn}
                    onChange={(e) => set('globalMaxConn', Number(e.target.value) || 100)}
                  />
                </div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.supportDcdn} onChange={(e) => set('supportDcdn', e.target.checked)} />
                  启用 P2SP 协同下载加速
                </label>
              </>
            )}
            {section === 'monitor' && (
              <>
                <div className="t5-config-title">监视设置 / 多浏览器支持</div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.monitorClipboard} onChange={(e) => set('monitorClipboard', e.target.checked)} />
                  启动迅雷时监视剪贴板
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.monitorIE} onChange={(e) => set('monitorIE', e.target.checked)} />
                  监视 IE 浏览器
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.monitor360} onChange={(e) => set('monitor360', e.target.checked)} />
                  监视 360 浏览器
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.monitorTheWorld} onChange={(e) => set('monitorTheWorld', e.target.checked)} />
                  监视 世界之窗浏览器
                </label>
                <div className="t5-field-row">
                  <label>监视下载类型：</label>
                  <input
                    type="text"
                    value={draft.monitorExts}
                    onChange={(e) => set('monitorExts', e.target.value)}
                  />
                </div>
              </>
            )}
            {section === 'appearance' && (
              <>
                <div className="t5-config-title">图形 / 外观与悬浮窗设置</div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.showFloatWindow} onChange={(e) => set('showFloatWindow', e.target.checked)} />
                  显示桌面下载悬浮窗
                </label>
                <div className="t5-field-row">
                  <label>悬浮窗透明度：</label>
                  <input
                    type="range"
                    min={40}
                    max={100}
                    value={draft.floatOpacity}
                    onChange={(e) => set('floatOpacity', Number(e.target.value))}
                    style={{ flex: 1 }}
                  />
                  <span>{draft.floatOpacity}%</span>
                </div>
              </>
            )}
            {section === 'bt' && (
              <>
                <div className="t5-config-title">BT 下载设置</div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.btDht} onChange={(e) => set('btDht', e.target.checked)} />
                  允许连接 DHT 网络
                </label>
                <div className="t5-field-row">
                  <label>TCP 端口：</label>
                  <input type="number" value={draft.btTcpPort} onChange={(e) => set('btTcpPort', Number(e.target.value) || 15000)} />
                </div>
                <div className="t5-field-row">
                  <label>UDP 端口：</label>
                  <input type="number" value={draft.btUdpPort} onChange={(e) => set('btUdpPort', Number(e.target.value) || 15001)} />
                </div>
              </>
            )}
            {section === 'emule' && (
              <>
                <div className="t5-config-title">eMule 下载设置</div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.emuleEd2k} onChange={(e) => set('emuleEd2k', e.target.checked)} />
                  启动时自动连接 ED2K 网络
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.emuleKad} onChange={(e) => set('emuleKad', e.target.checked)} />
                  连接 KAD 网络
                </label>
              </>
            )}
            {section === 'proxy' && (
              <>
                <div className="t5-config-title">代理服务器设置</div>
                <div className="t5-field-row">
                  <label>连接方式：</label>
                  <select
                    value={draft.proxyMode}
                    onChange={(e) => set('proxyMode', e.target.value as 'direct' | 'ie' | 'custom')}
                  >
                    <option value="direct">不使用代理服务器（直接连接）</option>
                    <option value="ie">使用 IE 代理服务器</option>
                    <option value="custom">使用自定义代理服务器</option>
                  </select>
                </div>
                <div className="t5-field-row">
                  <label>代理地址：</label>
                  <input
                    type="text"
                    disabled={draft.proxyMode !== 'custom'}
                    value={draft.proxyHost}
                    onChange={(e) => set('proxyHost', e.target.value)}
                    placeholder="127.0.0.1"
                  />
                </div>
                <div className="t5-field-row">
                  <label>端口：</label>
                  <input
                    type="text"
                    disabled={draft.proxyMode !== 'custom'}
                    value={draft.proxyPort}
                    onChange={(e) => set('proxyPort', e.target.value)}
                  />
                </div>
              </>
            )}
            {section === 'msg' && (
              <>
                <div className="t5-config-title">消息提示</div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.tipFinish} onChange={(e) => set('tipFinish', e.target.checked)} />
                  任务下载完成时弹出提示气泡
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.tipVideoBalloon} onChange={(e) => set('tipVideoBalloon', e.target.checked)} />
                  下载视频时显示边下边播气泡提示
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.tipSoftCheck} onChange={(e) => set('tipSoftCheck', e.target.checked)} />
                  下载软件时显示软件安全检查提示
                </label>
              </>
            )}
            {section === 'safe' && (
              <>
                <div className="t5-config-title">下载安全</div>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.autoScanVirus} onChange={(e) => set('autoScanVirus', e.target.checked)} />
                  下载完成后自动调用本地杀毒软件查杀
                </label>
                <label className="t5-check-row">
                  <input type="checkbox" checked={draft.checkHosts} onChange={(e) => set('checkHosts', e.target.checked)} />
                  启用 Hosts 文件篡改检测提示
                </label>
              </>
            )}
            {section === 'advance' && (
              <>
                <div className="t5-config-title">高级设置（磁盘缓存与半开连接）</div>
                <div className="t5-field-row">
                  <label>最小缓存 (MB)：</label>
                  <input type="number" value={draft.diskCacheMinMB} onChange={(e) => set('diskCacheMinMB', Number(e.target.value) || 2)} />
                </div>
                <div className="t5-field-row">
                  <label>最大缓存 (MB)：</label>
                  <input type="number" value={draft.diskCacheMaxMB} onChange={(e) => set('diskCacheMaxMB', Number(e.target.value) || 16)} />
                </div>
                <div className="t5-field-row">
                  <label>TCP 半开连接数：</label>
                  <input type="number" value={draft.halfOpenLimit} onChange={(e) => set('halfOpenLimit', Number(e.target.value) || 100)} />
                </div>
              </>
            )}
          </div>
        </div>
        <div className="t5-dlg-actions">
          <button
            type="button"
            className="t5-dlg-btn"
            style={{ fontWeight: 700 }}
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            确定
          </button>
          <button type="button" className="t5-dlg-btn" onClick={onClose}>
            取消
          </button>
          <button type="button" className="t5-dlg-btn" onClick={() => onSave(draft)}>
            应用
          </button>
        </div>
      </div>
    </DialogShell>
  );
};

/* ---------- 3. Task Properties Dialog ---------- */
const TaskPropsDialog: React.FC<{
  task: XunleiTaskItem;
  defaultSaveDir: string;
  onClose: () => void;
  onRenameTask: (id: string, newName: string) => void;
}> = ({ task, defaultSaveDir, onClose, onRenameTask }) => {
  const [name, setName] = useState(task.name);
  const [comment, setComment] = useState('');
  const md5 = useMemo(() => computePseudoMd5(`${task.id}:${task.name}:${task.size}`), [task]);

  return (
    <DialogShell title="任务属性" sizeClass="t5-dlg-md" onClose={onClose}>
      <div className="t5-dlg-body">
        <div className="t5-field-row">
          <label>文件名：</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="t5-field-row">
          <label>文件大小：</label>
          <input type="text" readOnly value={task.size} />
        </div>
        <div className="t5-field-row">
          <label>保存目录：</label>
          <input type="text" readOnly value={defaultSaveDir} />
        </div>
        <div className="t5-field-row">
          <label>原始地址：</label>
          <input
            type="text"
            readOnly
            value={`http://down.sandai.net/thunder5/mirror/${encodeURIComponent(task.name)}`}
          />
        </div>
        <div className="t5-field-row">
          <label>MD5 校验值：</label>
          <input type="text" readOnly value={md5} />
        </div>
        <div className="t5-field-row">
          <label>任务注释：</label>
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="可选备注信息..."
          />
        </div>
        <div className="t5-dlg-actions">
          <button
            type="button"
            className="t5-dlg-btn"
            onClick={() => {
              if (name.trim() && name.trim() !== task.name) onRenameTask(task.id, name.trim());
              onClose();
            }}
          >
            确定
          </button>
          <button type="button" className="t5-dlg-btn" onClick={onClose}>
            取消
          </button>
        </div>
      </div>
    </DialogShell>
  );
};

/* ---------- 4. Rename Dialog ---------- */
const RenameDialog: React.FC<{
  task: XunleiTaskItem;
  onClose: () => void;
  onRenameTask: (id: string, newName: string) => void;
}> = ({ task, onClose, onRenameTask }) => {
  const [name, setName] = useState(task.name);
  return (
    <DialogShell title="重命名" sizeClass="t5-dlg-sm" onClose={onClose}>
      <form
        className="t5-dlg-body"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onRenameTask(task.id, name.trim());
          onClose();
        }}
      >
        <div className="t5-dlg-label">请输入新的文件名：</div>
        <input
          type="text"
          className="t5-dlg-input"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="t5-dlg-actions">
          <button type="submit" className="t5-dlg-btn">确定</button>
          <button type="button" className="t5-dlg-btn" onClick={onClose}>取消</button>
        </div>
      </form>
    </DialogShell>
  );
};

/* ---------- 5. Scheme / Scheduled Task Dialog ---------- */
const SchemeDialog: React.FC<{
  config: Thunder5Config;
  onClose: () => void;
  onSaveConfig: (next: Thunder5Config) => void;
  onToast: (msg: string) => void;
}> = ({ config, onClose, onSaveConfig, onToast }) => {
  const [shutdown, setShutdown] = useState(config.shutdownAfterDone);
  const [action, setAction] = useState<'shutdown' | 'pause' | 'start' | 'limit'>('shutdown');
  const [time, setTime] = useState('23:30');
  const [trigger, setTrigger] = useState<'all-done' | 'at-time'>('all-done');

  return (
    <DialogShell title="计划任务管理" sizeClass="t5-dlg-md" onClose={onClose}>
      <div className="t5-dlg-banner-scheme">计划任务管理</div>
      <div className="t5-dlg-body">
        <div className="t5-field-row">
          <label>触发条件：</label>
          <select value={trigger} onChange={(e) => setTrigger(e.target.value as 'all-done' | 'at-time')}>
            <option value="all-done">所有任务下载完成后</option>
            <option value="at-time">在指定时间</option>
          </select>
        </div>
        {trigger === 'at-time' && (
          <div className="t5-field-row">
            <label>执行时间：</label>
            <input type="text" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        )}
        <div className="t5-field-row">
          <label>执行操作：</label>
          <select value={action} onChange={(e) => setAction(e.target.value as 'shutdown' | 'pause' | 'start' | 'limit')}>
            <option value="shutdown">关闭计算机</option>
            <option value="pause">暂停全部任务</option>
            <option value="start">开始全部任务</option>
            <option value="limit">开启自定义限速</option>
          </select>
        </div>
        <label className="t5-check-row" style={{ paddingLeft: 116 }}>
          <input type="checkbox" checked={shutdown} onChange={(e) => setShutdown(e.target.checked)} />
          立即启用「下载完成后关机」
        </label>
        <div className="t5-dlg-actions">
          <button
            type="button"
            className="t5-dlg-btn"
            style={{ fontWeight: 700 }}
            onClick={() => {
              onSaveConfig({ ...config, shutdownAfterDone: shutdown || (trigger === 'all-done' && action === 'shutdown') });
              onToast('计划任务已保存生效。');
              onClose();
            }}
          >
            确定计划
          </button>
          <button
            type="button"
            className="t5-dlg-btn"
            onClick={() => {
              onSaveConfig({ ...config, shutdownAfterDone: false });
              onToast('已取消计划任务。');
              onClose();
            }}
          >
            取消计划
          </button>
        </div>
      </div>
    </DialogShell>
  );
};

/* ---------- 6. MD5 Verify Dialog ---------- */
const Md5Dialog: React.FC<{
  tasks: XunleiTaskItem[];
  initialTaskId?: string;
  onClose: () => void;
}> = ({ tasks, initialTaskId, onClose }) => {
  const [selectedId, setSelectedId] = useState(initialTaskId || tasks[0]?.id || '');
  const [expected, setExpected] = useState('');
  const task = tasks.find((t) => t.id === selectedId);
  const actual = useMemo(
    () => (task ? computePseudoMd5(`${task.id}:${task.name}:${task.size}`) : ''),
    [task],
  );
  const matched = expected.trim() ? expected.trim().toUpperCase() === actual : null;

  return (
    <DialogShell title="MD5 查看器" sizeClass="t5-dlg-md" onClose={onClose}>
      <div className="t5-dlg-body">
        <div style={{ fontSize: 11, color: '#45648a', lineHeight: '17px' }}>
          MD5 查看器可以为任何文件生成一个独一无二的“数字指纹”，用于验证下载文件的完整性，防挂马或文件损坏。
        </div>
        <div className="t5-field-row">
          <label>选择任务文件：</label>
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="t5-field-row">
          <label>当前文件 MD5：</label>
          <input type="text" readOnly value={actual || '请选择一个文件'} style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }} />
        </div>
        <div className="t5-field-row">
          <label>官方对比 MD5：</label>
          <input
            type="text"
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            placeholder="粘贴官方提供的 32 位 MD5 值..."
            style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }}
          />
        </div>
        {matched !== null && (
          <div
            style={{
              padding: '6px 10px',
              borderRadius: 2,
              fontSize: 12,
              fontWeight: 700,
              background: matched ? '#e8f7ed' : '#fdecec',
              border: `1px solid ${matched ? '#78c291' : '#e08e8b'}`,
              color: matched ? '#1b6e37' : '#a82420',
            }}
          >
            {matched ? '✓ 校验通过！MD5 值完全一致，文件完整安全。' : '✕ 校验不一致！请核对官方 MD5 或重新下载。'}
          </div>
        )}
        <div className="t5-dlg-actions">
          <button type="button" className="t5-dlg-btn" onClick={onClose}>关闭</button>
        </div>
      </div>
    </DialogShell>
  );
};

/* ---------- 7. Safe Check Dialog ---------- */
const SafeCheckDialog: React.FC<{ config: Thunder5Config; onClose: () => void }> = ({ config, onClose }) => {
  const [step, setStep] = useState(0);
  const items = [
    '系统 Hosts 文件完整性检测',
    '迅雷核心组件数字签名校验',
    `默认存储目录 (${config.defaultSaveDir}) 可写性检测`,
    'IE / 360 浏览器下载关联状态',
    `TCP/IP 半开连接数 (${config.halfOpenLimit})`,
  ];

  useEffect(() => {
    if (step >= items.length) return;
    const t = window.setTimeout(() => setStep((s) => s + 1), 320);
    return () => window.clearTimeout(t);
  }, [step, items.length]);

  return (
    <DialogShell title="下载环境安全检查" sizeClass="t5-dlg-md" onClose={onClose}>
      <div className="t5-dlg-body">
        <div style={{ fontSize: 12, color: '#1b4375', fontWeight: 700 }}>
          {step >= items.length ? '✓ 检查完成：您的下载环境健康安全！' : '正在检查您的下载环境...'}
        </div>
        <div style={{ background: '#ffffff', border: '1px solid #c3d8f0', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {items.map((label, i) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span>{label}</span>
              <span style={{ color: i < step ? '#1f7a3d' : i === step ? '#c67605' : '#8aa0b8', fontWeight: i < step ? 700 : 400 }}>
                {i < step ? '正常' : i === step ? '检测中...' : '等待中'}
              </span>
            </div>
          ))}
        </div>
        <div className="t5-dlg-actions">
          <button type="button" className="t5-dlg-btn" onClick={() => setStep(0)}>重新检查</button>
          <button type="button" className="t5-dlg-btn" onClick={onClose}>关闭</button>
        </div>
      </div>
    </DialogShell>
  );
};

/* ---------- 8. VIP Dialog ---------- */
const VipDialog: React.FC<{
  initialTab: 'speed' | 'offline' | 'noad' | 'level';
  onClose: () => void;
  onToast: (msg: string) => void;
}> = ({ initialTab, onClose, onToast }) => {
  const [tab, setTab] = useState(initialTab);
  return (
    <DialogShell title="迅雷会员中心" sizeClass="t5-dlg-md" onClose={onClose}>
      <div className="t5-dlg-banner-vip">
        <img src="/thunder5/ui/vip_crown.png" alt="" width={36} height={28} />
      </div>
      <div className="t5-dlg-tabs">
        {[
          { id: 'speed' as const, label: '高速通道' },
          { id: 'offline' as const, label: '离线下载' },
          { id: 'noad' as const, label: '去广告特权' },
          { id: 'level' as const, label: '会员成长' },
        ].map((t) => (
          <button key={t.id} type="button" className={`t5-dlg-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="t5-dlg-body" style={{ lineHeight: '20px' }}>
        {tab === 'speed' && (
          <div>
            <strong>高速通道加速：</strong>通过迅雷专属 CDN 加速服务器，突破冷门资源与宽带互联瓶颈，下载速度最高提升 3-5 倍。
          </div>
        )}
        {tab === 'offline' && (
          <div>
            <strong>离线下载空间：</strong>会员专享 100GB 云端离线空间，由迅雷服务器代您下载冷门 HTTP/BT 资源，再高速取回本地。
          </div>
        )}
        {tab === 'noad' && (
          <div>
            <strong>屏蔽广告特权：</strong>一键隐藏主界面横幅、弹窗及资讯推荐，享受清爽纯净的极速下载体验。
          </div>
        )}
        {tab === 'level' && (
          <div>
            <strong>会员等级成长：</strong>VIP1–VIP6 每日最高成长 +15 点，开通年费会员立即点亮红色年费皇冠图标。
          </div>
        )}
        <div className="t5-dlg-actions">
          <button
            type="button"
            className="t5-dlg-btn"
            style={{ fontWeight: 700, color: '#b52b1d' }}
            onClick={() => onToast('当前为本地离线模拟环境，无法跳转支付页面。')}
          >
            立即开通 / 续费
          </button>
          <button type="button" className="t5-dlg-btn" onClick={onClose}>关闭</button>
        </div>
      </div>
    </DialogShell>
  );
};

/* ---------- 9. Login Dialog ---------- */
const LoginDialog: React.FC<{
  onClose: () => void;
  onLogin: (username: string) => void;
}> = ({ onClose, onLogin }) => {
  const [account, setAccount] = useState('leiyou2010@xunlei.com');
  const [password, setPassword] = useState('••••••••');

  return (
    <DialogShell title="登录迅雷账号" sizeClass="t5-dlg-sm" onClose={onClose}>
      <form
        className="t5-dlg-body"
        onSubmit={(e) => {
          e.preventDefault();
          onLogin(account.trim() || '雷友2010');
          onClose();
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <img src="/thunder5/ui/default_avatar.png" alt="" width={44} height={44} style={{ border: '1px solid #8eb5e0' }} />
          <div style={{ fontSize: 11, color: '#3b5f8c', lineHeight: '16px' }}>
            登录迅雷账号，累计在线升级加速，同步您的下载收藏与离线空间。
          </div>
        </div>
        <div className="t5-field-row">
          <label style={{ width: 64 }}>迅雷账号：</label>
          <input type="text" value={account} onChange={(e) => setAccount(e.target.value)} />
        </div>
        <div className="t5-field-row">
          <label style={{ width: 64 }}>登录密码：</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="t5-dlg-actions" style={{ alignItems: 'center' }}>
          <button type="submit" className="t5-btn-login-sprite" aria-label="登录" title="登录" />
          <button type="button" className="t5-dlg-btn" onClick={onClose}>取消</button>
        </div>
      </form>
    </DialogShell>
  );
};

/* ---------- 10. Speed Limit Dialog ---------- */
const SpeedLimitDialog: React.FC<{
  config: Thunder5Config;
  onClose: () => void;
  onSaveConfig: (next: Thunder5Config) => void;
}> = ({ config, onClose, onSaveConfig }) => {
  const [mode, setMode] = useState(config.downloadMode);
  const [down, setDown] = useState(config.maxDownKB);
  const [up, setUp] = useState(config.maxUpKB);

  return (
    <DialogShell title="下载模式与限速设置" sizeClass="t5-dlg-sm" onClose={onClose}>
      <div className="t5-dlg-body">
        <label className="t5-check-row">
          <input type="radio" checked={mode === 'fast'} onChange={() => setMode('fast')} />
          高速下载模式（不限制下载速度）
        </label>
        <label className="t5-check-row">
          <input type="radio" checked={mode === 'limit'} onChange={() => setMode('limit')} />
          自定义限速模式（上网/游戏更流畅）
        </label>
        <div className="t5-field-row">
          <label style={{ width: 92 }}>最大下载(KB/s)：</label>
          <input type="number" disabled={mode === 'fast'} value={down} onChange={(e) => setDown(Number(e.target.value) || 50)} />
        </div>
        <div className="t5-field-row">
          <label style={{ width: 92 }}>最大上传(KB/s)：</label>
          <input type="number" value={up} onChange={(e) => setUp(Number(e.target.value) || 10)} />
        </div>
        <div className="t5-dlg-actions">
          <button
            type="button"
            className="t5-dlg-btn"
            onClick={() => {
              onSaveConfig({ ...config, downloadMode: mode, maxDownKB: down, maxUpKB: up });
              onClose();
            }}
          >
            确定
          </button>
          <button type="button" className="t5-dlg-btn" onClick={onClose}>取消</button>
        </div>
      </div>
    </DialogShell>
  );
};
