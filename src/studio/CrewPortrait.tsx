import { useId, useRef } from 'react';
import { AudioLines, Camera, Clapperboard, CodeXml, Palette, PenLine, ScanEye } from 'lucide-react';
import { ROLE_PRESETS } from '../director/crewProtocol';
import type { StudioRole } from '../director/agentProtocol';
import { useAvatarMotion } from './useAvatarMotion';

const ROLE_ICONS = { clapperboard: Clapperboard, pen: PenLine, palette: Palette, camera: Camera, audio: AudioLines, code: CodeXml, check: ScanEye };

export function CrewPortrait({ role }: { role: StudioRole }) {
  const Icon = ROLE_ICONS[ROLE_PRESETS[role].portrait.icon];
  return <span className="studio-crew-portrait" data-role={role}>
    <MemberIcon member={role} animated /><span className="studio-crew-role" aria-hidden="true"><Icon size={11} /></span>
  </span>;
}

export type Member = StudioRole | 'owner';

export function MemberIcon({ member, working = false, animated = false }: { member: Member; working?: boolean; animated?: boolean }) {
  const seed = member === 'owner' ? 'Studio Host' : ROLE_PRESETS[member].portrait.seed;
  const uid = useId().replace(/:/g, '');
  const ref = useRef<HTMLSpanElement>(null);
  useAvatarMotion(ref, animated && member !== 'owner', seed);
  return <span ref={ref} className="studio-member-icon" data-member={member} data-working={working} aria-hidden="true">
    <svg viewBox="0 0 36 36" width="100%" height="100%" fill="none">
      <defs>
        <radialGradient id={`g-base-${uid}`} cx="32%" cy="24%" r="76%">
          <stop offset="0%" stopColor="var(--crew-sheen)" />
          <stop offset="36%" stopColor="var(--crew-tint)" />
          <stop offset="100%" stopColor="var(--crew-deep)" />
        </radialGradient>
        <radialGradient id={`g-shift-${uid}`} cx="78%" cy="82%" r="64%">
          <stop offset="0%" stopColor="var(--crew-shift)" stopOpacity="0.92" />
          <stop offset="65%" stopColor="var(--crew-shift)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--crew-shift)" stopOpacity="0" />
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
          <rect x="12.2" y="13.6" width="2.5" height="3.3" rx="1.25" fill="#fff" />
          <rect x="21.3" y="13.6" width="2.5" height="3.3" rx="1.25" fill="#fff" />
          <path d="M14.4 20.6c1.1 1.5 2.4 2.1 3.6 2.1s2.5-.6 3.6-2.1" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" opacity="0.92" />
        </g>}
      </g>
    </svg>
    {working && <span className="studio-member-presence" />}
  </span>;
}
