import React, { useState } from 'react';
import { QQFriend } from '../../types/qq';
import { QQAvatar, QQLevelIcons, QQVipIcon } from '../icons/QQIcons';
import { soundEngine } from '../../utils/sound';

const CANDIDATE_NETIZENS: Omit<QQFriend, 'unreadCount'>[] = [
  {
    id: 'f-new-1',
    qqNumber: '80802010',
    nickname: '╰☆烟花易冷☆╮',
    signature: '听着周杰伦的新歌，怀念那年的夏天...',
    avatarId: 60,
    status: 'online',
    group: '我的好友',
    level: 28,
    isVip: true,
    vipLevel: 4,
    hasQZoneUpdate: true,
    personality: 'emo',
    qqShowOutfit: 'emo-prince',
  },
  {
    id: 'f-new-2',
    qqNumber: '131452010',
    nickname: '果冻布丁小公主',
    signature: '交朋友啦！互踩QQ空间，QQ农场互相浇水~',
    avatarId: 70,
    status: 'online',
    group: '我的好友',
    level: 19,
    hasQZoneUpdate: true,
    personality: 'qzone',
    qqShowOutfit: 'sweet-pink',
  },
  {
    id: 'f-new-3',
    qqNumber: '43992010',
    nickname: '跑跑卡丁车车神',
    signature: '城镇高速公路 L2 专业漂移，求对手！',
    avatarId: 80,
    status: 'qme',
    group: '我的好友',
    level: 34,
    isVip: true,
    vipLevel: 5,
    personality: 'gamer',
    qqShowOutfit: 'cyber-gamer',
  },
];

interface QQFindDialogProps {
  existingIds: string[];
  onAddFriend: (friend: QQFriend) => void;
  onClose: () => void;
}

export const QQFindDialog: React.FC<QQFindDialogProps> = ({ existingIds, onAddFriend, onClose }) => {
  const [query, setQuery] = useState('');
  const [addedMsg, setAddedMsg] = useState('');

  const list = CANDIDATE_NETIZENS.filter(
    (c) =>
      !query.trim() ||
      c.nickname.toLowerCase().includes(query.toLowerCase()) ||
      c.qqNumber.includes(query.trim())
  );

  const handleAdd = (cand: Omit<QQFriend, 'unreadCount'>) => {
    if (existingIds.includes(cand.id)) return;
    onAddFriend({ ...cand, unreadCount: 0 });
    soundEngine.playQQOnlineKnock();
    setAddedMsg(`已成功将 “${cand.nickname}” 添加到 [我的好友]！`);
  };

  return (
    <div style={{ flex: 1, padding: 12, background: 'rgba(235, 247, 255, 0.94)', display: 'flex', flexDirection: 'column', gap: 10, borderRadius: '0 0 5px 5px' }}>
      <div style={{ fontWeight: 700, color: '#0E4480' }}>查找联系人</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          className="qq-input"
          placeholder="输入QQ号码或昵称关键字..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div style={{ flex: 1, background: '#FFF', border: '1px solid #82B5E0', overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {list.map((cand) => {
          const already = existingIds.includes(cand.id);
          return (
            <div
              key={cand.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: 6,
                border: '1px solid #DCEBFA',
                borderRadius: 3,
                background: '#F9FCFF',
              }}
            >
              <div style={{ border: '1px solid #82B5E0', borderRadius: 3, overflow: 'hidden' }}>
                <QQAvatar avatarId={cand.avatarId} size={38} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: cand.isVip ? '#D90000' : '#0A3B70', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>{cand.nickname}</span>
                  {cand.isVip && <QQVipIcon active level={cand.vipLevel || 3} size={12} />}
                  <span style={{ fontWeight: 400, fontSize: 11, color: '#666' }}>({cand.qqNumber})</span>
                </div>
                <QQLevelIcons level={cand.level} />
                <div style={{ fontSize: 11, color: '#557899', marginTop: 2 }}>{cand.signature}</div>
              </div>
              <button
                className={`qq2010-aio-btn ${already ? '' : 'is-default-focus'}`}
                disabled={already}
                onClick={() => handleAdd(cand)}
              >
                {already ? '已添加' : '+ 加为好友'}
              </button>
            </div>
          );
        })}
      </div>

      {addedMsg && <div style={{ color: '#008040', fontSize: 12, fontWeight: 700 }}>{addedMsg}</div>}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button className="qq2010-aio-btn" onClick={onClose}>
          关 闭
        </button>
      </div>
    </div>
  );
};
