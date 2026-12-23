import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { creditText } from '../director/tulai';
import type { MediaTier } from '../director/tulaiMedia';
import { tulaiWorkspace, studioIdentity } from './demoConfig';
import { beginTulai } from './tulaiSession';
import { voiceReference } from './tulaiGenerationJobs';
import { generationTiers, message } from './tulaiGenerationClient';

export const voiceKey = (tier: MediaTier) => voiceReference(tier.id, tier.deliveryVersion);

export function useVoices() {
  const [items, setItems] = useState<MediaTier[]>();
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const authorized = tulaiWorkspace && !!studioIdentity()?.tasks;
  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    void generationTiers('speech', controller.signal).then(tiers => {
      if (!controller.signal.aborted) setItems(tiers.filter((tier): tier is MediaTier => 'kind' in tier));
    }).catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [authorized, revision]);
  return { items, error, authorized,
    authorize: () => void beginTulai(undefined, 'tasks').catch(failure => setError(message(failure))),
    retry: () => { setItems(undefined); setError(''); refresh(n => n + 1); } };
}
export type Voices = ReturnType<typeof useVoices>;

export function VoiceChoice({ voices, value, onChange, disabled }: {
  voices: Voices; value: string; onChange(value: string): void; disabled: boolean;
}) {
  const { authorized, items, error } = voices;
  const selected = items?.find(t => voiceKey(t) === value);
  if (!authorized) return <div className="dub-actions">
    <Button size="sm" onClick={voices.authorize}>授权使用图来 AI</Button>{error && <p role="alert">{error}</p>}
  </div>;
  if (!items?.length) return <div className="dub-actions">
    <span role="status">{error || (items ? '暂无可用音色' : '正在读取音色…')}</span>
    {(items || error) && <Button variant="ghost" size="sm" onClick={voices.retry}><RefreshCw />刷新</Button>}
  </div>;
  return <>
    <Label htmlFor="dub-tier">配音档位</Label>
    <Select value={selected ? value : ''} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id="dub-tier"><SelectValue placeholder="选择档位和音色" /></SelectTrigger>
      <SelectContent className="studio-project-options dub-options" position="popper">
        {items.map(t => <SelectItem key={t.id} value={voiceKey(t)}>{t.tier} · {creditText(t.rate.units)} / {t.rate.mode === 'meter' ? '百字' : '次'}</SelectItem>)}
      </SelectContent>
    </Select>
    {value && !selected && <p className="dub-warning">原音色已变更或暂停，请重新选择。</p>}
    {selected && <p className="dub-take-meta">{selected.spec}</p>}
  </>;
}
