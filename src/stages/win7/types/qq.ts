export type QQStatus = 'online' | 'qme' | 'away' | 'busy' | 'dnd' | 'invisible' | 'offline';

export type QQ2010SkinId =
  | 'color_1'
  | 'color_2'
  | 'color_3'
  | 'color_4'
  | 'color_5'
  | 'color_6'
  | 'color_7'
  | 'color_8'
  | '1.45_9'
  | '1.45_6'
  | '1.45_4'
  | '1.45_5'
  | '1.45_10'
  | '1.45_1'
  | '1.45_2'
  | '1.45_3';

export interface QQ2010SkinInfo {
  id: QQ2010SkinId;
  name: string;
  kind: 'color' | 'image';
  darkText?: boolean;
  accent: string;
  gradient?: string;
  swatch?: string;
  headerOverlay: string;
}

export interface QQUserProfile {
  qqNumber: string;
  nickname: string;
  signature: string;
  avatarId: number; // Maps to real /qq2010/head/{id}.png
  avatarUrl?: string; // Optional custom avatar image URL (supports story-local ./assets/...)
  status: QQStatus;
  level: number;
  activeDays: number;
  isVip: boolean;
  vipLevel: number; // 1..6 -> /qq2010/ui/vip/vip{n}_new.png
  qqShowOutfit: string;
}

export interface QQFriend {
  id: string;
  qqNumber: string;
  nickname: string;
  remark?: string;
  signature: string;
  avatarId: number; // Real /qq2010/head/{id}.png
  avatarUrl?: string; // Optional custom avatar image URL (supports story-local ./assets/...)
  status: QQStatus;
  group: string;
  level: number;
  isVip?: boolean;
  vipLevel?: number;
  hasQZoneUpdate?: boolean;
  personality: 'emo' | 'gamer' | 'qzone' | 'olympic' | 'coder' | 'kefu' | 'chill';
  qqShowOutfit: string;
  unreadCount: number;
}

export interface QQGroupMember {
  nickname: string;
  qqNumber: string;
  avatarId: number;
  avatarUrl?: string;
  friendId?: string;
  role: 'owner' | 'admin' | 'member';
  online: boolean;
}

export interface QQGroup {
  id: string;
  groupNumber: string;
  name: string;
  notice: string;
  groupIcon: string; // e.g. /qq2010/group/normal_group_40.png
  onlineCount: number;
  totalCount: number;
  unreadCount: number;
  members: QQGroupMember[];
  scriptedRoster?: boolean;
}

export interface QQFontStyle {
  fontFamily: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export interface QQFileTransferInfo {
  fileName: string;
  fileSize?: string;
  progress: number;
  status: 'pending' | 'transferring' | 'done' | 'cancelled' | 'rejected';
}

export interface QQCallState {
  kind: 'voice' | 'video';
  state: 'ringing' | 'connected' | 'ended' | 'missed';
  incoming: boolean;
  durationText?: string;
  videoUrl?: string;
  note?: string;
}

export interface QQMessage {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  imageUrl?: string;
  fileTransfer?: QQFileTransferInfo;
  timestamp: string;
  type: 'text' | 'nudge' | 'system' | 'file';
  fontStyle?: QQFontStyle;
}

export interface QQEmoticon {
  id: number; // Maps directly to /qq2010/face/{id}.gif !
  code: string;
  label: string;
}
