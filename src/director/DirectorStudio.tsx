import React, { useEffect, useMemo, useRef, useState } from 'react';
import { parseDirectorScript, serializeJsonl } from './parser';
import { SAMPLE_STORIES } from './sampleStories';
import { DirectorStatus } from './types';
import { ActionScriptRecorder, VideoCaptureSession } from './DirectorRecorder';
import { DirectorEngine } from './DirectorEngine';

interface DirectorStudioProps {
  engineRef: React.RefObject<DirectorEngine | null>;
  status: DirectorStatus;
  activeStepIdx: number;
  totalSteps: number;
  activeLine: number;
  logs: string[];
  open: boolean;
  hudVisible: boolean;
  onSetOpen: (v: boolean) => void;
}

const SNIPPETS: Array<{ label: string; line: string }> = [
  { label: '+ 聚焦镜头', line: '{"op":"camera.focus","target":"window:qq-chat","zoom":1.35,"duration":800}' },
  { label: '+ 重置镜头', line: '{"op":"camera.reset","duration":800}' },
  { label: '+ 点击锚点', line: '{"op":"cursor.click","target":"qq.chat.send","duration":550}' },
  { label: '+ 拟人打字', line: '{"op":"type","target":"qq.chat.input","text":"在吗？","cps":9,"submit":true}' },
  { label: '+ 好友发消息', line: '{"op":"qq.incoming","from":"f-2","text":"哈哈收到啦！","nudge":false}' },
  { label: '+ 字幕', line: '{"op":"subtitle","text":"写下你的故事旁白...","duration":2400}' },
  { label: '+ 停顿', line: '{"op":"wait","ms":800}' },
  { label: '+ 淡出黑幕', line: '{"op":"camera.fade","opacity":1,"duration":900,"text":"完"}' },
];

export const DirectorStudio: React.FC<DirectorStudioProps> = ({
  engineRef,
  status,
  activeStepIdx,
  totalSteps,
  activeLine,
  logs,
  open,
  hudVisible,
  onSetOpen,
}) => {
  const [selectedSampleId, setSelectedSampleId] = useState(SAMPLE_STORIES[0].id);
  const [scriptText, setScriptText] = useState(SAMPLE_STORIES[0].script);
  const [inspecting, setInspecting] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ id: string; rect: DOMRect; x: number; y: number } | null>(null);
  const [recordingActions, setRecordingActions] = useState(false);
  const [recordedCount, setRecordedCount] = useState(0);
  const [capturingVideo, setCapturingVideo] = useState(false);
  const [captureErr, setCaptureErr] = useState<string | null>(null);

  const actionRecorderRef = useRef<ActionScriptRecorder | null>(null);
  const videoCaptureRef = useRef<VideoCaptureSession | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseDirectorScript(scriptText), [scriptText]);

  // Anchor Inspector mode: hover any Win7/QQ element to see its data-director-id & click to insert!
  useEffect(() => {
    if (!inspecting) {
      setHoverInfo(null);
      return;
    }
    const onMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-director-ui="true"]')) {
        setHoverInfo(null);
        return;
      }
      const anchor = target.closest<HTMLElement>('[data-director-id]');
      if (!anchor) {
        setHoverInfo(null);
        return;
      }
      const id = anchor.getAttribute('data-director-id');
      if (!id) return;
      setHoverInfo({ id, rect: anchor.getBoundingClientRect(), x: e.clientX, y: e.clientY });
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-director-ui="true"]')) return;
      const anchor = target.closest<HTMLElement>('[data-director-id]');
      if (!anchor) return;
      e.preventDefault();
      e.stopPropagation();
      const id = anchor.getAttribute('data-director-id');
      if (id) {
        const line = `{"op":"camera.focus","target":"${id}","zoom":1.45,"duration":750}\n{"op":"cursor.click","target":"${id}","duration":550}`;
        setScriptText((prev) => (prev.endsWith('\n') ? prev + line : prev + '\n' + line));
      }
      setInspecting(false);
    };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('click', onClick, true);
    };
  }, [inspecting]);

  const handlePlay = async (hideStudio: boolean) => {
    const engine = engineRef.current;
    if (!engine || parsed.errors.length > 0 || parsed.steps.length === 0) return;
    setCaptureErr(null);
    if (hideStudio) onSetOpen(false);
    await engine.play(parsed.steps, 0);
  };

  const handleRecordAndExportVideo = async () => {
    const engine = engineRef.current;
    if (!engine || parsed.errors.length > 0 || parsed.steps.length === 0) return;
    setCaptureErr(null);
    const session = new VideoCaptureSession();
    videoCaptureRef.current = session;
    try {
      await session.start();
      setCapturingVideo(true);
      onSetOpen(false);
      // Small grace wait so browser tab-sharing banner settles before frame 1
      await new Promise((r) => window.setTimeout(r, 450));
      const completed = await engine.play(parsed.steps, 0);
      await new Promise((r) => window.setTimeout(r, 300));
      if (completed) {
        await session.stopAndDownload();
      } else {
        session.abort();
      }
    } catch (err) {
      session.abort();
      setCaptureErr((err as Error).message || '录屏已取消');
    } finally {
      setCapturingVideo(false);
      videoCaptureRef.current = null;
      onSetOpen(true);
    }
  };

  const handleToggleActionRecord = () => {
    if (!recordingActions) {
      const rec = new ActionScriptRecorder((n) => setRecordedCount(n));
      actionRecorderRef.current = rec;
      rec.start();
      setRecordingActions(true);
      setRecordedCount(1);
    } else {
      const steps = actionRecorderRef.current?.stop() || [];
      actionRecorderRef.current = null;
      setRecordingActions(false);
      if (steps.length > 1) {
        const header = '// 由真实操作录制生成的 JSONL 剧本草稿（可自由加入 camera.focus / subtitle 分镜）\n';
        setScriptText(header + serializeJsonl(steps));
      }
    }
  };

  const handleExportJsonl = () => {
    const blob = new Blob([scriptText], { type: 'application/x-ndjson;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedSampleId || 'story'}.jsonl`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleImportJsonl = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScriptText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const insertSnippet = (line: string) => {
    setScriptText((prev) => (prev.endsWith('\n') || !prev ? prev + line : prev + '\n' + line));
  };

  // Completely hide launcher pill during playback or video capture so recordings are 100% clean!
  const hideLauncher = !hudVisible || status !== 'idle' || capturingVideo;

  return (
    <>
      {/* Anchor Inspector Overlay */}
      {inspecting && hoverInfo && (
        <>
          <div
            className="director-inspector-highlight"
            style={{
              left: hoverInfo.rect.left,
              top: hoverInfo.rect.top,
              width: hoverInfo.rect.width,
              height: hoverInfo.rect.height,
            }}
          />
          <div
            className="director-inspector-badge"
            style={{
              left: Math.min(hoverInfo.x + 14, window.innerWidth - 240),
              top: Math.max(8, hoverInfo.y - 28),
            }}
          >
            🎯 {hoverInfo.id}（点击插入）
          </div>
        </>
      )}

      {/* Discreet floating launcher pill when panel is closed & idle */}
      {!open && !hideLauncher && (
        <button
          type="button"
          data-director-ui="true"
          className="director-launcher-pill"
          title="打开 JSONL 剧本导演台 (Ctrl+Shift+D)"
          onClick={() => onSetOpen(true)}
        >
          <span>🎬</span>
          <span>{recordingActions ? `录制中 (${recordedCount})` : '导演台'}</span>
        </button>
      )}

      {/* Recording Actions Floating Stop Pill if user collapsed panel while recording */}
      {!open && recordingActions && (
        <button
          type="button"
          data-director-ui="true"
          className="director-launcher-pill"
          style={{ background: 'rgba(180, 32, 24, 0.9)', borderColor: '#FF8A80', opacity: 1 }}
          onClick={() => {
            handleToggleActionRecord();
            onSetOpen(true);
          }}
        >
          <span>⏹</span>
          <span>停止录制 ({recordedCount} 步)</span>
        </button>
      )}

      {/* Full Floating Director Studio Console */}
      {open && (
        <div data-director-ui="true" className="director-studio-panel">
          {/* Header */}
          <div className="director-studio-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 16 }}>🎬</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#FFF' }}>JSONL 故事导演台</div>
                <div style={{ fontSize: 10.5, color: '#9AB8D9' }}>
                  Ctrl+Shift+D 显隐 · 演播与录屏时自动全隐藏
                </div>
              </div>
            </div>
            <button type="button" className="director-studio-btn" onClick={() => onSetOpen(false)}>
              隐藏 ✕
            </button>
          </div>

          {/* Preset & File Row */}
          <div
            style={{
              padding: '8px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              borderBottom: '1px solid rgba(255,255,255,0.09)',
              background: 'rgba(255,255,255,0.03)',
            }}
          >
            <select
              value={selectedSampleId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedSampleId(nextId);
                const found = SAMPLE_STORIES.find((s) => s.id === nextId);
                if (found) setScriptText(found.script);
              }}
              style={{
                flex: 1,
                height: 26,
                background: '#111A29',
                color: '#EAF3FF',
                border: '1px solid rgba(130, 185, 245, 0.3)',
                borderRadius: 4,
                padding: '0 6px',
                fontSize: 12,
              }}
            >
              {SAMPLE_STORIES.map((s) => (
                <option key={s.id} value={s.id}>
                  示例：{s.title}
                </option>
              ))}
            </select>
            <button type="button" className="director-studio-btn" onClick={() => fileInputRef.current?.click()}>
              导入
            </button>
            <button type="button" className="director-studio-btn" onClick={handleExportJsonl}>
              导出 .jsonl
            </button>
            <input ref={fileInputRef} type="file" accept=".jsonl,.json,.txt" style={{ display: 'none' }} onChange={handleImportJsonl} />
          </div>

          {/* Playback & Capture Toolbar */}
          <div
            style={{
              padding: '8px 12px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              borderBottom: '1px solid rgba(255,255,255,0.09)',
            }}
          >
            {status === 'idle' ? (
              <>
                <button
                  type="button"
                  className="director-studio-btn primary"
                  disabled={parsed.errors.length > 0 || parsed.steps.length === 0}
                  onClick={() => handlePlay(true)}
                >
                  ▶ 全屏演播
                </button>
                <button
                  type="button"
                  className="director-studio-btn"
                  disabled={parsed.errors.length > 0 || parsed.steps.length === 0}
                  onClick={() => handlePlay(false)}
                >
                  🐞 调试播放
                </button>
                <button
                  type="button"
                  className="director-studio-btn danger"
                  disabled={parsed.errors.length > 0 || parsed.steps.length === 0 || capturingVideo}
                  onClick={handleRecordAndExportVideo}
                  title="自动隐藏控制台，同步捕获画面与 Win7/QQ 音效并导出视频"
                >
                  🎥 演播并导出视频
                </button>
              </>
            ) : (
              <>
                {status === 'playing' ? (
                  <button type="button" className="director-studio-btn" onClick={() => engineRef.current?.pause()}>
                    ⏸ 暂停
                  </button>
                ) : (
                  <button type="button" className="director-studio-btn primary" onClick={() => engineRef.current?.resume()}>
                    ▶ 继续
                  </button>
                )}
                <button type="button" className="director-studio-btn danger" onClick={() => engineRef.current?.stop()}>
                  ⏹ 停止并重置镜头
                </button>
              </>
            )}

            <button
              type="button"
              className={`director-studio-btn ${recordingActions ? 'danger' : ''}`}
              onClick={handleToggleActionRecord}
              title="记录你在 Win7/QQ 中的点击与输入，自动生成 JSONL 剧本"
            >
              {recordingActions ? `⏹ 停止录制 (${recordedCount})` : '● 录制我的操作'}
            </button>

            <button
              type="button"
              className={`director-studio-btn ${inspecting ? 'active' : ''}`}
              onClick={() => setInspecting((v) => !v)}
              title="悬停页面任意元素查看其语义锚点 data-director-id，点击自动插入脚本"
            >
              🎯 {inspecting ? '拾取中...' : '拾取锚点'}
            </button>
          </div>

          {/* Quick-Insert Snippets */}
          <div
            style={{
              padding: '6px 12px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 4,
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(0,0,0,0.2)',
            }}
          >
            {SNIPPETS.map((sn) => (
              <button
                key={sn.label}
                type="button"
                className="director-studio-btn"
                style={{ height: 22, padding: '0 7px', fontSize: 11 }}
                onClick={() => insertSnippet(sn.line)}
              >
                {sn.label}
              </button>
            ))}
          </div>

          {/* JSONL Editor */}
          <textarea
            className="director-editor-textarea"
            spellCheck={false}
            value={scriptText}
            onChange={(e) => setScriptText(e.target.value)}
            placeholder='每行一条 JSON 指令，例如：{"op":"camera.focus","target":"desktop.icon:qq","zoom":1.5}'
          />

          {/* Parse Errors or Progress Status Bar */}
          <div
            style={{
              padding: '7px 12px',
              borderTop: '1px solid rgba(255,255,255,0.1)',
              background: '#0E1522',
              fontSize: 11,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            {parsed.errors.length > 0 ? (
              <div style={{ color: '#FF8A80' }}>
                语法错误 (第 {parsed.errors[0].line} 行): {parsed.errors[0].message}
              </div>
            ) : captureErr ? (
              <div style={{ color: '#FFB74D' }}>提示：{captureErr}</div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#9CC0E6' }}>
                <span>
                  共 {parsed.steps.length} 条指令
                  {status !== 'idle' && totalSteps > 0 ? ` · 正在执行第 ${activeStepIdx + 1}/${totalSteps} 步 (L${activeLine})` : ''}
                </span>
                <span>{logs[logs.length - 1] || '就绪'}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
