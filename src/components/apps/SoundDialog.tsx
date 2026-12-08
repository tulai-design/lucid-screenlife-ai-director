import React, { useState } from 'react';
import { soundEngine } from '../../utils/sound';

interface SoundDialogProps {
  onClose: () => void;
}

interface SoundEventItem {
  id: string;
  label: string;
  wav: string;
  play?: () => void;
}

const DEFAULT_EVENTS: SoundEventItem[] = [
  { id: 'asterisk', label: '星号', wav: 'Windows Error.wav', play: () => soundEngine.playXpError() },
  { id: 'close', label: '关闭程序', wav: '(无)' },
  { id: 'battery-crit', label: '电池严重警告', wav: 'Windows Exclamation.wav', play: () => soundEngine.playWin7Exclamation() },
  { id: 'crit-stop', label: '严重错误', wav: 'Windows Critical Stop.wav', play: () => soundEngine.playWin7CriticalStop() },
  { id: 'default-beep', label: '默认提示音', wav: 'Windows Ding.wav', play: () => soundEngine.playXpDing() },
  { id: 'dev-connect', label: '设备已连接', wav: 'Windows Hardware Insert.wav', play: () => soundEngine.playWin7HwInsert() },
  { id: 'dev-disconnect', label: '设备已断开', wav: 'Windows Hardware Remove.wav', play: () => soundEngine.playWin7HwRemove() },
  { id: 'empty-bin', label: '清空回收站', wav: 'Windows Recycle.wav', play: () => soundEngine.playXpRecycle() },
  { id: 'logon', label: 'Windows 登录', wav: 'Windows Logon Sound.wav', play: () => soundEngine.playWin7Logon() },
  { id: 'logoff', label: 'Windows 注销', wav: 'Windows Logoff Sound.wav', play: () => soundEngine.playWin7Logoff() },
  { id: 'notify', label: '系统通知', wav: 'Windows Notify.wav', play: () => soundEngine.playWin7Notify() },
];

const WAV_OPTIONS = [
  '(无)',
  'Windows Ding.wav',
  'Windows Error.wav',
  'Windows Critical Stop.wav',
  'Windows Battery Critical.wav',
  'Windows Hardware Insert.wav',
  'Windows Hardware Remove.wav',
  'Windows Recycle.wav',
  'Windows Logon Sound.wav',
  'Windows Logoff Sound.wav',
  'Windows Notify.wav',
];

const MiniSpeakerIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" style={{ display: 'block', flexShrink: 0 }}>
    <path d="M2 6 H5.2 L9.5 2.5 V13.5 L5.2 10 H2 Z" fill="#C4CED8" stroke="#4D5C6B" strokeWidth="1" />
    <path d="M11.5 5.5 Q13.5 8 11.5 10.5" fill="none" stroke="#2D78C4" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

export const SoundDialog: React.FC<SoundDialogProps> = ({ onClose }) => {
  const [muted, setMuted] = useState<boolean>(Boolean(soundEngine.muted));
  const onToggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
  };
  const [tab, setTab] = useState<'playback' | 'recording' | 'sounds' | 'comm'>('sounds');
  const [scheme, setScheme] = useState<'default' | 'none'>('default');
  const [events, setEvents] = useState<SoundEventItem[]>(DEFAULT_EVENTS);
  const [selectedId, setSelectedId] = useState<string>('default-beep');
  const [playStartup, setPlayStartup] = useState(true);
  const [commMode, setCommMode] = useState<'mute' | '80' | '50' | 'none'>('80');
  const [dirty, setDirty] = useState(false);

  const selectedEvent = events.find((e) => e.id === selectedId) || events[0];

  const handleSchemeChange = (next: 'default' | 'none') => {
    setScheme(next);
    setDirty(true);
    if (next === 'none') {
      setEvents((prev) => prev.map((ev) => ({ ...ev, wav: '(无)' })));
    } else {
      setEvents(DEFAULT_EVENTS);
    }
  };

  const handleEventWavChange = (wav: string) => {
    setEvents((prev) => prev.map((ev) => (ev.id === selectedId ? { ...ev, wav } : ev)));
    setDirty(true);
  };

  const handleTest = () => {
    if (!selectedEvent || selectedEvent.wav === '(无)') return;
    if (selectedEvent.play) {
      selectedEvent.play();
    } else if (selectedEvent.wav.includes('Recycle')) {
      soundEngine.playXpRecycle();
    } else if (selectedEvent.wav.includes('Logon')) {
      soundEngine.playXpStartup();
    } else if (selectedEvent.wav.includes('Logoff')) {
      soundEngine.playXpShutdown();
    } else if (selectedEvent.wav.includes('Error') || selectedEvent.wav.includes('Critical')) {
      soundEngine.playXpError();
    } else {
      soundEngine.playXpBalloon();
    }
  };

  return (
    <div className="w7-prop-dialog">
      {/* 4 Tabs matching Windows 7 Sound dialog */}
      <div className="w7-prop-tabs">
        <button type="button" className={`w7-prop-tab ${tab === 'playback' ? 'active' : ''}`} onClick={() => setTab('playback')}>
          播放
        </button>
        <button type="button" className={`w7-prop-tab ${tab === 'recording' ? 'active' : ''}`} onClick={() => setTab('recording')}>
          录制
        </button>
        <button type="button" className={`w7-prop-tab ${tab === 'sounds' ? 'active' : ''}`} onClick={() => setTab('sounds')}>
          声音
        </button>
        <button type="button" className={`w7-prop-tab ${tab === 'comm' ? 'active' : ''}`} onClick={() => setTab('comm')}>
          通信
        </button>
      </div>

      {/* Tab Content Panel */}
      <div className="w7-prop-panel">
        {tab === 'sounds' && (
          <>
            <div style={{ lineHeight: 1.45, color: '#111' }}>
              声音方案是应用于 Windows 和程序事件的一组声音。您可以选择一个现有方案或保存修改后的方案。
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <select
                className="w7-select"
                style={{ flex: 1 }}
                value={scheme}
                onChange={(e) => handleSchemeChange(e.target.value as 'default' | 'none')}
              >
                <option value="default">Windows 默认</option>
                <option value="none">无声</option>
              </select>
              <button type="button" className="xp-btn" style={{ minWidth: 66 }} disabled>
                另存为...
              </button>
              <button type="button" className="xp-btn" style={{ minWidth: 58 }} disabled>
                删除
              </button>
            </div>

            <div style={{ lineHeight: 1.45, color: '#111' }}>
              要更改声音，请在以下列表中单击一个程序事件，然后选择要应用的声音。您可以将更改保存为一个新的声音方案。
            </div>

            {/* Program Events Tree Box */}
            <div
              style={{
                flex: 1,
                minHeight: 130,
                border: '1px solid #828790',
                background: '#FFFFFF',
                overflowY: 'auto',
                padding: '4px 6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '2px 2px', color: '#000' }}>
                <span style={{ display: 'inline-block', width: 13, height: 11, border: '1px solid #6E8BA8', background: '#E5F0FA', fontSize: 9, textAlign: 'center', lineHeight: '9px' }}>
                  -
                </span>
                <span>Windows</span>
              </div>
              <div style={{ marginLeft: 7, borderLeft: '1px dotted #9A9A9A', paddingLeft: 10 }}>
                {events.map((ev) => {
                  const sel = ev.id === selectedId;
                  const hasWav = ev.wav !== '(无)';
                  return (
                    <div
                      key={ev.id}
                      onClick={() => setSelectedId(ev.id)}
                      onDoubleClick={() => {
                        setSelectedId(ev.id);
                        if (hasWav) {
                          if (ev.play) ev.play();
                          else soundEngine.playXpBalloon();
                        }
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '2px 4px',
                        position: 'relative',
                        background: sel ? '#3399FF' : 'transparent',
                        color: sel ? '#FFFFFF' : '#000000',
                        cursor: 'var(--w7-cur-default)',
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          left: -10,
                          top: '50%',
                          width: 9,
                          borderTop: '1px dotted #9A9A9A',
                        }}
                      />
                      <div style={{ width: 14, display: 'flex', justifyContent: 'center' }}>
                        {hasWav && <MiniSpeakerIcon />}
                      </div>
                      <span>{ev.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-default)' }}>
              <input
                type="checkbox"
                checked={playStartup}
                onChange={(e) => {
                  setPlayStartup(e.target.checked);
                  setDirty(true);
                }}
              />
              <span>播放 Windows 启动声音</span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ flexShrink: 0 }}>声音(S):</span>
              <select
                className="w7-select"
                style={{ flex: 1, minWidth: 0 }}
                value={selectedEvent?.wav || '(无)'}
                onChange={(e) => handleEventWavChange(e.target.value)}
              >
                {WAV_OPTIONS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="xp-btn"
                style={{ minWidth: 60, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}
                disabled={!selectedEvent || selectedEvent.wav === '(无)'}
                onClick={handleTest}
              >
                <span style={{ color: !selectedEvent || selectedEvent.wav === '(无)' ? '#999' : '#2C9E2C', fontSize: 10 }}>▶</span>
                测试
              </button>
              <button type="button" className="xp-btn" style={{ minWidth: 56 }} disabled>
                浏览
              </button>
            </div>
          </>
        )}

        {tab === 'playback' && (
          <>
            <div style={{ color: '#111' }}>选择以下播放设备可修改其设置：</div>
            <div style={{ flex: 1, border: '1px solid #828790', background: '#FFF', padding: 6 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 10px',
                  background: '#E8F3FE',
                  border: '1px solid #87B5E2',
                  borderRadius: 2,
                }}
              >
                <div style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="24" height="24" viewBox="0 0 24 24">
                    <path d="M3 9 H8 L14 4 V20 L8 15 H3 Z" fill="#A9BCCF" stroke="#3E4F61" strokeWidth="1.2" strokeLinejoin="round" />
                    <path d="M16.5 8.5 Q19 12 16.5 15.5" fill="none" stroke="#1E7AD4" strokeWidth="1.6" strokeLinecap="round" />
                    <path d="M19 6 Q22.2 12 19 18" fill="none" stroke="#4AA4F4" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>扬声器</div>
                  <div style={{ fontSize: 11, color: '#444' }}>High Definition Audio 设备</div>
                  <div style={{ fontSize: 11, color: muted ? '#B03020' : '#006600' }}>
                    {muted ? '已静音' : '默认设备'}
                  </div>
                </div>
                <button type="button" className="xp-btn" onClick={onToggleMute}>
                  {muted ? '取消静音' : '静音'}
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'recording' && (
          <>
            <div style={{ color: '#111' }}>选择以下录制设备可修改其设置：</div>
            <div style={{ flex: 1, border: '1px solid #828790', background: '#FFF', padding: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px' }}>
                <div style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24">
                    <rect x="9" y="3" width="6" height="11" rx="3" fill="#B5C4D4" stroke="#475869" strokeWidth="1.2" />
                    <path d="M6 11 A6 6 0 0 0 18 11" fill="none" stroke="#475869" strokeWidth="1.4" />
                    <line x1="12" y1="17" x2="12" y2="21" stroke="#475869" strokeWidth="1.4" />
                    <line x1="8" y1="21" x2="16" y2="21" stroke="#475869" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>麦克风</div>
                  <div style={{ fontSize: 11, color: '#444' }}>High Definition Audio 设备</div>
                  <div style={{ fontSize: 11, color: '#006600' }}>默认设备</div>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'comm' && (
          <>
            <div style={{ lineHeight: 1.5 }}>
              当 Windows 检测到通信活动时，它可以自动调整不同声音的音量：
            </div>
            {(
              [
                ['mute', '将所有其他声音静音'],
                ['80', '将其他声音的音量减小 80%'],
                ['50', '将其他声音的音量减小 50%'],
                ['none', '不执行任何操作'],
              ] as const
            ).map(([val, label]) => (
              <label key={val} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'var(--w7-cur-default)' }}>
                <input
                  type="radio"
                  name="w7-comm"
                  checked={commMode === val}
                  onChange={() => {
                    setCommMode(val);
                    setDirty(true);
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </>
        )}
      </div>

      {/* Bottom OK / Cancel / Apply Row */}
      <div className="w7-prop-footer">
        <button type="button" className="xp-btn primary" onClick={onClose}>
          确定
        </button>
        <button type="button" className="xp-btn" onClick={onClose}>
          取消
        </button>
        <button type="button" className="xp-btn" disabled={!dirty} onClick={() => setDirty(false)}>
          应用
        </button>
      </div>
    </div>
  );
};
