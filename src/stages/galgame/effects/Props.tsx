import { AlertTriangle, Mail, MessageCircle, PhoneCall } from 'lucide-react';
import type { Direction } from '../engine/protocol';

export function Prop({ item }: { item: NonNullable<Direction['prop']> }) {
  const { type, title, body } = item;
  return <aside className="vn-prop" data-prop={type}>
    <strong>{type === 'call' && <PhoneCall />}{type === 'mail' && <Mail />}{type === 'error' && <AlertTriangle />}
      {type === 'message' && <MessageCircle />}{title}</strong>
    {type === 'message' && <span>对方正在输入…</span>}
    <p>{body}</p>
    {type === 'message' && <small>已读</small>}
    {type === 'error' && <small>剧情模拟</small>}
  </aside>;
}
