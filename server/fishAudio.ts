import { FISH_MODEL, FISH_ORIGIN, speechSchema } from '../src/director/speech.ts';
import { MAX_PROJECT_ASSET_BYTES } from '../src/director/projectAssets.ts';
import { BodyError } from './localHttp.ts';
import type { ToolConfig } from './directorToolSettings.ts';

export function fishKey(config: ToolConfig) {
  if (config.localOnly) return '';
  return config.fishKey || process.env.FISH_API_KEY?.trim() || '';
}

export async function synthesizeSpeech(config: ToolConfig, input: unknown, signal: AbortSignal) {
  const key = fishKey(config);
  if (config.disabled.includes('generate_speech')) throw new BodyError('Fish Audio 已停用，请在工具页开启', 403);
  if (!key) throw new BodyError('请先在工具页配置 Fish Audio 密钥');
  const parsed = speechSchema.safeParse(input);
  if (!parsed.success) throw new BodyError('请检查合成文本、音色 ID、语速和表演指示');
  const { text, referenceId, speed, direction } = parsed.data;
  const timeout = AbortSignal.timeout(120_000);
  try {
    const response = await fetch(`${FISH_ORIGIN}/v1/tts`, {
      method: 'POST', signal: AbortSignal.any([signal, timeout]), redirect: 'error',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', model: FISH_MODEL },
      body: JSON.stringify({ text: direction ? `[${direction}] ${text}` : text, reference_id: referenceId,
        prosody: { speed }, format: 'mp3', sample_rate: 44100, mp3_bitrate: 128 }),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      const reasons: Record<number, string> = { 400: '请检查音色 ID 与文本', 401: '密钥无效', 402: '当前账户额度不足', 403: '账户没有使用权限', 404: '找不到指定音色', 422: '合成参数无效', 429: '已达到请求限额，请稍后再试' };
      throw new BodyError(`Fish Audio · ${reasons[response.status] ?? `合成失败（HTTP ${response.status}）`}`, 502);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { value: chunk, done } = await reader.read();
      if (done) break;
      size += chunk.length;
      if (size > MAX_PROJECT_ASSET_BYTES) {
        await reader.cancel();
        throw new BodyError('录音超过项目素材大小限制，请缩短文本', 413);
      }
      chunks.push(chunk);
    }
    const audio = Buffer.concat(chunks);
    if (size < 4 || (audio.toString('ascii', 0, 3) !== 'ID3' && !(audio[0] === 255 && (audio[1] & 0xe0) === 0xe0))) {
      throw new BodyError('Fish Audio 未返回有效的 MP3 录音', 502);
    }
    return audio;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof BodyError) throw error;
    throw new BodyError(timeout.aborted ? 'Fish Audio 合成超时' : '无法连接 Fish Audio，请检查网络', 502);
  }
}
