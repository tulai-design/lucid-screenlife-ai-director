import { useAvatarMotion } from './useAvatarMotion';
import { ROLE_PRESETS } from '../director/crewProtocol';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Activity, ChevronDown, Settings2, Trash2, UserRoundMinus, UserRoundPlus, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SPECIALIST_ROLES, STUDIO_ROLES, type ModelProfile, type RoleSettings, type SpecialistRole, type StudioRole } from '../director/agentProtocol';
import { MAX_CHAT_TITLE_LENGTH } from './projectStore';

type Member = StudioRole | 'owner';

const GEL_PALETTES: Record<Member, { base: string; deep: string; shift: string; sheen: string; smile: string }> = {
  owner:           { base: '#d8e0ec', deep: '#8b97ad', shift: '#eef3fa', sheen: '#ffffff', smile: '#1f2937' },
  director:        { base: '#3b7bff', deep: '#2448c7', shift: '#a28bff', sheen: '#c9e0ff', smile: '#ffffff' },
  writer:          { base: '#9b5cff', deep: '#642ad4', shift: '#f57cd6', sheen: '#ecd2ff', smile: '#ffffff' },
  art_director:    { base: '#ec4899', deep: '#ba1c6a', shift: '#ffa470', sheen: '#ffd0e6', smile: '#ffffff' },
  cinematographer: { base: '#18b8f2', deep: '#0778b8', shift: '#8eb4ff', sheen: '#ccf4ff', smile: '#ffffff' },
  sound_designer:  { base: '#f97352', deep: '#c73e20', shift: '#ffd25a', sheen: '#ffe0cf', smile: '#ffffff' },
  script_engineer: { base: '#f5a623', deep: '#bd6d06', shift: '#ff9070', sheen: '#ffefc2', smile: '#ffffff' },
  qc_reviewer:     { base: '#12d3a8', deep: '#058a6d', shift: '#79c8ff', sheen: '#c8fff0', smile: '#ffffff' },
};

export function MemberIcon({ member, working = false, animated = false }: { member: Member; working?: boolean; animated?: boolean }) {
  const seed = member === 'owner' ? 'Studio Host' : ROLE_PRESETS[member].portrait.seed;
  const palette = GEL_PALETTES[member];
  const uid = useId().replace(/:/g, '');
  const ref = useRef<HTMLSpanElement>(null);
  useAvatarMotion(ref, animated && member !== 'owner', seed);
  return <span ref={ref} className="studio-member-icon" data-member={member} data-working={working} aria-hidden="true">
    <svg viewBox="0 0 36 36" width="100%" height="100%" fill="none">
      <defs>
        <radialGradient id={`g-base-${uid}`} cx="32%" cy="24%" r="76%">
          <stop offset="0%" stopColor={palette.sheen} />
          <stop offset="36%" stopColor={palette.base} />
          <stop offset="100%" stopColor={palette.deep} />
        </radialGradient>
        <radialGradient id={`g-shift-${uid}`} cx="78%" cy="82%" r="64%">
          <stop offset="0%" stopColor={palette.shift} stopOpacity="0.92" />
          <stop offset="65%" stopColor={palette.shift} stopOpacity="0.18" />
          <stop offset="100%" stopColor={palette.shift} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`g-spec-${uid}`} cx="32%" cy="22%" r="34%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.36" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g>
        <rect width="36" height="36" rx="18" fill={`url(#g-base-${uid})`} />
        <rect width="36" height="36" rx="18" transform="translate(0 0)" fill={`url(#g-shift-${uid})`} />
        <rect width="36" height="36" rx="18" fill={`url(#g-spec-${uid})`} />
        {member !== 'owner' && <g>
          <rect x="12.2" y="13.6" width="2.5" height="3.3" rx="1.25" fill={palette.smile} />
          <rect x="21.3" y="13.6" width="2.5" height="3.3" rx="1.25" fill={palette.smile} />
          <path d="M14.4 20.6c1.1 1.5 2.4 2.1 3.6 2.1s2.5-.6 3.6-2.1" stroke={palette.smile} strokeWidth="1.7" strokeLinecap="round" opacity="0.92" />
        </g>}
      </g>
    </svg>
    {working && <span className="studio-member-presence" />}
  </span>;
}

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

export default function StudioTeam({ title, showActions, members, profiles, roles, director, working, busy, liveOpen, onToggleLive, onInvite, onRemoveMember, onSettings, onChatList, onRename, onDeleteChat, detailsOpen: open, onDetailsOpenChange: setOpen }: Props) {
  const [membershipChange, setMembershipChange] = useState<SpecialistRole>();
  const [error, setError] = useState('');
  const [name, setName] = useState(title);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) { setName(title); setError(''); } }, [open, title]);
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
      )?.focus({ preventScroll: true }));
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存群成员'); }
    finally { setMembershipChange(undefined); }
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = name.trim();
    if (!next || next === title || saving) return;
    setSaving(true);
    setError('');
    try { await onRename(next); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法重命名对话'); }
    finally { setSaving(false); }
  }

  return <header className="studio-team-bar">
    <div className="studio-team-bar-inner">
      <h1 className="studio-team-title">
        <Button variant="ghost" size="sm" className="studio-team-title-trigger" title={`${title} · 查看本集对话`} aria-label={`${title}，查看本集对话`}
          onClick={event => onChatList(event.currentTarget)}>
          <span className="studio-team-title-text">{title}</span>
          <ChevronDown size={15} className="studio-chat-switch" aria-hidden="true" />
        </Button>
      </h1>
      <Dialog open={open} onOpenChange={setOpen}>
        {showActions && <div className="studio-team-actions" aria-label="对话成员与动态">
          <DialogTrigger asChild>
            <Button variant="ghost" size="sm" className="studio-roster-trigger" data-can-invite={waiting.length > 0 || undefined}
              aria-label={`管理群成员（当前 ${roster.length} 人）`} title="管理群成员">
              <span className="studio-roster-list">
                {roster.slice(0, 5).map(member => {
                  const label = member === 'owner' ? '你' : STUDIO_ROLES[member].name;
                  const active = member !== 'owner' && working.has(member);
                  return <span className="studio-roster-member" data-working={active} key={member} title={active ? `${label}正在处理` : label}>
                    <MemberIcon member={member} working={active} /><span className="studio-roster-label">{label}</span>
                  </span>;
                })}
                {roster.length > 5 && <span className="studio-roster-overflow">+{roster.length - 5}</span>}
              </span>
              <span className="studio-roster-action-icon" aria-hidden="true">
                {waiting.length ? <UserRoundPlus size={15} /> : <UsersRound size={15} />}
              </span>
            </Button>
          </DialogTrigger>
          <Button variant="ghost" size="sm" className="studio-live-trigger" data-busy={working.size > 0 || undefined}
            title="成员工作" aria-label="成员工作" aria-expanded={liveOpen} onClick={onToggleLive}>
            <Activity size={16} aria-hidden="true" />
            <span className="studio-live-label">成员工作</span>
            {working.size > 0 && <span className="studio-live-dot" aria-hidden="true" />}
          </Button>
        </div>}
      <DialogContent ref={dialogRef} className="studio-dialog studio-members-dialog">
        <DialogHeader>
          <DialogTitle>群聊详情</DialogTitle>
        </DialogHeader>
        <form className="studio-chat-name-form" onSubmit={event => void rename(event)}>
          <Label htmlFor="studio-chat-name">对话名称</Label>
          <div><Input id="studio-chat-name" maxLength={MAX_CHAT_TITLE_LENGTH} value={name} required onChange={event => setName(event.target.value)} />
            <Button variant="outline" type="submit" size="sm" disabled={!name.trim() || name.trim() === title || saving}>保存</Button></div>
        </form>
        <ul className="studio-members-list" aria-label="已加入的成员">
          {roster.map(member => {
            const role = member === 'owner' ? undefined : STUDIO_ROLES[member];
            const profile = member === 'owner' ? undefined : modelFor(member);
            const active = member !== 'owner' && working.has(member);
            return <li key={member}><MemberIcon member={member} working={active} /><div><strong>{role?.name ?? '你'}</strong>
              <small>{member === 'owner' ? '群主' : member === 'director' ? '管理员' : role?.description}{profile && ` · ${profile.label}`}</small></div>
              {active && <span className="studio-member-joined" role="status">处理中</span>}
              {member !== 'owner' && member !== 'director' && <Button variant="ghost" size="sm" className="studio-member-remove"
                data-remove-member={member} aria-label={`移出${role?.name}`} title={busy ? '本轮结束后可移出成员' : `移出${role?.name}`} disabled={busy || Boolean(membershipChange)}
                onClick={() => void changeMembership(member, onRemoveMember)}>
                <UserRoundMinus size={15} aria-hidden="true" /><span>{membershipChange === member ? '移出中' : '移出'}</span>
              </Button>}
            </li>;
          })}
        </ul>
        {waiting.length > 0 && <section className="studio-invite-list" aria-label="可邀请的成员">
          {waiting.map(member => <Button key={member} variant="outline" size="sm" aria-label={`邀请${STUDIO_ROLES[member].name}`}
            data-invite-member={member}
            disabled={busy || Boolean(membershipChange)} onClick={() => void changeMembership(member, onInvite)}>
            <MemberIcon member={member} /> {membershipChange === member ? '邀请中' : `邀请${STUDIO_ROLES[member].name}`}
          </Button>)}
        </section>}
        {error && <p role="alert" className="studio-dialog-error">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" className="studio-delete-skill studio-danger-ghost" disabled={busy} onClick={() => { setOpen(false); onDeleteChat(); }}><Trash2 size={14} /> 删除对话</Button>
          <Button variant="ghost" onClick={() => { setOpen(false); onSettings(); }}><Settings2 size={15} /> 角色与模型</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </div>
  </header>;
}
