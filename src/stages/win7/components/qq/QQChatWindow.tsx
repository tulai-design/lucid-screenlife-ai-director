import React, { useEffect, useRef, useState } from 'react';
import { RiFileZipLine, RiPhoneFill, RiShieldUserFill, RiVidiconFill, RiVipCrownFill } from '@remixicon/react';
import { QQCallState, QQFontStyle, QQFriend, QQGroup, QQMessage, QQUserProfile } from '../../types/qq';
import { CLASSIC_QQ_EMOTICONS, EMOTICON_BY_CODE } from '../../data/qqData';
import { QQAvatar, QQEmoticonGif, QQShowCharacter, QQVipIcon } from '../icons/QQIcons';
import { AppId } from '../../types/os';

interface QQChatWindowProps {
  profile: QQUserProfile;
  targetType: 'friend' | 'group';
  friend?: QQFriend;
  group?: QQGroup;
  messages: QQMessage[];
  isTyping?: boolean;
  scrollLocked?: boolean;
  scrollToBottomSignal?: number;
  callState?: QQCallState | null;
  onCallAction?: (action: 'accept' | 'hangup') => void;
  onUnlockScroll?: () => void;
  onSendMessage: (text: string, fontStyle: QQFontStyle) => void;
  onSendNudge: () => void;
  onCycleMyOutfit: () => void;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onClose: () => void;
}

const FONT_COLORS = ['#000000', '#0000FF', '#CC0000', '#008000', '#800080', '#FF6600', '#008080'];

function messageFont(family?: string) {
  switch (family) {
    case 'Microsoft YaHei':
    case '微软雅黑':
    case 'SimHei':
    case '黑体':
      return '"Microsoft YaHei", SimSun, sans-serif';
    default:
      return 'SimSun, "Microsoft YaHei", serif';
  }
}

const renderRichText = (text: string) => {
  const parts = text.split(/(\[[^\]]+\])/g);
  return parts.map((part, idx) => {
    const emo = EMOTICON_BY_CODE.get(part);
    if (emo) {
      return <QQEmoticonGif key={idx} faceId={emo.id} label={emo.label} size={24} />;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

export const QQChatWindow: React.FC<QQChatWindowProps> = ({
  profile,
  targetType,
  friend,
  group,
  messages,
  isTyping,
  scrollLocked = false,
  scrollToBottomSignal = 0,
  callState = null,
  onCallAction,
  onUnlockScroll,
  onSendMessage,
  onSendNudge,
  onCycleMyOutfit,
  onOpenApp,
  onClose,
}) => {
  const [inputText, setInputText] = useState('');
  const [showEmoticons, setShowEmoticons] = useState(false);
  const [showFontBar, setShowFontBar] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showRightPane, setShowRightPane] = useState(true);
  const [showHistoryMode, setShowHistoryMode] = useState(false);
  const [sendByCtrlEnter, setSendByCtrlEnter] = useState(false);
  const [showSendMenu, setShowSendMenu] = useState(false);
  const [sendFocused, setSendFocused] = useState(true);
  const [hoverEmoLabel, setHoverEmoLabel] = useState('默认表情');
  const [fontStyle, setFontStyle] = useState<QQFontStyle>({
    fontFamily: 'SimSun',
    fontSize: 13,
    color: '#000000',
    bold: false,
    italic: false,
    underline: false,
  });

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const msgEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevMsgCountRef = useRef(messages.length);
  const [unreadWhileLocked, setUnreadWhileLocked] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);
  const activePeerId = targetType === 'friend' ? friend?.id : group?.id;

  useEffect(() => {
    if (callState?.state !== 'connected' || callState.durationText) {
      setCallSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [callState?.state, callState?.durationText]);

  const scrollMessagesToBottom = (smooth = true) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    if (smooth && typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    const added = Math.max(0, messages.length - prevMsgCountRef.current);
    prevMsgCountRef.current = messages.length;
    if (scrollLocked) {
      if (added > 0) setUnreadWhileLocked((prev) => prev + added);
      return;
    }
    setUnreadWhileLocked(0);
    scrollMessagesToBottom(true);
  }, [messages.length, isTyping, scrollLocked]);

  useEffect(() => {
    if (scrollToBottomSignal > 0) {
      setUnreadWhileLocked(0);
      scrollMessagesToBottom(true);
    }
  }, [scrollToBottomSignal]);

  const doSend = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onSendMessage(trimmed, fontStyle);
    setInputText('');
    setShowEmoticons(false);
    inputRef.current?.focus({ preventScroll: true });
  };

  const insertEmoticon = (code: string) => {
    setInputText((prev) => prev + code);
    setShowEmoticons(false);
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      if (sendByCtrlEnter) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          doSend();
        }
      } else if (!e.shiftKey) {
        e.preventDefault();
        doSend();
      }
    }
  };

  return (
    <div
      style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
      onClick={() => {
        setShowSendMenu(false);
        setShowColorMenu(false);
      }}
    >
      {/* ==================== Integrated ProfileFrame (Top-left on skin, flush beside SysButtons!) ==================== */}
      <div
        data-director-id="qq.chat.header"
        data-director-subid={
          (targetType === 'friend' ? friend?.id : group?.id)
            ? `qq.chat.header:${targetType === 'friend' ? friend?.id : group?.id}`
            : undefined
        }
        style={{
          height: 44,
          padding: '6px 96px 2px 8px',
          background: 'transparent',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexShrink: 0,
        }}
      >
        {/* ProfileHead: 38x38 official aio_head_normal.png glass frame wrapping 32x32 avatar! */}
        <div
          title={targetType === 'friend' ? '点击查看好友详细资料' : group?.name}
          onClick={() => targetType === 'friend' && friend && onOpenApp('qq-profile', { mode: 'friend', friendId: friend.id })}
          style={{
            width: 38,
            height: 38,
            padding: 3,
            backgroundImage: 'url(/qq2010/ui/chat/aio_head_normal.png)',
            backgroundSize: '100% 100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            position: 'relative',
            zIndex: 6,
            cursor: targetType === 'friend' ? 'pointer' : 'default',
          }}
        >
          <div style={{ width: 32, height: 32, borderRadius: 2, overflow: 'hidden', background: '#FFF' }}>
            {targetType === 'friend' ? (
              <QQAvatar avatarId={friend?.avatarId || 1} avatarUrl={friend?.avatarUrl} size={32} />
            ) : (
              <img src={group?.groupIcon || '/qq2010/group/normal_group_40.png'} alt="" style={{ width: 32, height: 32, display: 'block' }} />
            )}
          </div>
        </div>

        {/* ProfileFirst + ProfileSecond */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, position: 'relative', zIndex: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {targetType === 'friend' && friend?.isVip && (
              <QQVipIcon active level={friend.vipLevel || 3} size={13} />
            )}
            <span
              style={{
                fontWeight: 700,
                fontSize: 12,
                color: '#062C59',
                textShadow: '0 1px 2px rgba(255,255,255,0.9)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {targetType === 'friend'
                ? `${friend?.nickname} (${friend?.qqNumber})`
                : `${group?.name} (${group?.groupNumber})`}
            </span>
            {isTyping && (
              <span
                data-director-id="qq.chat.typing"
                style={{ fontSize: 11, color: '#0F4F8F', fontStyle: 'italic', textShadow: '0 1px 1px rgba(255,255,255,0.85)' }}
              >
                对方正在输入...
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#1D446E', textShadow: '0 1px 1px rgba(255,255,255,0.8)' }}>
            <img
              src="/qq2010/ui/plugins/qzone.png"
              alt="空间"
              style={{ width: 13, height: 13, cursor: 'var(--w7-cur-pointer)' }}
              title="访问对方 QQ空间"
              onClick={() => onOpenApp('ie6', { url: 'http://qzone.qq.com' })}
            />
            <img src="/qq2010/ui/chat/aio_qzonecutline_normal.png" alt="" style={{ height: 11 }} />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {targetType === 'friend' ? friend?.signature : group?.notice}
            </span>
          </div>
        </div>
      </div>

      {/* ==================== TopToolbarFrame (1:1 Official QQ 2010 Transparent Toolbar over Skin!) ==================== */}
      <div
        style={{
          height: 36,
          padding: '0 6px 2px 6px',
          background: 'transparent',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          flexShrink: 0,
        }}
      >
        {targetType === 'friend' ? (
          <>
            <button
              className="qq2010-toptool-btn"
              title="开始视频会话"
              onClick={() => onSendMessage('[微笑] 正在邀请您进行视频会话...', fontStyle)}
            >
              <img src="/qq2010/ui/chat/aio_top_video.png" alt="视频" style={{ width: 24, height: 24 }} />
              <img src="/qq2010/ui/chat/ChatFrame_topbar_combobutton_arrow.png" alt="" style={{ width: 7, height: 5 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="开始语音通话"
              onClick={() => onSendMessage('[微笑] 正在邀请您进行语音通话...', fontStyle)}
            >
              <img src="/qq2010/ui/chat/aio_top_audio.png" alt="语音" style={{ width: 24, height: 24 }} />
              <img src="/qq2010/ui/chat/ChatFrame_topbar_combobutton_arrow.png" alt="" style={{ width: 7, height: 5 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="传送文件"
              onClick={() => onSendMessage('向您发送文件：周杰伦-烟花易冷.mp3 (4.5MB)', fontStyle)}
            >
              <img src="/qq2010/ui/chat/aio_toobar_send.png" alt="传文件" style={{ width: 24, height: 24 }} />
              <img src="/qq2010/ui/chat/ChatFrame_topbar_combobutton_arrow.png" alt="" style={{ width: 7, height: 5 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="发送手机短信"
              onClick={() => onSendMessage('[微笑] 向您的手机发送了一条免费短信！', fontStyle)}
            >
              <img src="/qq2010/ui/chat/aio_top_mobile.png" alt="手机短信" style={{ width: 24, height: 24 }} />
              <img src="/qq2010/ui/chat/ChatFrame_topbar_combobutton_arrow.png" alt="" style={{ width: 7, height: 5 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="发送电子邮件"
              onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}
            >
              <img src="/qq2010/ui/chat/aio_toobar_mail.png" alt="邮件" style={{ width: 24, height: 24 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="邀请多人讨论"
              onClick={() => onSendMessage('[呲牙] 邀请大家一起建个讨论组聊聊吧！', fontStyle)}
            >
              <img src="/qq2010/ui/chat/aio_toobar_add.png" alt="邀请" style={{ width: 24, height: 24 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="应用"
              onClick={() => onOpenApp('ie6', { url: 'http://qzone.qq.com' })}
            >
              <img src="/qq2010/ui/chat/aio_toobar_app.png" alt="应用" style={{ width: 24, height: 24 }} />
              <img src="/qq2010/ui/chat/ChatFrame_topbar_combobutton_arrow.png" alt="" style={{ width: 7, height: 5 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="娱乐/游戏"
              onClick={() => onOpenApp('minesweeper')}
            >
              <img src="/qq2010/ui/chat/aio_toobar_game.png" alt="游戏" style={{ width: 24, height: 24 }} />
              <img src="/qq2010/ui/chat/ChatFrame_topbar_combobutton_arrow.png" alt="" style={{ width: 7, height: 5 }} />
            </button>
            <button
              className="qq2010-toptool-btn"
              title="远程协助"
              onClick={() => onSendMessage('[酷] 请求远程协助控制您的桌面...', fontStyle)}
            >
              <img src="/qq2010/ui/chat/aio_top_remote.png" alt="远程协助" style={{ width: 24, height: 24 }} />
              <img src="/qq2010/ui/chat/ChatFrame_topbar_combobutton_arrow.png" alt="" style={{ width: 7, height: 5 }} />
            </button>
          </>
        ) : (
          <>
            <button className="qq2010-toptool-btn" title="群空间" onClick={() => onOpenApp('ie6', { url: 'http://qzone.qq.com' })}>
              <img src="/qq2010/ui/plugins/qzone.png" alt="群空间" style={{ width: 22, height: 22 }} />
            </button>
            <button className="qq2010-toptool-btn" title="群共享" onClick={() => onSendMessage('向群共享上传了：2010暑期聚会照片.zip', fontStyle)}>
              <img src="/qq2010/ui/chat/aio_top_hand.png" alt="群共享" style={{ width: 24, height: 24 }} />
            </button>
            <button className="qq2010-toptool-btn" title="群邮件" onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}>
              <img src="/qq2010/ui/chat/aio_toobar_mail.png" alt="群邮件" style={{ width: 24, height: 24 }} />
            </button>
            <button className="qq2010-toptool-btn" title="群游戏" onClick={() => onOpenApp('minesweeper')}>
              <img src="/qq2010/ui/chat/aio_toobar_game.png" alt="群游戏" style={{ width: 24, height: 24 }} />
            </button>
          </>
        )}
      </div>

      {/* ==================== ChatFrameDockPanel: Left Flush Chat Stack + 6px Split + 144px PluginFrame ==================== */}
      <div className="qq-chat-main">
        {/* Left Chat Stack (Zero left margin, borderless ShowMsg + Quickbar + EditMsg + Theme-gradient Footer!) */}
        <div
          className="qq-chat-left"
          data-director-id="qq.chat.left"
          data-director-subid={
            (targetType === 'friend' ? friend?.id : group?.id)
              ? `qq.chat.left:${targetType === 'friend' ? friend?.id : group?.id}`
              : undefined
          }
        >
          {/* ShowMsgEditFrame + Docked FontSetFrame (height=32px) */}
          <div className="qq-chat-msg-wrap" style={{ position: 'relative' }}>
            {callState && (
              <div
                data-director-id="qq.call.panel"
                data-director-subid={activePeerId ? `qq.call.panel:${activePeerId}` : undefined}
                style={{
                  background: 'linear-gradient(180deg, #1E324B 0%, #152336 100%)',
                  color: '#EAF3FF',
                  borderBottom: '1px solid #304E73',
                  padding: callState.kind === 'video' && callState.state === 'connected' ? '8px 10px' : '7px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    {callState.kind === 'video' ? <RiVidiconFill size={16} color="#63B8FF" /> : <RiPhoneFill size={15} color="#5CE08C" />}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {callState.kind === 'video' ? '视频通话' : '语音通话'} · {friend?.nickname || group?.name || '对方'}
                      </div>
                      <div style={{ fontSize: 11, color: '#9FC2E6' }}>
                        {callState.state === 'ringing' && (callState.incoming ? '对方邀请您通话...' : '正在等待对方接受...')}
                        {callState.state === 'connected' && (callState.durationText || `${String(Math.floor(callSeconds / 60)).padStart(2, '0')}:${String(callSeconds % 60).padStart(2, '0')}`)}
                        {callState.state === 'ended' && `通话已结束${callState.durationText ? ` (${callState.durationText})` : ''}`}
                        {callState.state === 'missed' && '未接听'}
                        {callState.note ? ` · ${callState.note}` : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {callState.state === 'ringing' && callState.incoming && (
                      <button
                        type="button"
                        data-director-id="qq.call.accept"
                        data-director-subid={activePeerId ? `qq.call.accept:${activePeerId}` : undefined}
                        onClick={() => onCallAction?.('accept')}
                        style={{
                          padding: '3px 10px',
                          borderRadius: 3,
                          border: '1px solid #35A85C',
                          background: 'linear-gradient(180deg, #48C872 0%, #2C9B50 100%)',
                          color: '#FFF',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'var(--w7-cur-pointer)',
                        }}
                      >
                        接受
                      </button>
                    )}
                    {(callState.state === 'ringing' || callState.state === 'connected') && (
                      <button
                        type="button"
                        data-director-id="qq.call.hangup"
                        data-director-subid={activePeerId ? `qq.call.hangup:${activePeerId}` : undefined}
                        onClick={() => onCallAction?.('hangup')}
                        style={{
                          padding: '3px 10px',
                          borderRadius: 3,
                          border: '1px solid #C03832',
                          background: 'linear-gradient(180deg, #E2544E 0%, #BA2F29 100%)',
                          color: '#FFF',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'var(--w7-cur-pointer)',
                        }}
                      >
                        {callState.state === 'ringing' && callState.incoming ? '拒绝' : '挂断'}
                      </button>
                    )}
                  </div>
                </div>
                {callState.kind === 'video' && callState.state === 'connected' && callState.videoUrl && (
                  <div style={{ borderRadius: 3, overflow: 'hidden', background: '#070A0F', border: '1px solid #355780', maxHeight: 148 }}>
                    <video src={callState.videoUrl} autoPlay loop muted playsInline style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }} />
                  </div>
                )}
              </div>
            )}
            <div
              ref={messagesContainerRef}
              data-director-id="qq.chat.messages"
              data-director-subid={
                (targetType === 'friend' ? friend?.id : group?.id)
                  ? `qq.chat.messages:${targetType === 'friend' ? friend?.id : group?.id}`
                  : undefined
              }
              className="qq-chat-messages"
              onClick={() => setShowEmoticons(false)}
            >
              {messages.length === 0 && (
                <div className="qq-msg-system">
                  您与 {targetType === 'friend' ? friend?.nickname : group?.name} 正在使用腾讯 QQ 2010 聊天
                </div>
              )}
              {messages.map((m, msgIndex) => {
                const isLastMsg = msgIndex === messages.length - 1;
                if (m.type === 'system' || m.type === 'nudge') {
                  return (
                    <div
                      key={m.id}
                      data-director-msg-id={m.id}
                      data-director-id={isLastMsg ? 'qq.chat.lastMsg' : undefined}
                      data-director-subid={isLastMsg && activePeerId ? `qq.chat.lastMsg:${activePeerId}` : undefined}
                      className="qq-msg-system"
                    >
                      {m.type === 'nudge' && (
                        <img
                          src="/qq2010/ui/chat/aio_quickbar_twitter.png"
                          alt=""
                          style={{ width: 14, height: 14, verticalAlign: 'middle', marginRight: 4 }}
                        />
                      )}
                      {m.content}
                    </div>
                  );
                }
                if (m.type === 'file' && m.fileTransfer) {
                  const ft = m.fileTransfer;
                  const statusMap: Record<typeof ft.status, { text: string; color: string }> = {
                    pending: { text: '等待对方/您接收', color: '#2B6CB0' },
                    transferring: { text: `正在传输 ${Math.round(ft.progress)}%`, color: '#1F73C8' },
                    done: { text: '文件传输完成', color: '#1F8E48' },
                    cancelled: { text: '传输已取消', color: '#888888' },
                    rejected: { text: '已拒绝接收', color: '#C9302C' },
                  };
                  const st = statusMap[ft.status];
                  return (
                    <div
                      key={m.id}
                      data-director-msg-id={m.id}
                      data-director-id={isLastMsg ? 'qq.chat.lastMsg' : 'qq.file'}
                      data-director-subid={`qq.file:${m.id}`}
                      className="qq-msg-block"
                    >
                      <div className={`qq-msg-header ${m.senderId === 'me' ? 'me' : 'friend'}`}>
                        {m.senderName} &nbsp;{m.timestamp}
                      </div>
                      <div
                        style={{
                          marginTop: 3,
                          maxWidth: 276,
                          padding: '8px 10px',
                          background: '#F4F9FE',
                          border: '1px solid #BBD7F0',
                          borderRadius: 4,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 4,
                              background: '#E0EFFC',
                              border: '1px solid #B5D4F0',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <RiFileZipLine size={18} color="#2472C8" />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#1B2F47', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {ft.fileName}
                            </div>
                            <div style={{ fontSize: 11, color: '#61768D' }}>
                              {ft.fileSize || '未知大小'} · <span style={{ color: st.color }}>{st.text}</span>
                            </div>
                          </div>
                        </div>
                        {(ft.status === 'transferring' || ft.status === 'done') && (
                          <div style={{ marginTop: 6, height: 6, background: '#DFEAF5', borderRadius: 3, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${Math.max(0, Math.min(100, ft.progress))}%`,
                                height: '100%',
                                background: ft.status === 'done' ? '#36B368' : 'linear-gradient(90deg, #2E88E5, #5CB8FF)',
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }
                const isMe = m.senderId === 'me';
                const fs = m.fontStyle;
                return (
                  <div
                    key={m.id}
                    data-director-msg-id={m.id}
                    data-director-sent-from={isMe && activePeerId ? `qq.chat.input:${activePeerId}` : undefined}
                    data-director-id={isLastMsg ? 'qq.chat.lastMsg' : undefined}
                    data-director-subid={isLastMsg && activePeerId ? `qq.chat.lastMsg:${activePeerId}` : undefined}
                    className="qq-msg-block"
                  >
                    <div className={`qq-msg-header ${isMe ? 'me' : 'friend'}`}>
                      {m.senderName} &nbsp;{m.timestamp}
                    </div>
                    <div
                      className="qq-msg-content"
                      style={{
                        fontFamily: messageFont(fs?.fontFamily),
                        fontSize: fs?.fontSize || 13,
                        color: fs?.color || '#000000',
                        fontWeight: fs?.bold ? 700 : 400,
                        fontStyle: fs?.italic ? 'italic' : 'normal',
                        textDecoration: fs?.underline ? 'underline' : 'none',
                      }}
                    >
                      {m.content && <div>{renderRichText(m.content)}</div>}
                      {m.imageUrl && (
                        <div className="qq-msg-image-wrap">
                          <img
                            src={m.imageUrl}
                            alt=""
                            draggable={false}
                            className="qq-msg-image"
                            onLoad={() => {
                              if (!scrollLocked) scrollMessagesToBottom(true);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={msgEndRef} />
            </div>
            {scrollLocked && (unreadWhileLocked > 0 || isTyping) && (
              <button
                type="button"
                data-director-id="qq.chat.unreadBanner"
                data-director-subid={activePeerId ? `qq.chat.unreadBanner:${activePeerId}` : undefined}
                onClick={() => {
                  setUnreadWhileLocked(0);
                  onUnlockScroll?.();
                  scrollMessagesToBottom(true);
                }}
                style={{
                  position: 'absolute',
                  right: 12,
                  bottom: showFontBar ? 40 : 8,
                  zIndex: 10,
                  padding: '3px 10px',
                  fontSize: 11,
                  lineHeight: '16px',
                  color: '#17548E',
                  background: 'rgba(234, 245, 255, 0.96)',
                  border: '1px solid #96C2E8',
                  borderRadius: 12,
                  boxShadow: '0 2px 6px rgba(18, 60, 108, 0.16)',
                  cursor: 'var(--w7-cur-pointer)',
                }}
              >
                {unreadWhileLocked > 0
                  ? `↓ 有 ${unreadWhileLocked} 条新消息${isTyping ? ' · 对方正在输入...' : ''}`
                  : '↓ 对方正在输入...'}
              </button>
            )}

            {/* FontSet (Exact height=32px, using REAL Bold.png, Italic.png, underline.png, color.png!) */}
            {showFontBar && (
              <div
                style={{
                  height: 32,
                  padding: '0 6px',
                  background: '#E6F3FD',
                  borderTop: '1px solid #B7D5EE',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  position: 'relative',
                  flexShrink: 0,
                }}
              >
                <select
                  value={fontStyle.fontFamily}
                  onChange={(e) => setFontStyle((f) => ({ ...f, fontFamily: e.target.value }))}
                  style={{ width: 98, height: 20, fontSize: 11 }}
                >
                  <option value="SimSun">宋体</option>
                  <option value="Microsoft YaHei">微软雅黑</option>
                  <option value="SimHei">黑体</option>
                  <option value="KaiTi">楷体</option>
                </select>
                <select
                  value={fontStyle.fontSize}
                  onChange={(e) => setFontStyle((f) => ({ ...f, fontSize: Number(e.target.value) }))}
                  style={{ width: 48, height: 20, fontSize: 11 }}
                >
                  {[12, 13, 14, 16, 18].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className={`qq-tool-icon-btn ${fontStyle.bold ? 'active' : ''}`}
                  style={{ width: 22, padding: 0, justifyContent: 'center' }}
                  title="粗体"
                  onClick={() => setFontStyle((f) => ({ ...f, bold: !f.bold }))}
                >
                  <img src="/qq2010/ui/font/Bold.png" alt="粗体" style={{ width: 16, height: 16 }} />
                </button>
                <button
                  type="button"
                  className={`qq-tool-icon-btn ${fontStyle.italic ? 'active' : ''}`}
                  style={{ width: 22, padding: 0, justifyContent: 'center' }}
                  title="斜体"
                  onClick={() => setFontStyle((f) => ({ ...f, italic: !f.italic }))}
                >
                  <img src="/qq2010/ui/font/Italic.png" alt="斜体" style={{ width: 16, height: 16 }} />
                </button>
                <button
                  type="button"
                  className={`qq-tool-icon-btn ${fontStyle.underline ? 'active' : ''}`}
                  style={{ width: 22, padding: 0, justifyContent: 'center' }}
                  title="下划线"
                  onClick={() => setFontStyle((f) => ({ ...f, underline: !f.underline }))}
                >
                  <img src="/qq2010/ui/font/underline.png" alt="下划线" style={{ width: 16, height: 16 }} />
                </button>
                <button
                  type="button"
                  className={`qq-tool-icon-btn ${showColorMenu ? 'active' : ''}`}
                  style={{ width: 22, padding: 0, justifyContent: 'center' }}
                  title="字体颜色"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowColorMenu((v) => !v);
                  }}
                >
                  <img src="/qq2010/ui/font/color.png" alt="颜色" style={{ width: 16, height: 16 }} />
                </button>

                {showColorMenu && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: 'absolute',
                      left: 230,
                      bottom: 30,
                      background: '#FFF',
                      border: '1px solid #6BA6D9',
                      padding: 5,
                      display: 'flex',
                      gap: 4,
                      boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                    }}
                  >
                    {FONT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setFontStyle((f) => ({ ...f, color: c }));
                          setShowColorMenu(false);
                        }}
                        style={{
                          width: 16,
                          height: 16,
                          background: c,
                          border: fontStyle.color === c ? '2px solid #FF8800' : '1px solid #999',
                          cursor: 'var(--w7-cur-pointer)',
                          padding: 0,
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* QuickbarFrame (Exact height=26px, Exact button order & VertLines from Quickbar.json!) */}
          <div className="qq-chat-toolbar" style={{ height: 26 }}>
            <div className="qq-chat-tool-group">
              <button
                type="button"
                className={`qq-tool-icon-btn ${showFontBar ? 'active' : ''}`}
                title="字体选择工具栏"
                onClick={() => setShowFontBar((v) => !v)}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_font.png" alt="字体" style={{ width: 16, height: 16 }} />
              </button>
              <button
                type="button"
                className={`qq-tool-icon-btn ${showEmoticons ? 'active' : ''}`}
                title="选择表情"
                onClick={() => setShowEmoticons((v) => !v)}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_face.png" alt="表情" style={{ width: 16, height: 16 }} />
              </button>
              <button
                type="button"
                className="qq-tool-icon-btn"
                title="魔法表情"
                onClick={() => insertEmoticon('[玫瑰][爱心]')}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_richface.png" alt="魔法表情" style={{ width: 16, height: 16 }} />
              </button>
              {targetType === 'friend' && (
                <button
                  data-director-id="qq.chat.nudge"
                  type="button"
                  className="qq-tool-icon-btn"
                  title="向好友发送窗口抖动"
                  onClick={onSendNudge}
                >
                  <img src="/qq2010/ui/chat/aio_quickbar_twitter.png" alt="窗口抖动" style={{ width: 16, height: 16 }} />
                </button>
              )}

              {/* ChatFrame_VertLine: size=[2, 18] */}
              <div style={{ width: 1, height: 16, background: '#9DC5E8', margin: '0 2px' }} />

              <button
                type="button"
                className="qq-tool-icon-btn"
                title="发送图片"
                onClick={() => insertEmoticon('[西瓜][啤酒]')}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_sendpic.png" alt="图片" style={{ width: 16, height: 16 }} />
              </button>
              <button
                type="button"
                className="qq-tool-icon-btn"
                title="屏幕截图 (Ctrl+Alt+A)"
                onClick={() => onSendMessage('[酷] 给你发了一张 Windows 7 桌面截图！', fontStyle)}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_cut.png" alt="截屏" style={{ width: 16, height: 16 }} />
              </button>
              <button
                type="button"
                className="qq-tool-icon-btn"
                title="送礼物 / 涂鸦表情"
                onClick={() => insertEmoticon('[礼物][玫瑰]')}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_flirtationface.png" alt="礼物" style={{ width: 16, height: 16 }} />
              </button>
              <button
                type="button"
                className="qq-tool-icon-btn"
                title="切换聊天场景 / 我的QQ秀"
                onClick={onCycleMyOutfit}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_screen1.png" alt="场景" style={{ width: 16, height: 16 }} />
                <img src="/qq2010/ui/chat/aio_littletoolarrow_normal.png" alt="" style={{ width: 6, height: 4 }} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <div style={{ width: 1, height: 16, background: 'rgba(140, 180, 214, 0.7)', margin: '0 2px' }} />
              <button
                type="button"
                className={`qq-tool-icon-btn ${showHistoryMode ? 'active' : ''}`}
                data-director-id="qq.chat.history-toggle"
                data-director-subid={activePeerId ? `qq.chat.history-toggle:${activePeerId}` : undefined}
                onClick={() => {
                  setShowRightPane(true);
                  setShowHistoryMode((v) => !v);
                }}
              >
                <img src="/qq2010/ui/chat/aio_quickbar_register.png" alt="记录" style={{ width: 15, height: 15 }} />
                <span>消息记录</span>
                <img src="/qq2010/ui/chat/aio_littletoolarrow_normal.png" alt="" style={{ width: 6, height: 4 }} />
              </button>
            </div>

            {/* REAL 60-GIF Emoticon Picker */}
            {showEmoticons && (
              <div className="qq-emoticon-picker" onClick={(e) => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5, fontSize: 11, color: '#1458A3' }}>
                  <b>默认表情</b>
                  <span>{hoverEmoLabel}</span>
                </div>
                <div className="qq-emoticon-grid">
                  {CLASSIC_QQ_EMOTICONS.map((emo) => (
                    <button
                      key={emo.id}
                      type="button"
                      className="qq-emoticon-cell"
                      title={`${emo.label} ${emo.code}`}
                      onMouseEnter={() => setHoverEmoLabel(`${emo.label} ${emo.code}`)}
                      onClick={() => insertEmoticon(emo.code)}
                    >
                      <QQEmoticonGif faceId={emo.id} label={emo.label} size={24} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* EditMsgEditFrame (Exact height=95px, borderless, flush left!) */}
          <textarea
            ref={inputRef}
            data-director-id="qq.chat.input"
            data-director-subid={
              (targetType === 'friend' ? friend?.id : group?.id)
                ? `qq.chat.input:${targetType === 'friend' ? friend?.id : group?.id}`
                : undefined
            }
            className="qq-chat-input"
            style={{
              height: 92,
              fontFamily: messageFont(fontStyle.fontFamily),
              fontSize: fontStyle.fontSize,
              color: fontStyle.color,
              fontWeight: fontStyle.bold ? 700 : 400,
              fontStyle: fontStyle.italic ? 'italic' : 'normal',
              textDecoration: fontStyle.underline ? 'underline' : 'none',
            }}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onFocus={() => setSendFocused(true)}
            onKeyDown={handleKeyDown}
          />

          {/* FunButtonAndBottom (height=32px, bottom-to-top theme gradient, silvery-gray buttons with blue inner+outer glow on focus!) */}
          <div className="qq-chat-bottom">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                data-director-id="qq.chat.close"
                type="button"
                className="qq2010-aio-btn"
                onFocus={() => setSendFocused(false)}
                onClick={onClose}
              >
                关闭(C)
              </button>

              {/* Official QQ 2010 Split Send Button using real aiobtn_normal / aiobtn_fouce / aiobtn_right_normal sprites! */}
              <div className={`qq2010-aio-send-group ${sendFocused ? 'is-focused' : ''}`}>
                <button
                  data-director-id="qq.chat.send"
                  type="button"
                  className="qq2010-aio-send-main"
                  onFocus={() => setSendFocused(true)}
                  onClick={doSend}
                >
                  发送(S)
                </button>
                <button
                  type="button"
                  className="qq2010-aio-send-drop"
                  title="选择发送快捷键"
                  onFocus={() => setSendFocused(true)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSendMenu((v) => !v);
                  }}
                />

                {showSendMenu && (
                  <div
                    className="qq-status-menu"
                    style={{ position: 'absolute', right: 0, bottom: 26, width: 162 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div
                      className="qq-status-menu-item"
                      onClick={() => {
                        setSendByCtrlEnter(false);
                        setShowSendMenu(false);
                      }}
                    >
                      <span>{!sendByCtrlEnter ? '✓' : '　'}</span>
                      <span>按Enter键发送消息</span>
                    </div>
                    <div
                      className="qq-status-menu-item"
                      onClick={() => {
                        setSendByCtrlEnter(true);
                        setShowSendMenu(false);
                      }}
                    >
                      <span>{sendByCtrlEnter ? '✓' : '　'}</span>
                      <span>按Ctrl+Enter键发送消息</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* SpliteFrame: Exact 6px frosted splitter from ChatFrame.json */}
        <div
          className="qq-chat-splitter"
          title={showRightPane ? '收起侧边栏' : '展开侧边栏'}
          onClick={() => setShowRightPane((v) => !v)}
        >
          <img
            src={showRightPane ? '/qq2010/ui/chat/aio_flexright_normal.png' : '/qq2010/ui/chat/aio_flexleft_normal.png'}
            alt="切换侧栏"
            style={{ width: 6, height: 48, objectFit: 'contain' }}
          />
        </div>

        {/* PluginFrame: Exact width=144px from ChatFrame.json (official frosted QQShow sidebar, no text headers!) */}
        {showRightPane && (
          <div className="qq-chat-right">
            {showHistoryMode ? (
              <div className="qq-show-card" data-director-id="qq.chat.history-panel"
                data-director-subid={activePeerId ? `qq.chat.history-panel:${activePeerId}` : undefined} style={{ padding: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, color: '#1458A3', borderBottom: '1px solid #C6DEF5', paddingBottom: 4, marginBottom: 6 }}>
                  <span>记录 ({messages.length})</span>
                  <span
                    className="qq-link"
                    style={{ fontSize: 10, fontWeight: 400 }}
                    onClick={() =>
                      onOpenApp('qq-msgmgr', {
                        initialTargetId: targetType === 'friend' ? friend?.id : group?.id,
                      })
                    }
                  >
                    消息管理器
                  </span>
                </div>
                <div style={{ flex: 1, overflowY: 'auto', fontSize: 11, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {messages.map((m) => (
                    <div key={m.id} style={{ borderBottom: '1px dotted #DCEBFA', paddingBottom: 4 }}>
                      <div style={{ color: m.senderId === 'me' ? '#008040' : '#0000FF' }}>
                        {m.senderName} {m.timestamp}
                      </div>
                      <div style={{ color: '#333' }}>{renderRichText(m.content)}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : targetType === 'friend' && friend ? (
              <>
                <div className="qq-show-card qq-show-card-friend">
                  <div className="qq-show-stage">
                    <QQShowCharacter outfit={friend.qqShowOutfit} name={friend.nickname.slice(0, 7)} />
                    {/* Official QQ 2010 overlaid translucent bottom icon strip (Com.Tencent.QQShow/Res/*) */}
                    <div className="qq-show-overlay-bar qq-show-overlay-visible">
                      <button
                        type="button"
                        className="qq-show-mini-btn qq-show-hover-only"
                        title="和好友的QQ秀互动"
                        onClick={() => onSendMessage('[玫瑰] 向你的QQ秀送出了一束鲜花！', fontStyle)}
                      >
                        <img src="/qq2010/ui/qqshow/QQshow_interaction.png" alt="互动" />
                      </button>
                      <button
                        type="button"
                        className="qq-show-mini-btn qq-show-hover-only"
                        title="和好友的QQ秀合影"
                        onClick={() => onSendMessage('[微笑] 咔嚓！拍下了一张QQ秀合影~', fontStyle)}
                      >
                        <img src="/qq2010/ui/qqshow/QQshowPhoto.png" alt="合影" />
                      </button>
                      <button
                        type="button"
                        className="qq-show-mini-btn"
                        title="去QQ秀商城查看TA的装扮"
                        onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}
                      >
                        <img src="/qq2010/ui/qqshow/QQShow_market.png" alt="商城" />
                      </button>
                      <button
                        type="button"
                        className="qq-show-mini-btn"
                        title="刷新对方QQ秀"
                        onClick={() => onSendNudge()}
                      >
                        <img src="/qq2010/ui/qqshow/refresh.png" alt="刷新" />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="qq-show-card qq-show-card-me">
                  <div
                    className="qq-show-stage"
                    style={{ cursor: 'var(--w7-cur-pointer)' }}
                    title="换装"
                    onClick={onCycleMyOutfit}
                  >
                    <QQShowCharacter outfit={profile.qqShowOutfit} name="我的QQ秀" />
                    {/* Hover-reveal translucent icon strip matching real QQ 2010 (aio_mouseover_bkg.png) */}
                    <div className="qq-show-overlay-bar qq-show-overlay-hover" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="qq-show-mini-btn"
                        title="一键换装"
                        onClick={onCycleMyOutfit}
                      >
                        <img src="/qq2010/ui/qqshow/QQshow_change.png" alt="换装" />
                      </button>
                      <button
                        type="button"
                        className="qq-show-mini-btn"
                        title="去QQ秀商城"
                        onClick={() => onOpenApp('ie6', { url: 'http://www.qq.com' })}
                      >
                        <img src="/qq2010/ui/qqshow/QQShow_market.png" alt="商城" />
                      </button>
                      <button
                        type="button"
                        className="qq-show-mini-btn"
                        title="刷新我的QQ秀"
                        onClick={onCycleMyOutfit}
                      >
                        <img src="/qq2010/ui/qqshow/refresh.png" alt="刷新" />
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              group && (
                <>
                  <div className="qq-show-card" style={{ flex: '0 0 112px' }}>
                    <div className="qq-show-bar" style={{ borderTop: 'none', borderBottom: '1px solid #A8D0F2', fontWeight: 700 }}>
                      <span>群公告</span>
                    </div>
                    <div style={{ padding: 6, fontSize: 11, color: '#2A4E75', lineHeight: 1.45, overflowY: 'auto' }}>
                      {group.notice}
                    </div>
                  </div>
                  <div className="qq-show-card">
                    <div className="qq-show-bar" style={{ borderTop: 'none', borderBottom: '1px solid #A8D0F2', fontWeight: 700 }}>
                      <span>群成员 ({group.onlineCount}/{group.totalCount})</span>
                    </div>
                    <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
                      {group.members.map((mem) => (
                        <div
                          key={mem.friendId ? `friend:${mem.friendId}` : `number:${mem.qqNumber}`}
                          data-director-subid={mem.friendId ? `qq.group.member:${group.id}:${mem.friendId}` : undefined}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 4px',
                            fontSize: 11,
                            color: mem.online ? '#111' : '#888',
                            opacity: mem.online ? 1 : 0.7,
                          }}
                        >
                          <span style={{ display: 'flex', filter: mem.online ? undefined : 'grayscale(1)' }}>
                            <QQAvatar avatarId={mem.avatarId} avatarUrl={mem.avatarUrl} size={18} />
                          </span>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            {mem.role === 'owner' ? (
                              <RiVipCrownFill size={12} color="#E69A00" />
                            ) : mem.role === 'admin' ? (
                              <RiShieldUserFill size={12} color="#2B8A3E" />
                            ) : null}
                            {mem.nickname}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
};
