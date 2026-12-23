import type { AgentInput } from './agentProtocol.ts';
import type { AgentTool } from './agentPrompts.ts';
import type { AgentRoleId } from './crewProtocol.ts';
import type { Generation, MediaProposal } from './tulaiMedia.ts';
import { deniesVideo } from './audioDelivery.ts';
import { existingMediaOnly, requestedMedia, turnMedia } from './creationIntent.ts';

const producers: Partial<Record<AgentRoleId, readonly Generation[]>> = {
  director: ['portrait', 'edit', 'speech', 'video', 'music', 'sound'],
  art_director: ['portrait', 'edit', 'video'],
  sound_designer: ['speech', 'sound', 'music'],
};

// A draft inherits the role's asset permission. It never grants authority to
// upload references, select a service, spend credits or write project files.
export function proposalKinds(member: AgentRoleId, input: AgentInput, available?: readonly Generation[]): Generation[] {
  if (!available?.length || !input.workspaceTools || input.visualDecision || input.designDecision) return [];
  const text = input.messages.at(-1)?.text.trim() ?? '';
  if (existingMediaOnly(text) || /只讨论|仅讨论|(?:只|仅)(?:是|想|要)?(?:询价|查看|问问|了解|估价|报价)/.test(text)) return [];
  // Recovery normally suppresses new paid media. A completed draft must still
  // be recognized as history, subject to the current catalog and role checks.
  const resumed = input.recovery?.toolReturn?.calls.some(c => c.name === 'prepare_media');
  if (input.recovery && !resumed) return [];
  const { image, speech } = resumed && !input.manuscriptDecision ? requestedMedia(text) : turnMedia(input);
  const requested = new Set<Generation>();
  if (image) requested.add('portrait');
  if (speech) requested.add('speech');
  if (!input.manuscriptDecision) {
    for (const part of text.split(/[，,。！!；;\n]/)) {
      if (!/(?:请|帮我|给我|生成|合成|录制|配上|做|制作|画|改图|修改|调整|换成|重绘|准备|加[个上段]|来一)/.test(part) ||
          /(?:不要|不用|不必|无需|不想|禁止|不许|先不|暂不|别再|别做|别给|别生成|不生成|不做|别动|只用|怎么|如何|能否|能不能|是否|如果|权限|配置|估价|报价|[?？])/.test(part)) continue;
      if (/视频|镜头片段|动态短片/.test(part) && !deniesVideo(text)) requested.add('video');
      if (/(?:改图|重绘|修图|以图生图)|(?:图|立绘|照片).*(?:改|换|调|修)|(?:修改|调整|编辑).*(?:图|立绘|照片)/.test(part)) requested.add('edit');
      if (/音乐|配乐|背景乐|乐曲|BGM|歌曲/i.test(part)) requested.add('music');
      if (/音效|氛围声|环境声|雨声|脚步声|铃声|风声/.test(part)) requested.add('sound');
      if (/配音|语音|旁白|独白|试音/.test(part)) requested.add('speech');
    }
  }
  return (producers[member] ?? []).filter(kind => requested.has(kind) && available.includes(kind));
}

export function proposalTool(kinds: Generation[]): AgentTool {
  return { type: 'function', function: {
    name: 'prepare_media',
    description: '按群主明确要求准备一个可编辑的素材草稿。语音只填要朗读的原句，改图由群主选择项目原图。仅供确认，尚未生成或入库。',
    parameters: { type: 'object', additionalProperties: false, required: ['kind', 'prompt'], properties: {
      kind: { type: 'string', enum: kinds },
      prompt: { type: 'string', minLength: 1, maxLength: 3000 },
    } },
  } };
}

export function readProposal(value: unknown, allowed: readonly Generation[]): MediaProposal {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => k !== 'prompt' && k !== 'kind')) {
    throw Error('只需提供素材类型和内容。');
  }
  const { kind, prompt } = value as Partial<MediaProposal>;
  if (!kind || !allowed.includes(kind)) throw Error('本轮没有可用的该类素材。');
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 3000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(prompt)) {
    throw Error('请提供不超过 3,000 个字符的素材内容。');
  }
  return { kind, prompt: prompt.trim() };
}
