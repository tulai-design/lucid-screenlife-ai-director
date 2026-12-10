import { useState, type FormEvent } from 'react';
import Avatar from 'boring-avatars';
import { Activity, ChevronDown, Pencil, Settings2, UserRoundPlus, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SPECIALIST_ROLES, STUDIO_ROLES, type ModelProfile, type RoleSettings, type SpecialistRole, type StudioRole } from '../director/agentProtocol';
import { MAX_CHAT_TITLE_LENGTH } from './projectStore';

type Member = StudioRole | 'owner';
const AVATARS: Record<Member, { seed: string; colors: string[] }> = {
  owner: { seed: 'Studio Host', colors: ['#e9e7e2', '#a9a59a', '#7f8794', '#d7dce3', '#f6eee3'] },
  director: { seed: 'Scene Director', colors: ['#9fbdf1', '#3860ab', '#d3e2fa', '#5479cf', '#b6cde8'] },
  writer: { seed: 'Dialogue Writer', colors: ['#b98ee6', '#ece0f9', '#7854a1', '#e2c3f1', '#916eb7'] },
  visual: { seed: 'Visual Artist', colors: ['#7bc8b9', '#cfede3', '#29786c', '#aedbcb', '#54a38e'] },
  script: { seed: 'Script Editor', colors: ['#f3c385', '#fae3c7', '#ac6727', '#edaa66', '#e28a41'] },
};

export function MemberIcon({ member, working = false }: { member: Member; working?: boolean }) {
  const { seed, colors } = AVATARS[member];
  return <span className="studio-member-icon" data-member={member} data-working={working} aria-hidden="true">
    <Avatar name={seed} colors={colors} variant={member === 'owner' ? 'marble' : 'beam'} size="100%" />
    {working && <span className="studio-member-presence" />}
  </span>;
}

interface Props {
  title: string;
  members: SpecialistRole[];
  profiles: ModelProfile[];
  roles: RoleSettings;
  director: ModelProfile | undefined;
  working: ReadonlySet<StudioRole>;
  busy: boolean;
  liveOpen: boolean;
  onToggleLive(): void;
  onInvite(member: SpecialistRole): Promise<void>;
  onSettings(): void;
  onChatList(opener: HTMLButtonElement): void;
  onRename(title: string): Promise<unknown>;
}

export default function StudioTeam({ title, members, profiles, roles, director, working, busy, liveOpen, onToggleLive, onInvite, onSettings, onChatList, onRename }: Props) {
  const [open, setOpen] = useState(false);
  const [inviting, setInviting] = useState<SpecialistRole>();
  const [error, setError] = useState('');
  const [name, setName] = useState(title);
  const [saving, setSaving] = useState(false);
  const roster: Member[] = ['owner', 'director', ...members];
  const waiting = SPECIALIST_ROLES.filter(member => !members.includes(member));

  function modelFor(member: StudioRole) {
    const profileId = roles[member]?.profileId;
    return member !== 'director' && profileId ? profiles.find(model => model.id === profileId) : director;
  }

  async function invite(member: SpecialistRole) {
    if (inviting || busy) return;
    setError('');
    setInviting(member);
    try { await onInvite(member); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存群成员'); }
    finally { setInviting(undefined); }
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
    <div className="studio-team-title"><h1 title={title}>{title}</h1>
      <Button variant="ghost" size="icon-sm" className="studio-chat-switch" aria-label="查看本集对话" title="查看本集对话" onClick={event => onChatList(event.currentTarget)}><ChevronDown size={16} /></Button>
    </div>
    <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) { setName(title); setError(''); } }}>
      <div className="studio-team-roster" aria-label="对话成员">
        {roster.map(member => {
          const label = member === 'owner' ? '你' : STUDIO_ROLES[member].name;
          const active = member !== 'owner' && working.has(member);
          return <span className="studio-roster-member" data-working={active} key={member} title={active ? `${label}正在处理` : label}>
            <MemberIcon member={member} working={active} /><span className="studio-roster-label">{label}</span>
          </span>;
        })}
        <DialogTrigger asChild><Button variant="ghost" size="icon-sm" className="studio-team-trigger" aria-label={waiting.length ? '管理和邀请群成员' : '管理群成员'} title="管理群成员">
          {waiting.length ? <UserRoundPlus size={17} /> : <UsersRound size={17} />}
        </Button></DialogTrigger>
        <Button variant="ghost" size="sm" className="studio-live-trigger" title="成员工作" aria-label="成员工作" aria-expanded={liveOpen} onClick={onToggleLive}>
          <Activity size={16} aria-hidden="true" /><span>成员工作</span>
        </Button>
      </div>
      <DialogContent className="studio-dialog studio-members-dialog">
        <DialogHeader>
          <DialogTitle>群聊详情</DialogTitle>
          <DialogDescription>成员和消息随当前对话保存。</DialogDescription>
        </DialogHeader>
        <form className="studio-chat-name-form" onSubmit={event => void rename(event)}>
          <Label htmlFor="studio-chat-name">对话名称</Label>
          <div><Input id="studio-chat-name" maxLength={MAX_CHAT_TITLE_LENGTH} value={name} required onChange={event => setName(event.target.value)} />
            <Button variant="outline" type="submit" size="sm" disabled={!name.trim() || name.trim() === title || saving}><Pencil size={14} /> 保存</Button></div>
        </form>
        <ul className="studio-members-list" aria-label="已加入的成员">
          {roster.map(member => {
            const role = member === 'owner' ? undefined : STUDIO_ROLES[member];
            const profile = member === 'owner' ? undefined : modelFor(member);
            const active = member !== 'owner' && working.has(member);
            return <li key={member}><MemberIcon member={member} working={active} /><div><strong>{role?.name ?? '你'}</strong>
              <small>{member === 'owner' ? '群主' : member === 'director' ? '管理员' : role?.description}{profile && ` · ${profile.label}`}</small></div>
              {active && <span className="studio-member-joined" role="status">处理中</span>}
            </li>;
          })}
        </ul>
        {waiting.length > 0 && <section className="studio-invite-list" aria-label="可邀请的成员">
          {waiting.map(member => <Button key={member} variant="outline" size="sm" aria-label={`邀请${STUDIO_ROLES[member].name}`}
            disabled={busy || Boolean(inviting)} onClick={() => void invite(member)}>
            <MemberIcon member={member} /> {inviting === member ? '邀请中' : `邀请${STUDIO_ROLES[member].name}`}
          </Button>)}
        </section>}
        {error && <p role="alert" className="studio-dialog-error">{error}</p>}
        <DialogFooter><Button variant="ghost" onClick={() => { setOpen(false); onSettings(); }}><Settings2 size={15} /> 角色与模型</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </header>;
}
