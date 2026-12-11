import { useCallback, useState } from 'react';
import type { IslandTask, IslandTaskStatus } from '@/components/kokonutui/status-island';

export function useStudioNotices() {
  const [notices, setNotices] = useState<IslandTask[]>([]);
  const [pendingTasks, setPendingTasks] = useState<IslandTask[]>([]);
  const notify = useCallback((label: string, status: IslandTaskStatus = 'done') => {
    if (!label) return;
    setNotices(items => [
      ...items.filter(item => item.label !== label).slice(-11),
      { id: crypto.randomUUID(), label, status },
    ]);
  }, []);
  const dismiss = useCallback((id: string) => setNotices(items => items.filter(item => item.id !== id)), []);
  const beginTask = useCallback((label: string) => {
    const id = crypto.randomUUID();
    setPendingTasks(items => [...items, { id, label, status: 'running' }]);
    return () => setPendingTasks(items => items.filter(item => item.id !== id));
  }, []);
  return { notices, notify, dismiss, pendingTasks, beginTask };
}
