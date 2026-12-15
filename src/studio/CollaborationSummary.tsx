import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { STUDIO_ROLES, isSpecialistRole } from '../director/agentProtocol';
import type { ProjectMessage } from './projectStore';
import { MemberIcon } from './StudioTeam';

export default function CollaborationSummary({ items, children }: { items: ProjectMessage[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const roles = [...new Set(items.map(row => row.member).filter(isSpecialistRole))];
  const names = roles.slice(0, 2).map(role => STUDIO_ROLES[role].name).join('、');
  return <div className="creation-collaboration">
    <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>{roles.slice(0, 3).map(role => <MemberIcon key={role} member={role} />)}</span>
      {names}{roles.length > 2 ? '等' : ''}已汇报 {items.length} 项工作<ChevronRight />
    </Button>
    {open && <div>{children}</div>}
  </div>;
}
