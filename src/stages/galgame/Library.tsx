import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Slider } from '@base-ui/react/slider';
import { ArrowRight, Check, ChevronRight, Clapperboard, GitFork, LockKeyhole, LockKeyholeOpen, Play, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { replay, type Run } from './engine/run';
import { history, manual, milestone, pathLabels, pathOf, slotName, slots, summary, UI_THEMES, type Entry, type Preferences, type Saved } from './progress';
import { Scene, effectsOf } from './Scene';
import { TitleAstrolabe } from './Ornament';
import { Atlas } from './effects/Atlas';
import type { Category, Sample } from './effects/catalog';
import type { Work } from './work';

export const panels = { history: '对话历史', routes: '路线图', save: '存档', load: '读档', settings: '偏好设置', gallery: '演出鉴赏' };
export type Panel = keyof typeof panels;
const sections = { history: 'BACKLOG', routes: 'STORY MAP', save: 'SAVE', load: 'LOAD', settings: 'CONFIG', gallery: 'SCENE REPLAY' };
const stamp = (ms: number) => new Date(ms).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

function Settings({ prefs, change }: { prefs: Preferences; change: (p: Preferences) => void }) {
  const toggles = [ ['typingSound', '打字音', '关闭', '开启'], ['large', '对话字号', '标准', '大字'], ['motion', '动态演出', '减少', '完整'], ['skipAll', '快进范围', '仅已读', '全部'],
    ['narrate', '本机朗读', '关闭', '普通话'], ['mute', '全局静音', '关闭', '开启'] ] as const;
  const tracks = [['bgm', '背景音乐'], ['bgs', '环境音'], ['se', '音效'], ['voice', '语音']] as const;
  const currentTheme = prefs.theme ?? 'default';
  return <div className="vn-settings vn-scroll">
    <div className="vn-theme-section"><h3>界面主题</h3>
      <div className="vn-theme-grid" role="group" aria-label="界面主题">
        {UI_THEMES.map(item => <Button key={item.id} className="vn-theme-card" aria-pressed={currentTheme === item.id}
          onClick={() => change({ ...prefs, theme: item.id })}>
          <span className="vn-theme-swatches" aria-hidden="true">
            {item.swatches.map((color, idx) => <i key={idx} style={{ background: color }} />)}
          </span>
          <span>{item.name}</span>
        </Button>)}
      </div>
    </div>
    <div><h3>阅读与演出</h3>
      <div>文字速度<span>{(['slow', 'normal', 'fast', 'instant'] as const).map((speed, i) => <Button key={speed}
        aria-pressed={prefs.speed === speed} onClick={() => change({ ...prefs, speed })}>{['慢', '中', '快', '瞬显'][i]}</Button>)}</span></div>
      {toggles.map(([key, label, off, on]) => <div key={key} role="group" aria-label={label}>{label}<span>{[false, true].map(value => <Button key={String(value)}
        aria-pressed={prefs[key] === value} onClick={() => change({ ...prefs, [key]: value })}>{value ? on : off}</Button>)}</span></div>)}
    </div>
    <div><h3>音量</h3>{tracks.map(([key, label]) => <div key={key} className="vn-volume-row"><span>{label}</span>
      <Slider.Root className="vn-slider" value={Math.round(prefs[key] * 100)} min={0} max={100} step={5}
        onValueChange={value => change({ ...prefs, [key]: value / 100 })}>
        <Slider.Control className="vn-slider-control">
          <Slider.Track className="vn-slider-track">
            <Slider.Indicator className="vn-slider-indicator" />
            <Slider.Thumb className="vn-slider-thumb" aria-label={label} />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
      <output>{Math.round(prefs[key] * 100)}%</output>
    </div>)}
      <p className="vn-settings-note">空格 / → 推进　·　← 历史　·　H 隐藏界面　·　Esc 返回</p>
    </div>
  </div>;
}

function RouteTree({ runs, current, selected, choose }: { runs: Run[]; current?: Run; selected?: string; choose: (key: string) => void }) {
  const tree = new Map(runs.map(run => [pathOf(run.inputs).join('|'), run]));
  const active = current ? pathOf(current.inputs) : [];
  function branch(path: string[]): ReactNode {
    const run = tree.get(path.join('|'));
    if (!run) return <small>尚未抵达</small>;
    const { prompt, node } = run.frame, key = milestone(run);
    if (prompt.kind !== 'choice' && prompt.kind !== 'end') return null;
    const here = current && key === milestone(current);
    return <>
      <Button data-route={key} data-current={!!here} aria-pressed={selected === key} onClick={() => choose(key)}>
        <small>{here ? '当前位置' : prompt.kind === 'choice' ? `分歧 ${path.length + 1}` : '结局'}</small>{prompt.text}
      </Button>
      {prompt.kind === 'choice' && <ol>{prompt.options.map(item => {
        const edge = `${node}/${item.id}`;
        const chosen = active[path.length] === edge && path.every((id, i) => active[i] === id);
        return <li key={edge} data-active={chosen}><span>{item.locked && <LockKeyhole />}{item.text}</span>
          {item.locked ? <small>{item.locked}</small> : branch([...path, edge])}</li>;
      })}</ol>}
    </>;
  }
  return <div className="vn-tree">{runs.length ? branch([]) : <p>抵达第一个选择后，路线会从这里展开。已走过的分歧和结局可以随时重访。</p>}</div>;
}

interface Props {
  work: Work; run?: Run; panel: Panel; preset?: string; navigate: (panel?: Panel) => void;
  playReel?: () => void; reviewReel?: () => void; group?: Category; changeGroup: (key?: Category) => void; entries: Sample[]; reduced: boolean;
  routes: Run[]; gallery: Run[]; watch: (index: number, continuous?: boolean) => void;
  saved: Record<string, Saved>; save: (slot: string) => void; toggleLock: (slot: string) => void;
  resume: (entry: Entry) => void; prefs: Preferences; change: (p: Preferences) => void;
}
export function Library({ playReel, reviewReel, group, changeGroup, entries, reduced, work, run, panel, preset, navigate, routes, gallery, watch, saved, save, toggleLock, resume, prefs, change }: Props) {
  const { story } = work;
  const [selected, setSelected] = useState<string | undefined>(preset);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (selected) list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  const lines = useMemo(() => panel === 'history' && run ? history(story, run) : [], [story, panel, run]);
  const saving = panel === 'save';
  const files = saving || panel === 'load';
  const file = files && selected ? saved[selected] : undefined;
  const recent = Math.max(0, ...Object.values(saved).map(item => item.stamp));
  const route = panel === 'routes' ? routes.find(item => milestone(item) === selected) : undefined;
  const line = lines.find(item => String(item.index) === selected);
  const target = saving ? run?.frame : route?.frame ?? line?.frame ?? file?.entry?.run.frame;
  const description = target && summary(story, target);
  const inputs = saving ? run?.inputs : line ? run?.inputs.slice(0, line.index) : (route ?? file?.entry?.run)?.inputs;
  const path = inputs && pathLabels(story, inputs);
  const tabs: Panel[] = panel === 'settings' || panel === 'gallery' ? [] : [
    ...(run ? ['history' as const] : []), 'routes', ...(run && run.frame.prompt.kind !== 'wait' ? ['save' as const] : []), 'load',
  ];
  function confirm() {
    if (!selected) return;
    if (saving) save(selected);
    else if (route) resume({ run: route, elapsed: 0 });
    else if (run && line) resume({ run: replay(story, run.inputs.slice(0, line.index)), elapsed: 0 });
    else if (file?.entry) resume(file.entry);
  }
  return <section className="vn-library" aria-label={panels[panel]} data-panel={panel}>
    <TitleAstrolabe className="vn-library-astrolabe" />
    <header><div><small>{sections[panel]}</small><h2>{panel === 'gallery' && group ? '特效图鉴' : panels[panel]}</h2></div>
      <Button aria-label="关闭面板" onClick={() => navigate()}><X /></Button></header>
    {!!tabs.length && <nav>{tabs.map(name => <Button key={name} aria-pressed={name === panel} onClick={() => navigate(name)}>{panels[name]}</Button>)}</nav>}
    {panel === 'settings' ? <Settings prefs={prefs} change={change} /> : panel === 'gallery' && group ? <Atlas last={preset} group={group} change={changeGroup} entries={entries} watch={watch} reduced={reduced} /> : panel === 'gallery' ? <>
      <div className="vn-play-all"><p>含所有分支的对白与演出，不会写入存档或已读记录。</p>
        <Button aria-label="特效图鉴" onClick={() => changeGroup('镜头')}>特效图鉴<ChevronRight /></Button>
        <Button aria-label="全部连播" onClick={() => watch(0, true)}><Play />全部连播</Button></div>
      <div className="vn-gallery vn-scroll">
        {reviewReel && <Button data-reel="cut" aria-label="剪辑预览" onClick={reviewReel}>
          <span className="vn-reel-icon"><Clapperboard /></span><span><small>剪辑预览　·　对比两个版本</small>
          《{story.manifest.reel?.title}》<span>含闪光与画面晃动</span></span><ChevronRight /></Button>}
        {playReel && <Button data-reel="true" aria-label="番外试映" onClick={playReel}>
          <span className="vn-reel-icon"><Play /></span><span><small>番外试映　·　声画与文字联动</small>
          《{story.manifest.reel?.title}》<span>含闪光与画面晃动</span></span><ChevronRight /></Button>}
        {work.reelError && <p role="status">{work.reelError}</p>}
        {gallery.map(({ frame }, index) => <Button key={frame.node} className="vn-reel-frame" data-clip={frame.node} onClick={() => watch(index)}>
          <Scene mini work={work} frame={frame} />
          <span className="vn-reel-caption">
            <small className="vn-reel-index">{String(index + 1).padStart(2, '0')}</small>
            <span className="vn-reel-quote">{summary(story, frame).text}</span>
            {frame.prompt.kind === 'say' && <em className="vn-reel-fx">{effectsOf(frame.prompt.direction)}</em>}
          </span>
        </Button>)}</div></> :
      <div className="vn-catalog">
        <div className="vn-scroll" ref={list}>
          {panel === 'history' && lines.map(({ frame, index, selected: choice }) => {
            const item = summary(story, frame);
            return <Button key={index} className="vn-line" data-history={frame.node} aria-pressed={String(index) === selected}
              disabled={index === run?.inputs.length} onClick={() => setSelected(String(index))}>
              <span><small>{item.name}{index === run?.inputs.length && '　·　当前位置'}</small>{item.text}{choice && <strong><GitFork />{choice}</strong>}</span><ChevronRight />
            </Button>;
          })}
          {panel === 'routes' && <RouteTree runs={routes} current={run} selected={selected} choose={setSelected} />}
          {files && <div className="vn-files">{slots.map(slot => {
            const item = saved[slot], frame = item?.entry?.run.frame;
            return <Button key={slot} data-file={slot} aria-pressed={selected === slot} disabled={saving ? slot === 'auto' : !item}
              onClick={() => setSelected(slot)}>
              {frame ? <Scene mini work={work} frame={frame} /> : <span className="vn-cover">{manual.includes(slot) ? slot : slot === 'auto' ? 'A' : 'Q'}</span>}
              <span><strong>{slotName(slot)} {item?.locked && <LockKeyhole />}{item?.stamp === recent && recent > 0 && <b>NEW</b>}</strong>
                <span>{frame ? summary(story, frame).text : item?.error || '空白位置'}</span>
                <small>{item?.stamp ? stamp(item.stamp) : slot === 'auto' ? '在分歧处保存' : '—'}</small></span>
            </Button>;
          })}</div>}
        </div>
        <aside className="vn-preview" aria-live="polite">
          {target && description ? <><Scene mini work={work} frame={target} /><div>
            <small>{saving ? '当前进度' : story.manifest.chapter}　/　{description.name}</small>
            <p>{description.text}</p>{!!path?.length && <small>{path.join('  →  ')}</small>}
            {saving && file && <small className="vn-replace">原存档 · {file.entry ? summary(story, file.entry.run.frame).text : file.error}</small>}
          </div></> : <p>{file?.error || (files ? '选择一个存档，预览当时的画面和选择。' : '选择记录，预览要回到的那一幕。')}</p>}
          <footer>{files && selected && file && manual.includes(selected) && <Button aria-label={file.locked ? '解锁存档' : '锁定存档'}
            onClick={() => toggleLock(selected)}>{file.locked ? <LockKeyhole /> : <LockKeyholeOpen />}</Button>}
          <Button className="vn-confirm" disabled={!selected || !target || (saving && file?.locked)} onClick={confirm}>
            {saving ? <><Check />{file?.locked ? '已锁定' : !selected ? '请选择位置' : `${file ? '确认覆盖' : '保存至'}${slotName(selected)}`}</>
              : <>{files ? '确认读档' : '回到这里'}<ArrowRight /></>}</Button></footer>
        </aside>
      </div>}
  </section>;
}
