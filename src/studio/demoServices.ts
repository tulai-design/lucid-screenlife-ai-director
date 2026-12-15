import type { AgentInput, ModelSettings, StudioRole } from '../director/agentProtocol.ts';
import { DEFAULT_AGENT_TIMING, DEFAULT_IMAGE_OPTIONS, SEARCH_SERVICES, type ToolSettingChange, type ToolSettings } from '../director/capabilities.ts';
import { PRODUCTION_PROTOCOL } from '../director/productionContract.ts';
import type { DirectorUpdate } from './agentClient.ts';
import { guideScene, guideStep, sampleProject, samples, type DemoDelivery, type DemoLine } from './demoFlow.ts';
import { endings } from './demoStory.ts';

export const models: ModelSettings = {
  available: true, protocolVersion: PRODUCTION_PROTOCOL,
  profiles: ['示例导演', '示例编剧'].map((label, i) => ({
    id: `demo-${i + 1}`, label, model: '本地预设', baseUrl: '', configured: true, hasKey: false, contextWindow: 32768,
  })),
};
const offline = { baseUrl: '', configured: false, hasKey: false };
export let tools: ToolSettings = {
  disabled: [], searchService: 'tavily', agentTiming: DEFAULT_AGENT_TIMING,
  search: Object.fromEntries(SEARCH_SERVICES.map(key => [key, offline])) as ToolSettings['search'],
  image: { ...DEFAULT_IMAGE_OPTIONS, ...offline },
};
export function updateTools(change: ToolSettingChange) {
  switch (change.type) {
    case 'toggle': tools = { ...tools, disabled: change.enabled ? tools.disabled.filter(id => id !== change.tool) : [...new Set([...tools.disabled, change.tool])] }; break;
    case 'search-service': tools = { ...tools, searchService: change.service }; break;
    case 'agent-timing': tools = { ...tools, agentTiming: change.timing }; break;
    default: throw Error('请在正式导演台中连接服务。');
  }
  return tools;
}

function reply(input: AgentInput, role: StudioRole) {
  const request = input.messages.at(-1)?.text ?? '';
  if (input.manuscriptDecision || request.includes('已确认原稿')) return '原稿已定。接下来请摄影排三个镜头，看看林晚在哪一秒入画最有意思。';
  if (/发布|导出|配音|生成图/.test(request)) return '自由体验可以在「舞台」里看成片、调整节奏。配音生成、导出和发布需要进入正式导演台。';
  if (!input.script.trim()) return '这是一集空白剧本。可以在「项目」里打开示例，或在「剧本」里导入一份 JSONL，再到「舞台」预览。体验版只提供预设回复。';
  if (input.stageBinding.stageId === 'win7') return '打开「舞台」播放这集桌面故事。试着在「剧本」里找一条 `qq.incoming`，改掉收到的消息，再从这一场开始播放。';
  if (role === 'sound_designer' || /音乐|音效|声音/.test(request)) return '让最后一句先安静半秒。可以在「剧本」里找到 `pause`，把停顿调到 `500`，再听一次铃声落在哪里。';
  if (role === 'cinematographer' || role === 'art_director' || /镜头|分镜|画面/.test(request)) return '试试让镜头在最后一句慢慢拉远。打开「剧本」，把最后一句的 `camera` 从 `push` 换成 `pull`，再到「舞台」比较。';
  if (/预览|播放|试跑|舞台|时间轴/.test(request)) return '点输入框下方的「舞台」，可以播放、暂停或拖动进度。再打开剪辑，试试把最后一句多留一秒。';
  if (/结尾|改写|悬疑|反转|甜|循环/.test(request) || role === 'writer') {
    const ending = /悬疑|反转|悬念/.test(request) ? endings.surprise : endings.promise;
    return `试试这个结尾，把最后一句留给林晚。\n\n> ${ending.text}\n\n在「剧本」里替换最后一句，再打开「舞台」看效果。`;
  }
  return `《${input.title}》的剧本已经在这里了。先点「舞台」看看，再回到「剧本」改一句台词。\n\n也可以试试发 **换个悬疑结尾**，或者 @摄影 讨论最后一个镜头。`;
}

// Free chat can exercise the same deliveries without advancing the five guided turns.
function sampleScene(request: string, role: StudioRole): DemoLine[] | undefined {
  if (/换个悬疑结尾|换成悬疑结尾|换个甜蜜结尾/.test(request)) {
    const twist = request.includes('悬疑');
    const ending = twist ? 'surprise' : 'promise';
    return [{ member: role, ending, text: twist
      ? `我会保留她合上小本子的那一下，故意露出一副没听清的调皮表情，把最后四秒切换成故障闪回。

> ${endings.surprise.text}

这句一出来，时间循环又要重新开始了。你可以先在下面看一遍，再决定要不要把它用到这一集。`
      : `我想让林晚直接亮出底牌——其实前十六次循环有一半是她自己按表帮他重来的。

> ${endings.promise.text}

这版我把最后几秒留给星芒和她的笑容。点播放看看，气氛是不是刚好从搞笑切回心动？` }];
  }
  if (/生图|配图|生成.{0,6}图|画一?张|画个|画一下|画一?幅/.test(request) && !/不要|不用|先别|别画/.test(request)) {
    return [{ member: 'art_director', text: '我用《循环第 17 次的告白》的暮色天台和林晚立绘演示一次生图。图片可以放大看，点开后还能进入资源库。', media: ['rooftop', 'linwan'] }];
  }
  if (/构思一幕|故事节拍/.test(request)) return guideScene('story');
  if (/撰写一份故事原稿/.test(request)) return guideScene('story').filter(line => line.member === 'writer');
  if (/设计每场首帧|画分镜|设计分镜/.test(request)) return guideScene('picture').filter(line => line.member === 'cinematographer');
  if (/试听|逐 Beat 声音/.test(request)) return guideScene('sound');
  if (/编排可回放的 JSONL/.test(request)) return guideScene('cut');
  if (/核查阅读时长/.test(request)) return [{ member: 'qc_reviewer', text: '这版可以重点看两个地方。\n\n- **第 7.4 秒**，林晚入画时，上一句二倍速表白要留足笑点反应时间。\n- **第 11 秒**，留意时钟铃声有没有和最后一句反转刚好卡在同一拍。\n\n我把时间点列给你了，点「舞台」可以拖到对应的画面。体验版不会发起自动审片。' }];
}

function pause(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

// Keep demo-only deliveries out of the network protocol.
export type DemoUpdate = DirectorUpdate & { demo?: DemoDelivery; manuscript?: string; media?: NonNullable<AgentInput['assetCatalog']> };
export async function respond(input: AgentInput, signal: AbortSignal, emit: (event: DemoUpdate) => void | Promise<void>) {
  const request = input.messages.at(-1)?.text ?? '';
  const sample = input.artifactScope?.projectId === sampleProject && input.stageBinding.stageId === 'galgame';
  const step = sample ? guideStep(request) : undefined;
  const role = input.team?.mentions[0] ?? 'director';
  const preset = sample && !step && !input.manuscriptDecision ? sampleScene(request, role) : undefined;
  const scene: DemoLine[] = step ? guideScene(step) : preset ?? [{ member: role, text: reply(input, role) }];
  const members = new Set(input.team?.members);
  for (const [index, line] of scene.entries()) {
    signal.throwIfAborted();
    const { member, text, ending } = line;
    if (index > 0) await pause(620, signal);
    const id = crypto.randomUUID();
    if (member !== 'director' && !members.has(member)) {
      await emit({ type: 'member-joined', id: crypto.randomUUID(), member, invitedBy: step ? 'director' : 'owner' });
      members.add(member);
    }
    await emit({ type: 'message-start', member, id, modelLabel: '预设回复', assignedBy: member === 'director' ? undefined : 'owner' });
    await pause(360, signal);
    // Keep punctuation at the end of a chunk. Reveal tables by row so the columns stay stable.
    const chunks = text.match(/^\|[^\n]*\n?|[^，、。！？\n]{1,2}[，、。！？]?|[，、。！？]|\n+/gmu) ?? [];
    for (const delta of chunks) {
      signal.throwIfAborted();
      await emit({ type: 'text-delta', id, delta });
      const delay = delta.startsWith('|') ? 380 : /[。！？\n]$/.test(delta) ? 245 : /[，、]$/.test(delta) ? 150 : 82;
      await pause(delay, signal);
    }
    const media: NonNullable<AgentInput['assetCatalog']> = [];
    for (const key of line.media ?? []) {
      const asset = input.assetCatalog?.filter(item => item.name === samples[key][1]).at(-1);
      if (key === 'rooftop' || key === 'linwan') {
        const toolId = crypto.randomUUID();
        const image = { size: key === 'rooftop' ? '16:9' : '3:4' };
        const label = key === 'rooftop' ? '暮色天台' : '林晚立绘';
        const tool = { id: toolId, name: 'generate_image', image };
        // Use the normal message lifecycle and reveal animation, without submitting a generation job.
        for (const phase of ['构图', '上色']) {
          await emit({ type: 'tool', id, tool: { ...tool, state: 'running', detail: `模拟生图 · ${label} · ${phase}` } });
          await pause(phase === '构图' ? 780 : 1300, signal);
        }
        if (asset) media.push(asset);
        await emit({ type: 'tool', id, media: [...media], tool: { ...tool, state: asset ? 'done' : 'error',
          image: { ...image, assetRef: asset?.ref }, detail: asset ? `模拟生图 · ${label}` : `无法读取示例图片「${label}」` } });
        await pause(1150, signal);
      } else if (asset) media.push(asset);
    }
    // Only the final, completed message advances the guide. Stopping midway leaves the current step available.
    const completed = index === scene.length - 1 ? step : undefined;
    await emit({ type: 'message-end', id, text, media: line.media && media, manuscript: line.manuscript, demo: completed || ending ? { step: completed, ending } : undefined });
  }
}
