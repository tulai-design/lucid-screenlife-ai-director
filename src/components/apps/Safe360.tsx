import React, { useEffect, useRef, useState } from 'react';
import { AppId } from '../../types/os';

interface Safe360Props {
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onMinimize: () => void;
  onClose: () => void;
}

interface SafeSkin {
  id: string;
  name: string;
  foreground: string;
  logo: string;
  preview: string;
  darkTitle?: boolean;
}

const OFFICIAL_360_SKINS: SafeSkin[] = [
  {
    id: '4anniversary',
    name: '四周年庆',
    foreground: '/360safe/4anniversary/Common/Foreground.png',
    logo: '/360safe/4anniversary/MainFrame/logo.png',
    preview: '/360safe/4anniversary/preview.png',
  },
  {
    id: 'default',
    name: '经典清绿',
    foreground: '/360safe/default/Common/Foreground.png',
    logo: '/360safe/default/MainFrame/logo.png',
    preview: '/360safe/default/preview.png',
  },
  {
    id: 'CoolBlack',
    name: '酷黑炫彩',
    foreground: '/360safe/skins/CoolBlack/Foreground.png',
    logo: '/360safe/skins/CoolBlack/logo.png',
    preview: '/360safe/skins/CoolBlack/preview.png',
    darkTitle: true,
  },
  {
    id: 'Dreamworld',
    name: '梦幻世界',
    foreground: '/360safe/skins/Dreamworld/Foreground.png',
    logo: '/360safe/skins/Dreamworld/logo.png',
    preview: '/360safe/skins/Dreamworld/preview.png',
  },
  {
    id: 'Fifa2010',
    name: '2010世界杯',
    foreground: '/360safe/skins/Fifa2010/Foreground.png',
    logo: '/360safe/skins/Fifa2010/logo.png',
    preview: '/360safe/skins/Fifa2010/preview.png',
  },
  {
    id: 'Live2010',
    name: '2010新生活',
    foreground: '/360safe/skins/Live2010/Foreground.png',
    logo: '/360safe/skins/Live2010/logo.png',
    preview: '/360safe/skins/Live2010/preview.png',
  },
  {
    id: 'Newyear2010',
    name: '新年喜庆',
    foreground: '/360safe/skins/Newyear2010/Foreground.png',
    logo: '/360safe/skins/Newyear2010/logo.png',
    preview: '/360safe/skins/Newyear2010/preview.png',
    darkTitle: true,
  },
  {
    id: 'WinterNight',
    name: '冬夜星空',
    foreground: '/360safe/skins/WinterNight/Foreground.png',
    logo: '/360safe/skins/WinterNight/logo.png',
    preview: '/360safe/skins/WinterNight/preview.png',
    darkTitle: true,
  },
];

const SUB_TABS = [
  '电脑体检',
  '查杀木马',
  '清理插件',
  '修复漏洞',
  '清理垃圾',
  '清理痕迹',
  '系统修复',
  '高级工具',
] as const;

type SubTab = (typeof SUB_TABS)[number];
type TopSection = '常用' | '木马防火墙' | '杀毒' | '网盾' | '防盗号';

const ADV_TOOLS_LIST = [
  { name: '360杀毒', desc: '永久免费查杀病毒', icon: '/360safe/default/AdvTools/360AntiVirus.png' },
  { name: '360安全浏览器', desc: '防木马防钓鱼极速上网', icon: '/360safe/default/AdvTools/360se.png' },
  { name: '360木马防火墙', desc: '实时拦截木马入侵', icon: '/360safe/default/AdvTools/360TrojanFW.png' },
  { name: '360保险箱', desc: '保护网游与网银账号', icon: '/360safe/default/AdvTools/360SafeBox.png' },
  { name: '360网盾', desc: '拦截挂马与欺诈网页', icon: '/360safe/default/AdvTools/360Netshield.png' },
  { name: '开机加速', desc: '禁用多余开机启动项', icon: '/360safe/default/AdvTools/AavanceTools_pic_AutoRun.png' },
  { name: '文件粉碎机', desc: '彻底粉碎顽固木马文件', icon: '/360safe/default/AdvTools/AavanceTools_pic_FileSmash.png' },
  { name: 'LSP修复', desc: '修复无法上网网络异常', icon: '/360safe/default/AdvTools/AavanceTools_pic_LSPFix.png' },
  { name: '系统进程管理', desc: '查看可疑进程与CPU占用', icon: '/360safe/default/AdvTools/AavanceTools_pic_SysProcessMgr.png' },
  { name: '流量防火墙', desc: '实时监控软件联网速度', icon: '/360safe/default/AdvTools/AdvanceTools_NetSpeed.png' },
  { name: '系统急救箱', desc: '顽固木马强力查杀修复', icon: '/360safe/default/AdvTools/360FirstAD.png' },
  { name: '隐私保护器', desc: '防止个人隐私数据泄露', icon: '/360safe/default/AdvTools/AdvanceTool_pic_PrivacyCtrl.png' },
];

const SCAN_SAMPLE_PATHS = [
  'C:\\Windows\\System32\\ntoskrnl.exe',
  'C:\\Windows\\System32\\drivers\\tcpip.sys',
  'C:\\Windows\\explorer.exe',
  'C:\\Program Files\\Tencent\\QQ\\Bin\\QQ.exe',
  'C:\\Program Files\\Tencent\\QQMusic\\QQMusic.exe',
  'C:\\Users\\Administrator\\AppData\\Local\\Temp\\~df8a3.tmp',
  'C:\\Windows\\System32\\svchost.exe',
  'C:\\Program Files\\360\\360safe\\safemon\\360tray.exe',
];

export const Safe360: React.FC<Safe360Props> = ({ onOpenApp, onMinimize, onClose }) => {
  const [skinId, setSkinId] = useState('4anniversary');
  const [showSkins, setShowSkins] = useState(false);
  const [topSection, setTopSection] = useState<TopSection>('常用');
  const [subTab, setSubTab] = useState<SubTab>('电脑体检');

  // 电脑体检 state (starts running first comprehensive check just like screenshot #1!)
  const [examState, setExamState] = useState<'scanning' | 'done' | 'fixing' | 'fixed'>('scanning');
  const [examProgress, setExamProgress] = useState(52);
  const [examScore, setExamScore] = useState(50);

  // 查杀木马 state
  const [trojanMode, setTrojanMode] = useState<'idle' | 'scanning' | 'done'>('idle');
  const [trojanLabel, setTrojanLabel] = useState('快速扫描');
  const [trojanPct, setTrojanPct] = useState(0);
  const [trojanCount, setTrojanCount] = useState(0);
  const [trojanPath, setTrojanPath] = useState('');
  const [dualEngineOn, setDualEngineOn] = useState(false);

  // 清理垃圾 state
  const [junkCleaned, setJunkCleaned] = useState(false);
  const [navPage, setNavPage] = useState(1);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  const activeSkin = OFFICIAL_360_SKINS.find((s) => s.id === skinId) || OFFICIAL_360_SKINS[0];

  // Auto-advance initial 电脑体检 progress smoothly
  useEffect(() => {
    if (examState !== 'scanning') return;
    const id = window.setInterval(() => {
      setExamProgress((p) => {
        if (p >= 100) {
          window.clearInterval(id);
          setExamState('done');
          setExamScore(72);
          return 100;
        }
        const next = Math.min(100, p + 4);
        setExamScore(Math.min(72, Math.round(45 + next * 0.27)));
        return next;
      });
    }, 180);
    return () => window.clearInterval(id);
  }, [examState]);

  // One-click repair animation
  const runFixAll = () => {
    setExamState('fixing');
    setExamProgress(15);
    let pct = 15;
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      pct += 14;
      if (pct >= 100) {
        if (timerRef.current) window.clearInterval(timerRef.current);
        setExamProgress(100);
        setExamScore(100);
        setExamState('fixed');
        setJunkCleaned(true);
      } else {
        setExamProgress(pct);
        setExamScore(Math.min(99, 72 + Math.round(pct * 0.28)));
      }
    }, 140);
  };

  // Start Trojan scan
  const startTrojanScan = (label: string) => {
    setTopSection('常用');
    setSubTab('查杀木马');
    setTrojanLabel(label);
    setTrojanMode('scanning');
    setTrojanPct(0);
    setTrojanCount(0);
    let p = 0;
    let cnt = 0;
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      p += label === '全盘扫描' ? 3 : 7;
      cnt += Math.floor(140 + Math.random() * 210);
      setTrojanPath(SCAN_SAMPLE_PATHS[Math.floor(Math.random() * SCAN_SAMPLE_PATHS.length)]);
      setTrojanCount(cnt);
      if (p >= 100) {
        if (timerRef.current) window.clearInterval(timerRef.current);
        setTrojanPct(100);
        setTrojanMode('done');
      } else {
        setTrojanPct(p);
      }
    }, 150);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice((cur) => (cur === msg ? null : cur)), 2400);
  };

  return (
    <div className="s360-shell" onMouseDown={() => setShowSkins(false)}>
      {/* ==================== OFFICIAL 796x114 HEADER ==================== */}
      <div
        className="s360-header"
        style={{ backgroundImage: `url('${activeSkin.foreground}')` }}
      >
        {/* Title Bar */}
        <div className="s360-titlebar" data-window-drag="true">
          <div
            className="s360-title-left"
            style={activeSkin.darkTitle ? { color: '#ffffff', textShadow: '0 1px 2px rgba(0,0,0,0.7)' } : undefined}
          >
            <img src="/360safe/default/Common/360Safe-16new.png" alt="" style={{ width: 16, height: 16 }} />
            <span>360安全卫士 7.3</span>
          </div>
          <div className="s360-title-right">
            <button
              type="button"
              className="s360-top-link"
              style={activeSkin.darkTitle ? { color: '#e8f4ff', textShadow: 'none' } : undefined}
              onClick={() => flashNotice('360安全卫士 7.3 帮助中心：所有本地防护模块均运行正常')}
            >
              求助
            </button>
            <button
              type="button"
              className="s360-top-link"
              style={activeSkin.darkTitle ? { color: '#e8f4ff', textShadow: 'none' } : undefined}
              onClick={() => flashNotice('正在连接 360安全社区论坛 (bbs.360.cn)...')}
            >
              论坛
            </button>
            <button type="button" className="s360-sysbtn s360-sys-menu" title="主菜单" onClick={() => setShowSkins((v) => !v)} />
            <button type="button" className="s360-sysbtn s360-sys-min" title="最小化" onClick={onMinimize} />
            <button type="button" className="s360-sysbtn s360-sys-max" title="最大化" onClick={() => {}} />
            <button type="button" className="s360-sysbtn s360-sys-close" title="关闭" onClick={onClose} />
          </div>
        </div>

        {/* Main 6-Icon Toolbar + 四周年“感谢有你” Logo */}
        <div className="s360-toolbar-row" data-window-drag="true">
          <div className="s360-main-btns">
            {(
              [
                { id: '常用', icon: '/360safe/4anniversary/MainFrame/ico_changyong.png' },
                { id: '木马防火墙', icon: '/360safe/4anniversary/MainFrame/ico_zhudongfangyu.png' },
                { id: '杀毒', icon: '/360safe/4anniversary/MainFrame/ico_sd.png' },
                { id: '网盾', icon: '/360safe/4anniversary/MainFrame/ico_wangdun.png' },
                { id: '防盗号', icon: '/360safe/4anniversary/MainFrame/ico_safebox.png' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                className={`s360-tool-btn ${topSection === btn.id ? 'active' : ''}`}
                onClick={() => setTopSection(btn.id)}
              >
                <img src={btn.icon} alt={btn.id} draggable={false} />
                <span>{btn.id}</span>
              </button>
            ))}

            {/* 点击“软件管家”直接启动 360软件管家 2.7 窗口！ */}
            <button
              type="button"
              data-director-id="safe360.open-softmgr"
              className="s360-tool-btn"
              onClick={() => onOpenApp('360-softmgr')}
            >
              <img src="/360safe/4anniversary/MainFrame/ico_softmgr.png" alt="软件管家" draggable={false} />
              <span>软件管家</span>
            </button>
          </div>

          <img className="s360-anniv-logo" src={activeSkin.logo} alt="360安全卫士" draggable={false} />
        </div>

        {/* Sub-Tab Row (8 official 80x27 tabs + 50x19 换肤 button) */}
        <div className="s360-subtab-row">
          <div className="s360-subtabs">
            {SUB_TABS.map((t) => (
              <button
                key={t}
                type="button"
                data-director-id={`safe360.tab:${t}`}
                className={`s360-subtab ${topSection === '常用' && subTab === t ? 'active' : ''}`}
                onClick={() => {
                  setTopSection('常用');
                  setSubTab(t);
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="s360-skin-btn"
            title="更换 360安全卫士 皮肤"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setShowSkins((v) => !v)}
          />
        </div>
      </div>

      {/* Official Skin Picker Popover (8 Real 2010 Skins!) */}
      {showSkins && (
        <div className="s360-skin-popover" onMouseDown={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, color: '#144c80' }}>
            <span>360安全卫士 7.3 官方换肤中心</span>
            <span style={{ fontSize: 11, color: '#6b859e', fontWeight: 400 }}>共 8 套 2010 原版皮肤</span>
          </div>
          <div className="s360-skin-grid">
            {OFFICIAL_360_SKINS.map((sk) => (
              <div
                key={sk.id}
                className={`s360-skin-card ${skinId === sk.id ? 'active' : ''}`}
                onClick={() => {
                  setSkinId(sk.id);
                  setShowSkins(false);
                }}
              >
                <img src={sk.preview} alt={sk.name} draggable={false} />
                <div>{sk.name}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== MAIN CONTENT BODY ==================== */}
      <div className="s360-body">
        {topSection !== '常用' ? (
          <div style={{ flex: 1, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16, background: '#f2f9f0', border: '1px solid #c3e2b8', borderRadius: 4 }}>
              <img
                src={
                  topSection === '木马防火墙'
                    ? '/360safe/default/AdvTools/360TrojanFW.png'
                    : topSection === '杀毒'
                      ? '/360safe/default/AdvTools/360AntiVirus.png'
                      : topSection === '网盾'
                        ? '/360safe/default/AdvTools/360Netshield.png'
                        : '/360safe/default/AdvTools/360SafeBox.png'
                }
                alt=""
                style={{ width: 48, height: 48 }}
              />
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#2b7a11' }}>
                  360{topSection} 已开启全面实时保护
                </div>
                <div style={{ color: '#566d5c', marginTop: 4 }}>
                  7×24 小时云安全主动防御正在监控系统关键位置、浏览器网页与账号登录安全。
                </div>
              </div>
              <button
                type="button"
                className="s360-win-btn"
                style={{ marginLeft: 'auto' }}
                onClick={() => setTopSection('常用')}
              >
                返回常用主页
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {[
                { t: '入口防护 (网页/下载/聊天)', s: '已开启 · 今日拦截 0 次风险' },
                { t: '系统防护 (注册表/驱动/进程)', s: '已开启 · 系统核心安全' },
                { t: '木马云查杀引擎', s: '已连接至 360 云安全中心' },
                { t: '网购与QQ账号防盗保护', s: '已开启 · 实时保护中' },
              ].map((card) => (
                <div key={card.t} style={{ padding: 14, border: '1px solid #d5e4f0', borderRadius: 4, background: '#fafdff' }}>
                  <div style={{ fontWeight: 700, color: '#1b4e80', marginBottom: 4 }}>{card.t}</div>
                  <div style={{ color: '#3b8c18', fontSize: 11 }}>{card.s}</div>
                </div>
              ))}
            </div>
          </div>
        ) : subTab === '电脑体检' ? (
          /* ==================== TAB 1: 电脑体检 (1:1 Screenshot #1) ==================== */
          <>
            <div className="s360-exam-left">
              <div className="s360-exam-banner">
                <img
                  src={
                    examState === 'scanning'
                      ? '/360safe/4anniversary/360ExaminUI/sec/start.gif'
                      : examState === 'fixing'
                        ? '/360safe/default/360ExaminUI/sec/fix.gif'
                        : examState === 'fixed'
                          ? '/360safe/default/360ExaminUI/sec/levelsafe.png'
                          : '/360safe/default/360ExaminUI/sec/levelwarning.png'
                  }
                  alt=""
                  style={{ width: 58, height: 58, flexShrink: 0 }}
                />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 7 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: '#222' }}>
                      {examState === 'scanning'
                        ? '正在进行第一次系统全面检测...'
                        : examState === 'fixing'
                          ? '正在一键修复发现的安全与优化问题...'
                          : examState === 'fixed'
                            ? '体检完成，您的电脑非常健康安全！'
                            : '体检完成，发现 2 项安全风险与 3 项优化项目'}
                    </span>
                    <span
                      style={{
                        fontSize: 28,
                        fontWeight: 900,
                        fontStyle: 'italic',
                        fontFamily: 'Arial, sans-serif',
                        color: examScore >= 90 ? '#49a816' : '#e67e17',
                        lineHeight: 1,
                      }}
                    >
                      {examScore}
                      <span style={{ fontSize: 13, fontStyle: 'normal', marginLeft: 2 }}>分</span>
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="s360-exam-progress-bg">
                      <div className="s360-exam-progress-fill" style={{ width: `${examProgress}%` }} />
                    </div>
                    {examState === 'scanning' ? (
                      <button
                        type="button"
                        className="s360-win-btn"
                        onClick={() => {
                          setExamState('done');
                          setExamProgress(100);
                          setExamScore(72);
                        }}
                      >
                        取消
                      </button>
                    ) : examState === 'fixed' ? (
                      <button
                        type="button"
                        className="s360-win-btn"
                        onClick={() => {
                          setExamProgress(12);
                          setExamScore(50);
                          setExamState('scanning');
                        }}
                      >
                        重新体检
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="s360-win-btn primary"
                        disabled={examState === 'fixing'}
                        onClick={runFixAll}
                      >
                        {examState === 'fixing' ? '修复中...' : '一键修复'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Exam Findings List (matching Screenshot #1 verbatim!) */}
              <div className="s360-exam-list">
                {examState === 'fixed' ? (
                  <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[
                      '系统关键启动项与桌面快捷方式检查正常',
                      '系统临时文件 (841.9MB) 与 Windows 错误报告已彻底清理',
                      '360木马防火墙与云安全中心已全面开启实时防护',
                      '常用装机软件均已处于安全状态',
                    ].map((ok) => (
                      <div key={ok} style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#2f7a12' }}>
                        <img src="/360safe/default/Common/msg_icon_check.png" alt="" style={{ width: 16, height: 16 }} />
                        <span>{ok}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="s360-exam-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#222' }}>
                        <img src="/360safe/default/Common/msg_icon_error.png" alt="" style={{ width: 15, height: 15 }} />
                        <span>桌面快捷方式异常</span>
                      </div>
                      <div style={{ paddingLeft: 26, color: '#6b7785', lineHeight: 1.9, marginTop: 2 }}>
                        <div>- 桌面快捷方式安全检测：发现异常指向项</div>
                        <div>- 系统开机启动项未做优化，开机速度偏慢</div>
                      </div>
                    </div>

                    <div className="s360-exam-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#222' }}>
                        <img src="/360safe/default/Common/msg_icon_warning.png" alt="" style={{ width: 15, height: 15 }} />
                        <span>您尚未开启360杀毒双引擎实时防护</span>
                        <span
                          style={{ marginLeft: 'auto', color: '#1b6fc2', textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}
                          onClick={() => onOpenApp('360-softmgr')}
                        >
                          立即安装
                        </span>
                      </div>
                    </div>

                    <div style={{ margin: '10px 0 4px', padding: '5px 8px', background: '#f1f7fd', color: '#1a65b0', fontWeight: 700, borderRadius: 2 }}>
                      优化项目 (3) - 推荐修复这些项目
                    </div>

                    <div className="s360-exam-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#222' }}>
                        <img src="/360safe/default/Common/msg_icon_info.png" alt="" style={{ width: 15, height: 15 }} />
                        <span>发现您有软件需要更新</span>
                        <span
                          style={{ marginLeft: 'auto', color: '#1b6fc2', textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}
                          onClick={() => onOpenApp('360-softmgr', { initialTab: 'upgrade' })}
                        >
                          去软件管家升级
                        </span>
                      </div>
                    </div>

                    <div className="s360-exam-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#222' }}>
                        <img src="/360safe/default/Common/msg_icon_info.png" alt="" style={{ width: 15, height: 15 }} />
                        <span>发现您的系统中存在垃圾文件</span>
                      </div>
                      <div style={{ paddingLeft: 26, color: '#6b7785', lineHeight: 1.9, marginTop: 2 }}>
                        <div>- 系统临时文件 (2341个文件 共841.9MB)</div>
                        <div>- Windows错误报告 (106个文件 共369KB)</div>
                      </div>
                    </div>

                    <div className="s360-exam-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#222' }}>
                        <img src="/360safe/default/Common/msg_icon_info.png" alt="" style={{ width: 15, height: 15 }} />
                        <span>以下程序可以禁止自动启动以加快开机速度</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Right Sidebar matching Screenshot #1 */}
            <div className="s360-exam-right">
              <div style={{ paddingBottom: 12, borderBottom: '1px solid #dde7f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img src="/360safe/default/AdvTools/360TrojanFW.png" alt="" style={{ width: 42, height: 42 }} />
                  <div>
                    <div style={{ fontWeight: 700, color: '#2d8514' }}>木马防火墙正在保护电脑</div>
                    <div style={{ fontSize: 11, color: '#607080', marginTop: 3 }}>尚未发现攻击电脑的程序</div>
                  </div>
                </div>
                <div style={{ marginTop: 10, color: '#555', lineHeight: 1.6 }}>
                  推荐您对电脑进行一次木马快速扫描。仅需数秒，即可查出电脑是否安全。
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                  <button type="button" data-director-id="safe360.quickscan-sidebar" className="s360-win-btn" onClick={() => startTrojanScan('快速扫描')}>
                    立即扫描
                  </button>
                </div>
              </div>

              <div style={{ paddingBottom: 10, borderBottom: '1px solid #dde7f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontWeight: 700, color: '#2b3e52' }}>功能导航</span>
                  <div style={{ display: 'flex', gap: 3 }}>
                    {[1, 2, 3, 4].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setNavPage(n)}
                        style={{
                          width: 18,
                          height: 18,
                          border: '1px solid #a8c4de',
                          background: navPage === n ? '#cde4fa' : '#ffffff',
                          color: '#224a72',
                          fontSize: 11,
                          padding: 0,
                          cursor: 'var(--w7-cur-pointer)',
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12, color: '#444' }}>
                  {(
                    [
                      ['桌面图标出现异常？', '系统修复', '系统修复'],
                      ['担心电脑隐私泄露？', '清理痕迹', '清理痕迹'],
                      ['浏览器访问速度慢？', '插件清理', '清理插件'],
                      ['开机启动速度太慢？', '高级工具', '高级工具'],
                    ] as Array<[string, string, SubTab]>
                  ).map(([q, act, target]) => (
                    <div key={q} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{q}</span>
                      <span>
                        使用{' '}
                        <span
                          style={{ color: '#1b6fc2', textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}
                          onClick={() => setSubTab(target)}
                        >
                          {act}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontWeight: 700, color: '#2b3e52', marginBottom: 6 }}>官方日志</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11, color: '#4d657d', lineHeight: 1.5 }}>
                  <div>• 360安全卫士四周年“感谢有你”版发布</div>
                  <div>• 2010年9月微软高危漏洞补丁已更新</div>
                  <div>• 360软件管家 2.7 新增“一键装机”功能</div>
                </div>
              </div>
            </div>
          </>
        ) : subTab === '查杀木马' ? (
          /* ==================== TAB 2: 查杀木马 (1:1 Screenshot #3) ==================== */
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div data-director-id="safe360.trojan-banner" style={{ height: 32, padding: '0 14px', background: '#fffcf2', borderBottom: '1px solid #ebdcb0', display: 'flex', alignItems: 'center', gap: 7, color: '#4a3d1e' }}>
              <img src="/360safe/default/Common/msg_icon_warning.png" alt="" style={{ width: 16, height: 16 }} />
              <span>
                {trojanMode === 'done'
                  ? `已完成${trojanLabel}，共扫描 ${trojanCount} 个文件，未发现木马威胁！`
                  : trojanMode === 'scanning'
                    ? `正在进行${trojanLabel} (${trojanPct}%) — ${trojanPath}`
                    : '您还未对本机进行木马扫描，建议您立即扫描'}
              </span>
            </div>

            <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
              <div style={{ flex: 1, padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14, borderRight: '1px solid #dfe8f0' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#222' }}>
                  全新双引擎--3亿用户的选择！用户量最多，查杀能力超强！
                </div>

                {trojanMode === 'scanning' ? (
                  <div style={{ padding: 20, border: '1px solid #c7dff5', borderRadius: 4, background: '#f4faff', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <img src="/360safe/4anniversary/360ExaminUI/sec/start.gif" alt="" style={{ width: 48, height: 48 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, color: '#145a9e', fontSize: 14 }}>
                          正在进行 {trojanLabel}... {trojanPct}%
                        </div>
                        <div style={{ fontSize: 11, color: '#5b728a', marginTop: 4 }}>
                          已扫描对象：{trojanCount} 个 · 发现风险：0 个
                        </div>
                      </div>
                      <button type="button" className="s360-win-btn" onClick={() => setTrojanMode('idle')}>
                        停止扫描
                      </button>
                    </div>
                    <div className="s360-exam-progress-bg">
                      <div className="s360-exam-progress-fill" style={{ width: `${trojanPct}%` }} />
                    </div>
                    <div style={{ fontSize: 11, color: '#6b7e91', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      当前路径：{trojanPath}
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      data-director-id="safe360.quickscan"
                      className="s360-scan-card s360-scan-quick"
                      onClick={() => startTrojanScan('快速扫描')}
                    >
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#2c8a14' }}>
                        快速扫描 <span style={{ color: '#d43311', fontSize: 12, fontWeight: 400 }}>(推荐)</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#555' }}>扫描系统内存、启动对象等关键位置，速度较快</div>
                    </button>

                    <button
                      type="button"
                      className="s360-scan-card s360-scan-full"
                      onClick={() => startTrojanScan('全盘扫描')}
                    >
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#2c8a14' }}>全盘扫描</div>
                      <div style={{ fontSize: 12, color: '#555' }}>扫描系统内存、启动对象及全部磁盘，速度较慢</div>
                    </button>

                    <button
                      type="button"
                      className="s360-scan-card s360-scan-custom"
                      onClick={() => startTrojanScan('自定义扫描')}
                    >
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#2c8a14' }}>自定义扫描</div>
                      <div style={{ fontSize: 12, color: '#555' }}>由您自己指定需要扫描的范围</div>
                    </button>
                  </>
                )}
              </div>

              {/* Right Column matching Screenshot #3 */}
              <div style={{ width: 248, padding: '16px 14px', display: 'flex', flexDirection: 'column', gap: 16, background: '#fbfdff' }}>
                <div style={{ paddingBottom: 14, borderBottom: '1px solid #e1eaf2' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontWeight: 700, color: dualEngineOn ? '#2c8a14' : '#c73a1c' }}>
                      {dualEngineOn ? '已开启双引擎查杀木马' : '未开启双引擎查杀木马'}
                    </span>
                    <span
                      style={{ color: '#1b6fc2', textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}
                      onClick={() => setDualEngineOn((v) => !v)}
                    >
                      {dualEngineOn ? '已开启' : '立即开启'}
                    </span>
                  </div>
                  <div style={{ color: '#555', lineHeight: 1.6 }}>
                    先进的启发式引擎，智能查杀未知木马和云安全引擎双剑合一，查杀能力倍增
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, color: '#444' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: '#2a5580' }}>文件恢复区 (0)</div>
                    <div style={{ fontSize: 11, color: '#6b7c8e', marginTop: 3 }}>您可以在这里查看和恢复被处理的文件</div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: '#2a5580' }}>已信任文件 (0)</div>
                    <div style={{ fontSize: 11, color: '#6b7c8e', marginTop: 3 }}>您可以在这里添加您认为安全的文件</div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: '#2a5580' }}>云安全计划 (0)</div>
                    <div style={{ fontSize: 11, color: '#6b7c8e', marginTop: 3 }}>您可以在这里查看已上报的可疑文件</div>
                  </div>
                </div>

                <div style={{ marginTop: 'auto', textAlign: 'right', color: '#1b6fc2', fontSize: 11 }}>
                  用户隐私保护承诺
                </div>
              </div>
            </div>
          </div>
        ) : subTab === '高级工具' ? (
          /* ==================== TAB 8: 高级工具 (Real AdvTools/*.png Grid!) ==================== */
          <div style={{ flex: 1, padding: 16, overflowY: 'auto' }}>
            <div style={{ fontWeight: 700, color: '#1b5085', marginBottom: 12 }}>
              360安全卫士 7.3 高级实用工具大全
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              {ADV_TOOLS_LIST.map((tool) => (
                <div
                  key={tool.name}
                  onClick={() => flashNotice(`正在启动 ${tool.name}...`)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: 10,
                    border: '1px solid #dce8f2',
                    borderRadius: 4,
                    background: '#fafdff',
                    cursor: 'var(--w7-cur-pointer)',
                  }}
                >
                  <img src={tool.icon} alt={tool.name} style={{ width: 36, height: 36, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 700, color: '#1a4978' }}>{tool.name}</div>
                    <div style={{ fontSize: 11, color: '#687a8c', marginTop: 2 }}>{tool.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* ==================== TABS 3-7: 清理插件 / 修复漏洞 / 清理垃圾 / 清理痕迹 / 系统修复 ==================== */
          <div style={{ flex: 1, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 14, background: '#f2f8fe', border: '1px solid #cfe2f5', borderRadius: 4 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#1a538a' }}>360 {subTab}</div>
                <div style={{ color: '#5b728a', marginTop: 4 }}>
                  {subTab === '清理垃圾'
                    ? junkCleaned
                      ? '已完成深度清理，系统磁盘空间保持充裕！'
                      : '检测到系统临时文件与浏览器缓存共 842.3 MB，建议立即清理'
                    : `扫描并智能处理与「${subTab}」相关的 Windows 7 系统项目`}
                </div>
              </div>
              <button
                type="button"
                className="s360-win-btn primary"
                onClick={() => {
                  setJunkCleaned(true);
                  flashNotice(`${subTab}完成！未发现异常残留项`);
                }}
              >
                立即{subTab}
              </button>
            </div>
            <div style={{ flex: 1, border: '1px solid #e1ebf4', borderRadius: 4, padding: 14, color: '#455a6e', lineHeight: 2 }}>
              <div>✓ Windows 7 临时文件夹 (C:\Windows\Temp) — {junkCleaned ? '已清理' : '待清理 612.4 MB'}</div>
              <div>✓ Internet Explorer 缓存与历史记录 — {junkCleaned ? '已清理' : '待清理 229.5 MB'}</div>
              <div>✓ 恶意 BHO 浏览器插件与工具栏免疫 — 已保护</div>
              <div>✓ 2010年9月微软高危安全补丁库 — 已同步最新</div>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Toast */}
      {statusNotice && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 34,
            transform: 'translateX(-50%)',
            background: 'rgba(13, 66, 118, 0.92)',
            color: '#fff',
            padding: '5px 14px',
            borderRadius: 12,
            fontSize: 11,
            zIndex: 35,
            pointerEvents: 'none',
          }}
        >
          {statusNotice}
        </div>
      )}

      {/* ==================== BOTTOM STATUS BAR (Screenshot #1 & #3) ==================== */}
      <div className="s360-statusbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span>主程序版本: 7.3.0.2002</span>
          <span>备用木马库: 2010-09-21</span>
          <span
            style={{ textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)', color: '#ffffff' }}
            onClick={() => flashNotice('您的 360安全卫士 7.3.0.2002 已是最新版本')}
          >
            检查更新
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <img src="/360safe/default/Common/netstateok2.png" alt="" style={{ width: 15, height: 15 }} />
          <span>已成功连接至360云安全中心</span>
        </div>
      </div>
    </div>
  );
};
