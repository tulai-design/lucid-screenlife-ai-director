import StudioModal from './StudioModal';
import { AccountAvatar, useStudioWallet } from './TulaiOrders';
import { MemberIcon, type Member } from './CrewPortrait';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Activity, Check, ChevronDown, Pencil, Plus, Settings2, Trash2, UserRoundMinus, Layers, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SPECIALIST_ROLES, STUDIO_ROLES, type ModelProfile, type RoleSettings, type SpecialistRole, type StudioRole } from '../director/agentProtocol';
import { MAX_CHAT_TITLE_LENGTH } from './projectStore';

export { CrewPortrait, MemberIcon } from './CrewPortrait';

interface Props {
  title: string;
  showActions: boolean;
  members: SpecialistRole[];
  profiles: ModelProfile[];
  roles: RoleSettings;
  director: ModelProfile | undefined;
  working: ReadonlySet<StudioRole>;
  busy: boolean;
  liveOpen: boolean;
  worksOpen: boolean;
  workCount: number;
  onToggleWorks(): void;
  onToggleLive(): void;
  onInvite(member: SpecialistRole): Promise<void>;
  onRemoveMember(member: SpecialistRole): Promise<void>;
  onSettings(): void;
  onChatList(opener: HTMLButtonElement): void;
  onRename(title: string): Promise<unknown>;
  onDeleteChat(): void;
  detailsOpen: boolean;
  onDetailsOpenChange(open: boolean): void;
}

export default function StudioTeam({ title, showActions, members, profiles, roles, director, working, busy, liveOpen, worksOpen, workCount, onToggleWorks, onToggleLive, onInvite, onRemoveMember, onSettings, onChatList, onRename, onDeleteChat, detailsOpen: open, onDetailsOpenChange: setOpen }: Props) {
  const [membershipChange, setMembershipChange] = useState<SpecialistRole>();
  const [error, setError] = useState('');
  const [name, setName] = useState(title);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleButton = useRef<HTMLButtonElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!open) { setEditing(false); setError(''); } }, [open]);
  const user = useStudioWallet();
  const roster: Member[] = ['owner', 'director', ...members];
  const waiting = SPECIALIST_ROLES.filter(member => !members.includes(member));

  function modelFor(member: StudioRole) {
    const profileId = roles[member]?.profileId;
    return member !== 'director' && profileId ? profiles.find(model => model.id === profileId) : director;
  }

  async function changeMembership(member: SpecialistRole, change: (role: SpecialistRole) => Promise<void>) {
    if (membershipChange || busy) return;
    setError('');
    setMembershipChange(member);
    try {
      await change(member);
      requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLButtonElement>(
        change === onRemoveMember ? `[data-invite-member="${member}"]` : `[data-remove-member="${member}"]`,
      )?.focus());
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存群成员'); }
    finally { setMembershipChange(undefined); }
  }

  function finishRename() {
    setEditing(false);
    setError('');
    requestAnimationFrame(() => renameButton.current?.focus({ preventScroll: true }));
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = name.trim();
    if (!next || next === title || saving) return;
    setSaving(true);
    setError('');
    try { await onRename(next); finishRename(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法重命名对话'); }
    finally { setSaving(false); }
  }

  return <header className="studio-team-bar">
    <div className="studio-team-bar-inner">
      <h1 className="studio-team-title">
        <Button ref={titleButton} variant="ghost" size="sm" className="studio-team-title-trigger" title={`${title} · 查看本集对话`} aria-label={`${title}，查看本集对话`}
          onClick={event => onChatList(event.currentTarget)}>
          <span className="studio-team-title-text">{title}</span>
          <ChevronDown size={15} className="studio-chat-switch" aria-hidden="true" />
        </Button>
      </h1>
      <Dialog open={open} onOpenChange={next => { if (!saving) setOpen(next); }}>
        {(showActions || workCount > 0) && <div className="studio-team-actions" aria-label="对话成员与动态">
          {showActions && <>
            <DialogTrigger asChild>
              <Button variant="ghost" size="sm" className="studio-roster-trigger" data-can-invite={waiting.length > 0 || undefined}
                aria-label={`管理群成员（当前 ${roster.length} 人）`} title="管理群成员">
                <span className="studio-roster-list">
                  {roster.slice(1, 5).map(member => {
                    const label = member === 'owner' ? '你' : STUDIO_ROLES[member].name;
                    const active = member !== 'owner' && working.has(member);
                    return <span className="studio-roster-member" data-working={active} key={member} title={active ? `${label}正在处理` : label}>
                      <MemberIcon member={member} working={active} /><span className="studio-roster-label">{label}</span>
                    </span>;
                  })}
                  {roster.length > 5 && <span className="studio-roster-overflow">+{roster.length - 5}</span>}
                </span>
                <span className="creation-crew-label">制作组</span>
              </Button>
            </DialogTrigger>
            <Button variant="ghost" size="sm" className="studio-live-trigger" data-busy={working.size > 0 || undefined}
              title="成员工作" aria-label="成员工作" aria-expanded={liveOpen} onClick={onToggleLive}>
              <Activity size={16} aria-hidden="true" />

              {working.size > 0 && <span className="studio-live-dot" aria-hidden="true" />}
            </Button>
          </>}
          <Button variant="ghost" size="sm" className="creation-works-trigger" aria-label="本集作品" title="本集作品" aria-expanded={worksOpen} onClick={onToggleWorks}>
            <Layers /><span>本集作品</span><small>{workCount}</small>
          </Button>
        </div>}
      <StudioModal ref={dialogRef} fallbackFocus={titleButton} className="studio-members-dialog" showCloseButton={!saving}
        onEscapeKeyDown={event => {
          if (!editing) return;
          event.preventDefault();
          if (!saving && !event.isComposing) finishRename();
        }}>
        <DialogHeader>
          <DialogTitle>群聊详情</DialogTitle>
          <DialogDescription className="sr-only">管理「{title}」的成员和对话名称</DialogDescription>
          {editing ? <form className="studio-chat-name-form" onSubmit={event => void rename(event)}>
            <Input id="studio-chat-name" aria-label="对话名称" maxLength={MAX_CHAT_TITLE_LENGTH} value={name} required autoFocus
              disabled={saving} onChange={event => setName(event.target.value)} />
            <Button variant="ghost" type="button" size="icon" aria-label="取消重命名" disabled={saving} onClick={finishRename}><X /></Button>
            <Button type="submit" size="icon" aria-label="保存对话名称" disabled={!name.trim() || name.trim() === title || saving}><Check /></Button>
          </form> : <Button ref={renameButton} className="studio-chat-rename" variant="ghost" aria-label="重命名对话" title={title}
            onClick={() => { setName(title); setEditing(true); setError(''); }}>
            <span>{title}</span><Pencil aria-hidden="true" />
          </Button>}
        </DialogHeader>
        <div className="studio-modal-body">
          {waiting.length > 0 && <section className="studio-invite-list" aria-label="可邀请的成员">
            <h3>邀请成员</h3>
            <div>{waiting.map(member => <Button key={member} variant="ghost" aria-label={`邀请${STUDIO_ROLES[member].name}`}
              data-invite-member={member} aria-busy={membershipChange === member} title={busy ? '本轮结束后可邀请成员' : STUDIO_ROLES[member].description}
              disabled={busy || Boolean(membershipChange)} onClick={() => void changeMembership(member, onInvite)}>
              <span className="studio-crew-portrait" data-role={member}>
                <MemberIcon member={member} /><span className="studio-crew-role" aria-hidden="true"><Plus /></span>
              </span>
              {membershipChange === member ? '邀请中' : STUDIO_ROLES[member].name}
            </Button>)}</div>
          </section>}
          <h3>群成员 <span>{roster.length}</span></h3>
          <ul className="studio-members-list" aria-label="已加入的成员">
            {roster.map(member => {
              if (member === 'owner' && user) return <li key={member}>
                <AccountAvatar user={user} />
                <div><strong title={user.nickname}>{user.nickname}</strong><small>群主 · 你</small></div>
              </li>;
              const role = member === 'owner' ? undefined : STUDIO_ROLES[member];
              const profile = member === 'owner' ? undefined : modelFor(member);
              const active = member !== 'owner' && working.has(member);
              return <li key={member}><MemberIcon member={member} working={active} /><div><strong>{role?.name ?? '你'}</strong>
                <small>{member === 'owner' ? '群主' : member === 'director' ? '管理员' : role?.description}{profile && ` · ${profile.label}`}</small></div>
                {active && <span className="studio-member-joined" role="status">处理中</span>}
                {member !== 'owner' && member !== 'director' && <Button variant="ghost" size="icon" className="studio-member-remove"
                  data-remove-member={member} aria-busy={membershipChange === member} aria-label={`移出${role?.name}`} title={busy ? '本轮结束后可移出成员' : `移出${role?.name}`} disabled={busy || Boolean(membershipChange)}
                  onClick={() => void changeMembership(member, onRemoveMember)}>
                  <UserRoundMinus size={15} aria-hidden="true" />
                </Button>}
              </li>;
            })}
          </ul>
        </div>
        {error && <p role="alert" className="studio-dialog-error">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" disabled={saving} onClick={() => { setOpen(false); onSettings(); }}><Settings2 /> 角色与模型</Button>
          <Button variant="ghost" className="studio-danger-ghost" disabled={busy || saving || Boolean(membershipChange)} onClick={() => { setOpen(false); onDeleteChat(); }}><Trash2 /> 删除对话</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>
    </div>
  </header>;
}
