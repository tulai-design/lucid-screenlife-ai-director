import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { memberTaskStatus, type MemberTask } from './memberWork';
import type { ProjectMessage } from './projectStore';

const priority = { attention: 0, active: 1, finished: 2 };
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' });

export default function StudioLaneTasks({ name, tasks, running, onSelect }: {
  name: string;
  tasks: MemberTask[];
  running: boolean;
  onSelect(id: string): void;
}) {
  const [expanded, setExpanded] = useState<string>();
  const ordered = tasks.map(task => ({ ...task, status: memberTaskStatus(task.attempts[0], running) }))
    .sort((a, b) => priority[a.status.state] - priority[b.status.state] ||
      (b.attempts[0].startedAt ?? 0) - (a.attempts[0].startedAt ?? 0));

  function metadata(message: ProjectMessage, status: ReturnType<typeof memberTaskStatus>) {
    return <span className="studio-lane-task-meta">
      <span data-task-state={status.state}>{status.label}</span>
      {message.startedAt !== undefined && <time dateTime={new Date(message.startedAt).toISOString()}>{clock.format(message.startedAt)}</time>}
    </span>;
  }

  return <div className="studio-lane-tasks" role="region" aria-label={`${name}派工记录`} tabIndex={0}>
    <ul>
      {ordered.map(({ id, attempts, status }) => {
        const latest = attempts[0];
        const label = latest.task || latest.handoff?.envelope.objective || `${name}的工作记录`;
        const open = expanded === id;
        return <li key={id}>
          <div className="studio-lane-task-row">
            <Button variant="ghost" className="studio-lane-task" title={label} onClick={() => onSelect(latest.id)}>
              <span className="studio-lane-task-name">{label}</span>{metadata(latest, status)}<ChevronRight size={13} aria-hidden="true" />
            </Button>
            {attempts.length > 1 && <Button variant="ghost" size="xs" className="studio-lane-attempt-toggle"
              aria-label={`${label}，${attempts.length} 次尝试`} aria-expanded={open} onClick={() => setExpanded(open ? undefined : id)}>
              {attempts.length} 次<ChevronDown size={12} aria-hidden="true" />
            </Button>}
          </div>
          {open && <ul className="studio-lane-attempts" aria-label="尝试记录">
            {attempts.map((attempt, index) => <li key={attempt.id}>
              <Button variant="ghost" className="studio-lane-task" onClick={() => onSelect(attempt.id)}>
                <span className="studio-lane-task-name">第 {attempt.handoff?.envelope.attempt ?? attempts.length - index} 次尝试</span>
                {metadata(attempt, memberTaskStatus(attempt, running))}
              </Button>
            </li>)}
          </ul>}
        </li>;
      })}
    </ul>
  </div>;
}
