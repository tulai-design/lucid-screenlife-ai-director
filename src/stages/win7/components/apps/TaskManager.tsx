import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppId, BsodConfig, SystemDialogRequest, WindowInstance } from '../../types/os';
import { renderAppIcon } from '../xp/XpWindow';

export interface CustomTaskProcess {
  id: string;
  pid: number;
  name: string;
  user: string;
  cpu: number;
  memKb: number;
  desc: string;
}

interface TaskManagerProps {
  initialTab?: 'apps' | 'procs' | 'services' | 'perf' | 'net' | 'users';
  switchToProcsSignal?: number;
  customProcesses?: CustomTaskProcess[];
  onKillCustomProcess?: (id: string) => void;
  windows: WindowInstance[];
  qqLoggedIn: boolean;
  onFocusWindow: (id: string) => void;
  onCloseWindow: (id: string) => void;
  onKillAppId: (appId: AppId) => void;
  onKillQQ: () => void;
  onOpenRun: () => void;
  onShowDialog?: (dialog: Omit<SystemDialogRequest, 'id'>) => void;
  onTriggerBsod?: (cfg?: BsodConfig) => void;
}

interface ProcEntry {
  customId?: string;
  pid: number;
  name: string;
  user: string;
  cpu: number;
  memKb: number;
  desc: string;
  critical?: boolean;
  killTarget?: { type: 'qq' } | { type: 'app'; appId: AppId } | { type: 'custom'; id: string };
}

export const TaskManager: React.FC<TaskManagerProps> = ({
  initialTab = 'apps',
  switchToProcsSignal = 0,
  customProcesses = [],
  onKillCustomProcess,
  windows,
  qqLoggedIn,
  onFocusWindow,
  onCloseWindow,
  onKillAppId,
  onKillQQ,
  onOpenRun,
  onShowDialog,
  onTriggerBsod,
}) => {
  const [tab, setTab] = useState<'apps' | 'procs' | 'services' | 'perf' | 'net' | 'users'>(initialTab);
  useEffect(() => {
    if (switchToProcsSignal > 0) setTab('procs');
  }, [switchToProcsSignal]);
  const [selectedWinId, setSelectedWinId] = useState<string | null>(null);
  const [selectedPid, setSelectedPid] = useState<number | null>(null);
  const [selectedSvc, setSelectedSvc] = useState<string | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>(() =>
    Array.from({ length: 60 }, () => Math.round(6 + Math.random() * 14))
  );
  const [memHistory, setMemHistory] = useState<number[]>(() =>
    Array.from({ length: 60 }, () => 36 + Math.round(Math.random() * 4))
  );
  const [uptimeSec, setUptimeSec] = useState(1428);

  const cpuCanvasRef = useRef<HTMLCanvasElement>(null);
  const memCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const baseLoad = Math.min(72, 5 + windows.length * 4 + (qqLoggedIn ? 5 : 0));
      const nextCpu = Math.max(2, Math.min(96, Math.round(baseLoad + (Math.random() - 0.45) * 14)));
      const nextMem = Math.max(24, Math.min(86, 32 + windows.length * 3 + (qqLoggedIn ? 6 : 0)));
      setCpuHistory((prev) => [...prev.slice(1), nextCpu]);
      setMemHistory((prev) => [...prev.slice(1), nextMem]);
      setUptimeSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [windows.length, qqLoggedIn]);

  const currentCpu = cpuHistory[cpuHistory.length - 1] || 8;
  const currentMem = memHistory[memHistory.length - 1] || 38;

  // Draw classic Windows 7 green-on-black oscilloscope graphs
  useEffect(() => {
    if (tab !== 'perf' && tab !== 'net') return;
    const drawGraph = (canvas: HTMLCanvasElement | null, data: number[], stroke: string) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      // Green grid lines
      ctx.strokeStyle = '#004E00';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 12) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
        ctx.stroke();
      }

      // Data trace
      ctx.beginPath();
      data.forEach((val, idx) => {
        const px = (idx / (data.length - 1)) * w;
        const py = h - (val / 100) * (h - 4) - 2;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    };
    drawGraph(cpuCanvasRef.current, cpuHistory, '#00FF00');
    drawGraph(memCanvasRef.current, memHistory, '#00FF00');
  }, [tab, cpuHistory, memHistory]);

  const processes = useMemo<ProcEntry[]>(() => {
    const list: ProcEntry[] = [
      { pid: 4, name: 'System', user: 'SYSTEM', cpu: 0, memKb: 288, desc: 'NT Kernel & System', critical: true },
      { pid: 412, name: 'csrss.exe', user: 'SYSTEM', cpu: 0, memKb: 3824, desc: '客户端服务器运行时进程', critical: true },
      { pid: 628, name: 'svchost.exe', user: 'SYSTEM', cpu: 1, memKb: 24580, desc: 'Windows 服务主进程' },
      { pid: 1024, name: 'dwm.exe', user: 'Administrator', cpu: Math.max(1, Math.round(currentCpu * 0.18)), memKb: 42160, desc: '桌面窗口管理器 (Aero)' },
      { pid: 1188, name: 'explorer.exe', user: 'Administrator', cpu: Math.max(1, Math.round(currentCpu * 0.14)), memKb: 51420, desc: 'Windows 资源管理器' },
      { pid: 2408, name: 'taskmgr.exe', user: 'Administrator', cpu: 1, memKb: 11240, desc: 'Windows 任务管理器', killTarget: { type: 'app', appId: 'task-manager' } },
    ];

    const hasQQ = qqLoggedIn || windows.some((w) => w.appId.startsWith('qq-'));
    if (hasQQ) {
      list.push({
        pid: 3120,
        name: 'QQ.exe',
        user: 'Administrator',
        cpu: Math.max(2, Math.round(currentCpu * 0.28)),
        memKb: 68420,
        desc: '腾讯 QQ2010',
        killTarget: { type: 'qq' },
      });
      list.push({
        pid: 3156,
        name: 'TXPlatform.exe',
        user: 'Administrator',
        cpu: 0,
        memKb: 12640,
        desc: 'Tencent QQ Platform',
        killTarget: { type: 'qq' },
      });
    }

    const appProcMap: Partial<Record<AppId, { pid: number; name: string; memKb: number; desc: string }>> = {
      ie6: { pid: 3412, name: 'iexplore.exe', memKb: 58320, desc: 'Internet Explorer' },
      notepad: { pid: 3604, name: 'notepad.exe', memKb: 6420, desc: '记事本' },
      calculator: { pid: 3720, name: 'calc.exe', memKb: 7850, desc: 'Windows 计算器' },
      minesweeper: { pid: 3816, name: 'Minesweeper.exe', memKb: 22480, desc: '扫雷' },
      cmd: { pid: 3908, name: 'cmd.exe', memKb: 3120, desc: 'Windows 命令处理程序' },
    };

    const seen = new Set<AppId>();
    for (const w of windows) {
      if (seen.has(w.appId)) continue;
      const meta = appProcMap[w.appId];
      if (meta) {
        seen.add(w.appId);
        list.push({
          pid: meta.pid,
          name: meta.name,
          user: 'Administrator',
          cpu: Math.round(currentCpu * 0.1),
          memKb: meta.memKb,
          desc: meta.desc,
          killTarget: { type: 'app', appId: w.appId },
        });
      }
    }

    for (const cp of customProcesses) {
      list.push({
        customId: cp.id,
        pid: cp.pid,
        name: cp.name,
        user: cp.user,
        cpu: cp.cpu,
        memKb: cp.memKb,
        desc: cp.desc,
        killTarget: { type: 'custom', id: cp.id },
      });
    }

    list.push({
      pid: 0,
      name: 'System Idle Process',
      user: 'SYSTEM',
      cpu: Math.max(0, 100 - currentCpu),
      memKb: 24,
      desc: '系统空闲进程',
    });

    return list;
  }, [windows, qqLoggedIn, currentCpu, customProcesses]);

  const formatUptime = (sec: number) => {
    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `0:${h}:${m}:${s}`;
  };

  const handleEndProcess = () => {
    const proc = processes.find((p) => p.pid === selectedPid);
    if (!proc) return;
    if (proc.critical) {
      onShowDialog?.({
        title: 'Windows 任务管理器',
        icon: 'warning',
        heading: `您希望结束关键系统进程 ${proc.name} 吗？`,
        message: '如果结束此关键系统进程，Windows 将立即停止响应并触发系统蓝屏，所有未保存的数据都将丢失。',
        buttons: [
          {
            label: '结束进程',
            onClick: () =>
              onTriggerBsod?.({
                stopName: 'CRITICAL_PROCESS_DIED',
                stopCode: '0x000000F4 (0x00000003, 0x85A2B4C0, 0x85A2B62C, 0x82A51D80)',
                driver: proc.name,
              }),
          },
          { label: '取消', primary: true },
        ],
      });
      return;
    }
    if (!proc.killTarget) return;
    if (proc.killTarget.type === 'qq') onKillQQ();
    else if (proc.killTarget.type === 'custom') onKillCustomProcess?.(proc.killTarget.id);
    else onKillAppId(proc.killTarget.appId);
    setSelectedPid(null);
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: '#F0F0F0', fontSize: 12 }}>
      {/* Classic Win7 Menu Bar */}
      <div className="xp-menubar" style={{ background: '#F5F6F7', borderBottom: '1px solid #D9D9D9' }}>
        <div className="xp-menu-item" onClick={onOpenRun}>文件(F)</div>
        <div className="xp-menu-item">选项(O)</div>
        <div className="xp-menu-item">查看(V)</div>
        <div className="xp-menu-item">帮助(H)</div>
      </div>

      {/* Classic Win7 Tabs (matching Screenshot 4) */}
      <div className="w7-prop-tabs" style={{ padding: '8px 10px 0 10px' }}>
        {(
          [
            ['apps', '应用程序'],
            ['procs', '进程'],
            ['services', '服务'],
            ['perf', '性能'],
            ['net', '联网'],
            ['users', '用户'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-director-id="taskmgr.tab"
            data-director-subid={`taskmgr.tab:${id}`}
            className={`w7-prop-tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="w7-prop-panel" style={{ margin: '0 10px 8px 10px', padding: 10 }}>
        {tab === 'apps' && (
          <>
            <div className="w7-tm-table-wrap" style={{ borderColor: '#828790' }}>
              <table className="w7-tm-table">
                <thead>
                  <tr>
                    <th style={{ width: '72%' }}>任务</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {windows.map((w) => (
                    <tr
                      key={w.id}
                      className={selectedWinId === w.id ? 'selected' : ''}
                      onClick={() => setSelectedWinId(w.id)}
                      onDoubleClick={() => onFocusWindow(w.id)}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {renderAppIcon(w.icon, 16, false)}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.title}</span>
                        </div>
                      </td>
                      <td>运行中</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button
                type="button"
                className="xp-btn"
                disabled={!selectedWinId}
                onClick={() => {
                  if (!selectedWinId) return;
                  onCloseWindow(selectedWinId);
                  setSelectedWinId(null);
                }}
              >
                结束任务
              </button>
              <button
                type="button"
                className="xp-btn"
                disabled={!selectedWinId}
                onClick={() => selectedWinId && onFocusWindow(selectedWinId)}
              >
                切换至
              </button>
              <button type="button" className="xp-btn" onClick={onOpenRun}>
                新任务...
              </button>
            </div>
          </>
        )}

        {tab === 'procs' && (
          <>
            <div className="w7-tm-table-wrap" style={{ borderColor: '#828790' }}>
              <table className="w7-tm-table">
                <thead>
                  <tr>
                    <th>映像名称</th>
                    <th style={{ width: 52, textAlign: 'right' }}>CPU</th>
                    <th style={{ width: 78, textAlign: 'right' }}>内存</th>
                    <th>描述</th>
                  </tr>
                </thead>
                <tbody>
                  {processes.map((p) => (
                    <tr
                      key={p.customId ? `custom:${p.customId}` : p.pid}
                      data-director-id="taskmgr.row"
                      data-director-subid={`taskmgr.row:${p.customId || p.name}`}
                      className={selectedPid === p.pid ? 'selected' : ''}
                      onClick={() => setSelectedPid(p.pid)}
                    >
                      <td>{p.name}</td>
                      <td style={{ textAlign: 'right' }}>{String(p.cpu).padStart(2, '0')}</td>
                      <td style={{ textAlign: 'right' }}>{p.memKb.toLocaleString()} K</td>
                      <td style={{ color: '#444' }}>{p.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
              <button
                type="button"
                data-director-id="taskmgr.end"
                className="xp-btn"
                disabled={!processes.find((p) => p.pid === selectedPid && (p.killTarget || p.critical))}
                onClick={handleEndProcess}
              >
                结束进程
              </button>
            </div>
          </>
        )}

        {tab === 'services' && (
          <div className="w7-tm-table-wrap" style={{ borderColor: '#828790' }}>
            <table className="w7-tm-table">
              <thead>
                <tr>
                  <th>名称</th>
                  <th style={{ width: 56 }}>PID</th>
                  <th>描述</th>
                  <th style={{ width: 72 }}>状态</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { name: 'UxSms', pid: 1024, desc: 'Desktop Window Manager Session Manager', status: '正在运行' },
                  { name: 'Themes', pid: 628, desc: 'Themes (Aero 主题服务)', status: '正在运行' },
                  { name: 'AudioSrv', pid: 628, desc: 'Windows Audio', status: '正在运行' },
                  { name: 'Dhcp', pid: 628, desc: 'DHCP Client', status: '正在运行' },
                  { name: 'Dnscache', pid: 628, desc: 'DNS Client', status: '正在运行' },
                  { name: 'EventLog', pid: 628, desc: 'Windows Event Log', status: '正在运行' },
                  { name: 'Spooler', pid: 1104, desc: 'Print Spooler', status: '正在运行' },
                  { name: 'wuauserv', pid: null, desc: 'Windows Update', status: '已停止' },
                ].map((svc) => (
                  <tr
                    key={svc.name}
                    className={selectedSvc === svc.name ? 'selected' : ''}
                    onClick={() => setSelectedSvc(svc.name)}
                  >
                    <td>{svc.name}</td>
                    <td>{svc.pid ?? ''}</td>
                    <td style={{ color: '#444' }}>{svc.desc}</td>
                    <td>{svc.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'perf' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              {/* CPU LED Meter */}
              <div className="w7-tm-meter-box">
                <div className="w7-tm-group-label">CPU 使用率</div>
                <div className="w7-tm-led-bar">
                  <div className="w7-tm-led-fill" style={{ height: `${currentCpu}%` }} />
                </div>
                <div className="w7-tm-led-val">{currentCpu}%</div>
              </div>
              {/* CPU History Graph */}
              <div className="w7-tm-graph-box">
                <div className="w7-tm-group-label">CPU 使用率历史记录</div>
                <canvas ref={cpuCanvasRef} width={285} height={78} style={{ width: '100%', height: 78, display: 'block', border: '1px inset #888' }} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              {/* Memory LED Meter */}
              <div className="w7-tm-meter-box">
                <div className="w7-tm-group-label">内存</div>
                <div className="w7-tm-led-bar">
                  <div className="w7-tm-led-fill" style={{ height: `${currentMem}%` }} />
                </div>
                <div className="w7-tm-led-val">{(currentMem * 0.02048).toFixed(2)} GB</div>
              </div>
              {/* Memory History Graph */}
              <div className="w7-tm-graph-box">
                <div className="w7-tm-group-label">物理内存使用历史记录</div>
                <canvas ref={memCanvasRef} width={285} height={78} style={{ width: '100%', height: 78, display: 'block', border: '1px inset #888' }} />
              </div>
            </div>

            {/* Classic Win7 System Stats Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11, color: '#222', marginTop: 2 }}>
              <div className="w7-tm-stat-card">
                <div className="w7-tm-group-label">物理内存 (MB)</div>
                <div className="w7-tm-kv"><span>总数</span><b>2048</b></div>
                <div className="w7-tm-kv"><span>已缓存</span><b>684</b></div>
                <div className="w7-tm-kv"><span>可用</span><b>{Math.round(2048 * (1 - currentMem / 100))}</b></div>
              </div>
              <div className="w7-tm-stat-card">
                <div className="w7-tm-group-label">系统</div>
                <div className="w7-tm-kv"><span>句柄数</span><b>{9820 + windows.length * 140}</b></div>
                <div className="w7-tm-kv"><span>线程数</span><b>{412 + windows.length * 12}</b></div>
                <div className="w7-tm-kv"><span>进程数</span><b>{processes.length}</b></div>
                <div className="w7-tm-kv"><span>运行时间</span><b>{formatUptime(uptimeSec)}</b></div>
              </div>
            </div>
          </div>
        )}

        {tab === 'net' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
            <div className="w7-tm-graph-box" style={{ flex: 'none' }}>
              <div className="w7-tm-group-label">本地连接 (Realtek PCIe GBE Family Controller)</div>
              <canvas ref={cpuCanvasRef} width={370} height={100} style={{ width: '100%', height: 100, display: 'block', border: '1px inset #888' }} />
            </div>
            <div className="w7-tm-table-wrap">
              <table className="w7-tm-table">
                <thead>
                  <tr>
                    <th>适配器名称</th>
                    <th>网络使用率</th>
                    <th>链接速度</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="selected">
                    <td>本地连接</td>
                    <td>{(currentCpu * 0.04).toFixed(2)}%</td>
                    <td>100 Mbps</td>
                    <td>已连接</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="w7-tm-table-wrap">
            <table className="w7-tm-table">
              <thead>
                <tr>
                  <th>用户</th>
                  <th>ID</th>
                  <th>状态</th>
                  <th>会话</th>
                </tr>
              </thead>
              <tbody>
                <tr className="selected">
                  <td>Administrator</td>
                  <td>1</td>
                  <td>活动</td>
                  <td>Console</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Classic Bottom Status Bar */}
      <div className="xp-statusbar" style={{ background: '#F0F0F0', borderTop: '1px solid #CCC', gap: 12 }}>
        <span>进程数: {processes.length}</span>
        <span>CPU 使用率: {currentCpu}%</span>
        <span>物理内存: {currentMem}%</span>
      </div>
    </div>
  );
};
