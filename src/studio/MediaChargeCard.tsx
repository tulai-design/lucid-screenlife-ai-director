import { FISH_MODEL } from '../director/speech.ts';
import { useState } from 'react';
import { AudioLines, ChevronDown, Film, Image as ImageIcon, Music2 } from 'lucide-react';
import AIToolApproval from '@/components/kokonutui/ai-tool-approval';
import { Button } from '@/components/ui/button';
import { MEDIA_APPROVAL_MS, type MediaCharge } from '../director/workspaceTools';
import type { ChargeTarget } from './workspaceActions';

export type PendingCharge = ChargeTarget & {
  id: string;
  charge: MediaCharge;
  decide(approved: boolean): void;
};

const kinds = {
  image: { label: '图片', Icon: ImageIcon }, video: { label: '视频', Icon: Film },
  sound: { label: '音频', Icon: AudioLines }, music: { label: '音乐', Icon: Music2 },
};

export default function MediaChargeCard({ request }: { request: PendingCharge }) {
  const [expanded, setExpanded] = useState(false);
  const { id, charge, decide } = request;
  const { label, Icon } = kinds[charge.kind];
  const params = JSON.parse(charge.params);
  const prompt = params.request?.prompt ?? params.prompt ?? params.text;
  const timing = `请在 ${MEDIA_APPROVAL_MS / 60_000} 分钟内确认，逾期跳过。${charge.kind === 'video' ? '视频生成另需数分钟，可能超过 10 分钟。' : '生成时间另计。'}`;
  return <div className="studio-chat-export studio-media-charge" data-charge-kind={charge.kind} aria-live="polite">
    <AIToolApproval className="studio-export-approval" allowAlways={false} labels={{ allow: request.previousUnconfirmed ? '确认再次提交' : '允许本次生成', deny: '跳过生成' }}
      calls={[{ id, tool: charge.model === FISH_MODEL ? 'generate_speech' : charge.kind === 'image' ? 'generate_image' : 'generate_media', title: `确认生成${label} · 1 次请求`,
        icon: <Icon size={16} />, state: 'approval-requested',
        input: { 费用: charge.quote, 模型: charge.model, 服务商: charge.provider },
        reason: charge.model === FISH_MODEL ? `${timing}文本和选定的音色 ID 将发送至 Fish Audio。` : `${timing}以服务商实际结算为准。引用的本地素材将上传，可能额外收费。`,
        details: <>
          {request.previousUnconfirmed && <p className="studio-charge-warning">本集上一笔{label}请求未取得任务号。请先到服务商后台核对，重新提交可能重复计费。</p>}
          {typeof prompt === 'string' && prompt && <p className="studio-charge-prompt">{prompt}</p>}
          <Button variant="ghost" size="xs" aria-expanded={expanded} aria-controls={`charge-${id}`} onClick={() => setExpanded(!expanded)}>
            {expanded ? '收起参数' : '查看完整参数'} <ChevronDown size={13} className={expanded ? 'rotate-180' : ''} />
          </Button>
          <pre id={`charge-${id}`} hidden={!expanded}>{expanded && JSON.stringify(params, null, 2)}</pre>
        </>,
      }]}
      onRespond={(_, approved) => decide(approved)} />
  </div>;
}
