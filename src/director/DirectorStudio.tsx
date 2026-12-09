import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  RiBugLine,
  RiChat3Line,
  RiCheckboxCircleLine,
  RiClapperboardLine,
  RiCloseLine,
  RiClosedCaptioningLine,
  RiContrastDrop2Line,
  RiCrosshair2Line,
  RiCursorLine,
  RiDownload2Line,
  RiErrorWarningLine,
  RiFocus3Line,
  RiFolderOpenLine,
  RiFullscreenExitLine,
  RiGroupLine,
  RiHistoryLine,
  RiKeyboardLine,
  RiMusic2Line,
  RiPauseFill,
  RiPlayFill,
  RiRecordCircleFill,
  RiRefreshLine,
  RiRestartLine,
  RiSkull2Line,
  RiStopFill,
  RiTimeLine,
  RiUpload2Line,
  RiUserSettingsLine,
  RiVideoAddLine,
  RiWindowLine,
} from '@remixicon/react';
import { parseDirectorScript, serializeJsonl } from './parser';
import { SAMPLE_STORIES } from './sampleStories';
import { loadStoryProject, loadStoryRegistry, StoryProjectManifest } from './storyLoader';
import { CameraAspectRatio, DirectorStatus } from './types';
import { ActionScriptRecorder, VideoCaptureSession } from './DirectorRecorder';
import { DirectorEngine } from './DirectorEngine';

interface DirectorStudioProps {
  engineRef: React.RefObject<DirectorEngine | null>;
  status: DirectorStatus;
  aspectRatio: CameraAspectRatio;
  onSetAspectRatio: (ratio: CameraAspectRatio) => void;
  activeStepIdx: number;
  totalSteps: number;
  activeLine: number;
  logs: string[];
  open: boolean;
  hudVisible: boolean;
  onSetOpen: (v: boolean) => void;
}

const SNIPPETS: Array<{ label: string; icon: React.ReactNode; line: string }> = [
  {
    label: '智能构图',
    icon: <RiFocus3Line size={12} />,
    line: '{"op":"camera.fit","target":"qq.chat.lastMsg","fill":0.74,"duration":480}',
  },
  {
    label: '白底特写',
    icon: <RiKeyboardLine size={12} />,
    line: '{"op":"camera.macro","target":"qq.chat.input","zoom":5.0,"trackCaret":true,"fillBg":true,"duration":450}',
  },
  {
    label: '划词特写',
    icon: <RiCursorLine size={12} />,
    line: '{"op":"cursor.select","target":"notepad.textarea","text":"关键线索文本","trackCamera":true,"zoom":3.8,"hold":900}',
  },
  {
    label: '硬切镜头',
    icon: <RiClapperboardLine size={12} />,
    line: '{"op":"camera.cut","target":"taskbar.tray.network","zoom":5.2}',
  },
  {
    label: '悬疑慢推',
    icon: <RiTimeLine size={12} />,
    line: '{"op":"camera.creep","deltaZoom":0.55,"duration":5200}',
  },
  {
    label: '冲击震动',
    icon: <RiErrorWarningLine size={12} />,
    line: '{"op":"camera.shake","intensity":9,"duration":320}',
  },
  {
    label: '聚光移焦',
    icon: <RiContrastDrop2Line size={12} />,
    line: '{"op":"camera.spotlight","target":"window:qq-chat","dim":0.58,"padding":12}',
  },
  {
    label: '犹豫重写',
    icon: <RiChat3Line size={12} />,
    line: '{"op":"type","target":"qq.chat.input","draft":"我好像见鬼了","hesitateMs":1300,"eraseCps":14,"text":"你别吓我了","submit":true}',
  },
  {
    label: '阻尼跟拍',
    icon: <RiCrosshair2Line size={12} />,
    line: '{"op":"camera.follow","enabled":true,"zoom":1.7,"deadzone":0.3,"damping":0.14}',
  },
  {
    label: '重置镜头',
    icon: <RiFullscreenExitLine size={12} />,
    line: '{"op":"camera.reset","duration":800}',
  },
  {
    label: '好友消息',
    icon: <RiChat3Line size={12} />,
    line: '{"op":"qq.incoming","from":"f-2","text":"哈哈收到啦！","nudge":false}',
  },
  {
    label: '字幕',
    icon: <RiClosedCaptioningLine size={12} />,
    line: '{"op":"subtitle","text":"写下你的故事旁白...","duration":2400}',
  },
  {
    label: '淡出黑幕',
    icon: <RiContrastDrop2Line size={12} />,
    line: '{"op":"camera.fade","opacity":1,"duration":900,"text":"完"}',
  },
  {
    label: '从BIOS开机',
    icon: <RiRestartLine size={12} />,
    line: '{"op":"os.boot","from":"bios","waitFor":"welcome"}',
  },
  {
    label: '本地音轨',
    icon: <RiMusic2Line size={12} />,
    line: '{"op":"audio.play","src":"./assets/bgm.mp3","id":"bgm","volume":0.5,"loop":true}',
  },
  {
    label: '系统弹框',
    icon: <RiWindowLine size={12} />,
    line: '{"op":"os.dialog","icon":"warning","title":"提示","message":"Windows 无法完成此操作。\\n是否重试？","buttons":["是(Y)","否(N)"]}',
  },
  {
    label: '定制QQ资料',
    icon: <RiUserSettingsLine size={12} />,
    line: '{"op":"qq.profile","qqNumber":"20100814","nickname":"雨季不再来","signature":"自定义签名","avatarId":10,"level":28,"isVip":true,"vipLevel":3}',
  },
  {
    label: '定制好友',
    icon: <RiGroupLine size={12} />,
    line: '{"op":"qq.friends","mode":"replace","friends":[{"id":"c-1","nickname":"苏晴","signature":"晚风好温柔","avatarId":20,"avatarUrl":"./assets/avatar-friend.png","status":"online","group":"我的好友"}]}',
  },
  {
    label: '历史消息',
    icon: <RiHistoryLine size={12} />,
    line: '{"op":"qq.history","targetId":"c-1","clear":true,"messages":[{"sender":"friend","text":"昨天的作业抄完了吗？","time":"20:40:12"}]}',
  },
  {
    label: '触发蓝屏',
    icon: <RiSkull2Line size={12} />,
    line: '{"op":"os.bsod","stopName":"IRQL_NOT_LESS_OR_EQUAL","driver":"nvlddmkm.sys"}',
  },
];

export const DirectorStudio: React.FC<DirectorStudioProps> = ({
  engineRef,
  status,
  aspectRatio,
  onSetAspectRatio,
  activeStepIdx,
  totalSteps,
  activeLine,
  logs,
  open,
  hudVisible,
  onSetOpen,
}) => {
  const [storyProjects, setStoryProjects] = useState<StoryProjectManifest[]>([]);
  const [selectedSourceKey, setSelectedSourceKey] = useState(`sample:${SAMPLE_STORIES[0].id}`);
  const [activeBaseUrl, setActiveBaseUrl] = useState<string | null>(null);
  const [activeFolderPath, setActiveFolderPath] = useState<string | null>(null);
  const [reloadingProject, setReloadingProject] = useState(false);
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
  const gutterRef = useRef<HTMLDivElement>(null);

  const parsed = useMemo(() => parseDirectorScript(scriptText), [scriptText]);
  const lineCount = useMemo(() => Math.max(1, scriptText.split(/\r?\n/).length), [scriptText]);

  const selectAndLoadProject = async (projectId: string) => {
    setReloadingProject(true);
    try {
      const loaded = await loadStoryProject(projectId);
      if (loaded) {
        setSelectedSourceKey(`project:${loaded.id}`);
        setScriptText(loaded.script);
        setActiveBaseUrl(loaded.baseUrl);
        setActiveFolderPath(loaded.folderPath);
        engineRef.current?.setStoryBaseUrl(loaded.baseUrl);
      }
    } finally {
      setReloadingProject(false);
    }
  };

  // Discover disk story project folders from public/stories/index.json on mount
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const list = await loadStoryRegistry();
      if (cancelled) return;
      setStoryProjects(list);
      if (list.length > 0) {
        const first = await loadStoryProject(list[0].id);
        if (!cancelled && first) {
          setSelectedSourceKey(`project:${first.id}`);
          setScriptText(first.script);
          setActiveBaseUrl(first.baseUrl);
          setActiveFolderPath(first.folderPath);
          engineRef.current?.setStoryBaseUrl(first.baseUrl);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [engineRef]);

  const handleReloadProjects = async () => {
    setReloadingProject(true);
    try {
      const list = await loadStoryRegistry();
      setStoryProjects(list);
      if (selectedSourceKey.startsWith('project:')) {
        const id = selectedSourceKey.slice('project:'.length);
        const loaded = await loadStoryProject(id);
        if (loaded) {
          setScriptText(loaded.script);
          setActiveBaseUrl(loaded.baseUrl);
          setActiveFolderPath(loaded.folderPath);
          engineRef.current?.setStoryBaseUrl(loaded.baseUrl);
        }
      }
    } finally {
      setReloadingProject(false);
    }
  };

  // Anchor Inspector mode: hover any Win7/QQ element to see its data-director-id & click to insert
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
    engine.setStoryBaseUrl(activeBaseUrl);
    if (hideStudio) onSetOpen(false);
    await engine.play(parsed.steps, 0);
  };

  const handleRecordAndExportVideo = async () => {
    const engine = engineRef.current;
    if (!engine || parsed.errors.length > 0 || parsed.steps.length === 0) return;
    setCaptureErr(null);
    engine.setStoryBaseUrl(activeBaseUrl);
    const session = new VideoCaptureSession();
    videoCaptureRef.current = session;
    try {
      await session.start();
      setCapturingVideo(true);
      onSetOpen(false);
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
        const header = '// 由真实操作录制生成的 JSONL 剧本草稿（可自由补充 camera.focus / subtitle 分镜）\n';
        setScriptText(header + serializeJsonl(steps));
      }
    }
  };

  const handleExportJsonl = () => {
    const blob = new Blob([scriptText], { type: 'application/x-ndjson;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const rawId = selectedSourceKey.replace(/^(project|sample):/, '') || 'story';
    a.download = `${rawId}.jsonl`;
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
              left: Math.min(hoverInfo.x + 14, window.innerWidth - 260),
              top: Math.max(8, hoverInfo.y - 30),
            }}
          >
            <RiCrosshair2Line size={12} color="#38BDF8" />
            <span>{hoverInfo.id}</span>
            <span style={{ color: '#71717A' }}>点击插入</span>
          </div>
        </>
      )}

      {/* Discreet shadcn floating launcher pill */}
      {!open && !hideLauncher && !recordingActions && (
        <button
          type="button"
          data-director-ui="true"
          className="director-launcher-pill"
          title="打开剧本导演台 (Ctrl+Shift+D)"
          onClick={() => onSetOpen(true)}
        >
          <RiClapperboardLine size={14} />
          <span>导演台</span>
        </button>
      )}

      {/* Active Action Recording Indicator Pill */}
      {!open && recordingActions && (
        <button
          type="button"
          data-director-ui="true"
          className="director-launcher-pill recording"
          onClick={() => {
            handleToggleActionRecord();
            onSetOpen(true);
          }}
        >
          <RiStopFill size={14} />
          <span>停止录制 ({recordedCount})</span>
        </button>
      )}

      {/* Full shadcn/ui Zinc Director Studio Panel */}
      {open && (
        <div data-director-ui="true" className="director-studio-panel">
          {/* Header */}
          <div className="director-studio-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  background: '#18181B',
                  border: '1px solid #27272A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FAFAFA',
                }}
              >
                <RiClapperboardLine size={15} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#FAFAFA' }}>剧本导演台</span>
                  <span className="director-kbd">Ctrl+Shift+D</span>
                </div>
                <div style={{ fontSize: 11, color: '#71717A', marginTop: 1 }}>
                  JSONL 交互编排与分镜录屏 · 演播时自动隐藏
                </div>
              </div>
            </div>
            <button
              type="button"
              className="director-studio-btn ghost"
              title="隐藏面板"
              onClick={() => onSetOpen(false)}
            >
              <RiCloseLine size={16} />
            </button>
          </div>

          {/* Story Project / Preset & Import/Export Row */}
          <div className="director-studio-section">
            <select
              className="director-studio-select"
              value={selectedSourceKey}
              onChange={(e) => {
                const key = e.target.value;
                setSelectedSourceKey(key);
                if (key.startsWith('project:')) {
                  void selectAndLoadProject(key.slice('project:'.length));
                } else if (key.startsWith('sample:')) {
                  const id = key.slice('sample:'.length);
                  const found = SAMPLE_STORIES.find((s) => s.id === id);
                  if (found) {
                    setScriptText(found.script);
                    setActiveBaseUrl(null);
                    setActiveFolderPath(null);
                    engineRef.current?.setStoryBaseUrl(null);
                  }
                }
              }}
            >
              {storyProjects.length > 0 && (
                <optgroup label="剧本工程文件夹 (public/stories/)">
                  {storyProjects.map((p) => (
                    <option key={`project:${p.id}`} value={`project:${p.id}`}>
                      工程：{p.title}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="内置示例剧本">
                {SAMPLE_STORIES.map((s) => (
                  <option key={`sample:${s.id}`} value={`sample:${s.id}`}>
                    示例：{s.title}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="button"
              className="director-studio-btn"
              title="重新从磁盘读取 public/stories/ 剧本与清单"
              disabled={reloadingProject}
              onClick={handleReloadProjects}
            >
              <RiRefreshLine size={13} />
              <span>重载</span>
            </button>
            <button type="button" className="director-studio-btn" onClick={() => fileInputRef.current?.click()}>
              <RiUpload2Line size={13} />
              <span>导入</span>
            </button>
            <button type="button" className="director-studio-btn" onClick={handleExportJsonl}>
              <RiDownload2Line size={13} />
              <span>导出</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jsonl,.json,.txt"
              style={{ display: 'none' }}
              onChange={handleImportJsonl}
            />
          </div>

          {/* Active Story Folder Indicator */}
          {activeFolderPath && (
            <div
              className="director-studio-section"
              style={{
                padding: '5px 12px',
                background: '#0E0E11',
                fontSize: 11,
                color: '#A1A1AA',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <RiFolderOpenLine size={12} color="#38BDF8" style={{ flexShrink: 0 }} />
                <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#E4E4E7', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {activeFolderPath}
                </span>
              </div>
              <span style={{ color: '#71717A', flexShrink: 0 }}>./assets/ 自动解析</span>
            </div>
          )}

          {/* Aspect Ratio Switcher (Full / 16:9 / 9:16 Portrait) */}
          <div
            className="director-studio-section"
            style={{
              padding: '6px 12px',
              justifyContent: 'space-between',
              background: '#111115',
            }}
          >
            <span style={{ fontSize: 11, color: '#A1A1AA' }}>成片画幅</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {(
                [
                  { id: 'full' as const, label: '满屏' },
                  { id: '16:9' as const, label: '16:9 横屏' },
                  { id: '9:16' as const, label: '9:16 竖屏' },
                ]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`director-studio-btn ${aspectRatio === opt.id ? 'primary' : ''}`}
                  style={{ padding: '2px 8px', height: 22, fontSize: 11 }}
                  onClick={() => onSetAspectRatio(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Playback & Capture Toolbar */}
          <div className="director-studio-section" style={{ flexWrap: 'wrap' }}>
            {status === 'idle' ? (
              <>
                <button
                  type="button"
                  className="director-studio-btn primary"
                  disabled={parsed.errors.length > 0 || parsed.steps.length === 0}
                  onClick={() => handlePlay(true)}
                >
                  <RiPlayFill size={14} />
                  <span>全屏演播</span>
                </button>
                <button
                  type="button"
                  className="director-studio-btn"
                  disabled={parsed.errors.length > 0 || parsed.steps.length === 0}
                  onClick={() => handlePlay(false)}
                >
                  <RiBugLine size={13} />
                  <span>调试</span>
                </button>
                <button
                  type="button"
                  className="director-studio-btn danger"
                  disabled={parsed.errors.length > 0 || parsed.steps.length === 0 || capturingVideo}
                  onClick={handleRecordAndExportVideo}
                  title="自动隐藏控制台，同步捕获画面与真实 Win7/QQ/键盘音轨并导出视频"
                >
                  <RiVideoAddLine size={13} />
                  <span>演播并导出视频</span>
                </button>
              </>
            ) : (
              <>
                {status === 'playing' ? (
                  <button type="button" className="director-studio-btn" onClick={() => engineRef.current?.pause()}>
                    <RiPauseFill size={14} />
                    <span>暂停</span>
                  </button>
                ) : (
                  <button type="button" className="director-studio-btn primary" onClick={() => engineRef.current?.resume()}>
                    <RiPlayFill size={14} />
                    <span>继续</span>
                  </button>
                )}
                <button type="button" className="director-studio-btn danger" onClick={() => engineRef.current?.stop()}>
                  <RiStopFill size={14} />
                  <span>停止并重置</span>
                </button>
              </>
            )}

            <div style={{ flex: 1 }} />

            <button
              type="button"
              className={`director-studio-btn ${recordingActions ? 'danger' : ''}`}
              onClick={handleToggleActionRecord}
              title="记录你的真实操作并自动转为 JSONL 草稿"
            >
              {recordingActions ? <RiStopFill size={13} /> : <RiRecordCircleFill size={13} color="#EF4444" />}
              <span>{recordingActions ? `停止 (${recordedCount})` : '录动作'}</span>
            </button>

            <button
              type="button"
              className={`director-studio-btn ${inspecting ? 'active' : ''}`}
              onClick={() => setInspecting((v) => !v)}
              title="悬停页面元素拾取语义锚点 data-director-id"
            >
              <RiCrosshair2Line size={13} />
              <span>{inspecting ? '拾取中' : '拾取锚点'}</span>
            </button>
          </div>

          {/* Quick-Insert Snippets */}
          <div
            className="director-studio-section"
            style={{ flexWrap: 'wrap', gap: 5, padding: '7px 12px', background: '#0C0C0E' }}
          >
            {SNIPPETS.map((sn) => (
              <button
                key={sn.label}
                type="button"
                className="director-snippet-chip"
                onClick={() => insertSnippet(sn.line)}
              >
                {sn.icon}
                <span>{sn.label}</span>
              </button>
            ))}
          </div>

          {/* Monospace JSONL Editor with Synced Line-Number Gutter */}
          <div className="director-editor-shell">
            <div ref={gutterRef} className="director-editor-gutter">
              {Array.from({ length: lineCount }).map((_, i) => {
                const ln = i + 1;
                return (
                  <div
                    key={ln}
                    className={`director-editor-gutter-line ${status !== 'idle' && activeLine === ln ? 'active' : ''}`}
                  >
                    {ln}
                  </div>
                );
              })}
            </div>
            <textarea
              className="director-editor-textarea"
              spellCheck={false}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              onScroll={(e) => {
                if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }}
              placeholder='每行一条 JSON 指令，例如：{"op":"camera.focus","target":"desktop.icon:qq","zoom":1.5}'
            />
          </div>

          {/* Footer Status Bar */}
          <div className="director-studio-footer">
            {parsed.errors.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#F87171', minWidth: 0 }}>
                <RiErrorWarningLine size={13} style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  第 {parsed.errors[0].line} 行：{parsed.errors[0].message}
                </span>
              </div>
            ) : captureErr ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#FBBF24' }}>
                <RiErrorWarningLine size={13} />
                <span>{captureErr}</span>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <RiCheckboxCircleLine size={13} color="#4ADE80" />
                  <span>
                    {parsed.steps.length} 条指令
                    {status !== 'idle' && totalSteps > 0 ? ` · ${activeStepIdx + 1}/${totalSteps} (L${activeLine})` : ''}
                  </span>
                </div>
                <span style={{ color: '#71717A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
                  {logs[logs.length - 1] || '就绪'}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
