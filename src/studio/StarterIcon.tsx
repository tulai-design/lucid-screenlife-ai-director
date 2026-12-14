import { useId } from 'react';
import type { StudioRole } from '../director/agentProtocol';

// Each tool has a base material and a lighter, overlapping face.
const colors: Record<StudioRole, [string[], string[]]> = {
  director: [['#7edfff', '#347dff', '#5044d3'], ['#d7f4ff', '#89bdff', '#a376ff']],
  writer: [['#edb4ff', '#a265ff', '#7343dd'], ['#fff0ff', '#ecb5ff', '#ad81ff']],
  cinematographer: [['#b1faff', '#24bcf5', '#3776e8'], ['#5feeff', '#467dff', '#9773fb']],
  art_director: [['#ffb4a4', '#f05493', '#ad2aa1'], ['#ffcdf0', '#fc80be', '#9b61f9']],
  script_engineer: [['#ffe68b', '#ffac34', '#ff702e'], ['#fffddf', '#ffeab2', '#ffb866']],
  sound_designer: [['#ffad81', '#ff7751', '#ef3c56'], ['#ffe5a1', '#ffb75a', '#ff704d']],
  qc_reviewer: [['#9dfbdd', '#1cceb2', '#0c8cb4'], ['#c3fff0', '#81f5fb', '#79bcff']],
};

export default function StarterIcon({ role }: { role: StudioRole }) {
  const id = useId();
  const base = `url(#${id}-0)`;
  const light = `url(#${id}-1)`;
  return <svg className="studio-starter-icon" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs>
      {colors[role].map((stops, i) => <linearGradient key={i} id={`${id}-${i}`} x1=".15" y1="0" x2=".8" y2="1">
        {stops.map((color, j) => <stop key={color} offset={j / 2} stopColor={color} />)}
      </linearGradient>)}
    </defs>
    {role === 'director' && <>
      <rect x="3" y="14" width="34" height="22" rx="6" fill={base} />
      <g className="starter-clapper">
        <path fill={light} d="M3 19.5 1.65 13a5 5 0 0 1 3.9-5.9l23.3-4.8a5 5 0 0 1 5.9 3.89L35.7 11Z" />
        <path d="m8 6.6 5 10.3 4.4-1.1L12.5 5.7zm12.6-2.5 5 9.9 4.4-1.1-5-9.8z" fill="#375de3" opacity=".73" />
        <path d="M3 14h20L3.3 19.4Z" fill="#b0e8ff" opacity=".6" />
      </g>
      <path className="starter-star" fill="#e3f6ff" d="M20.4 18.7c1.1 4.4 2.2 5.6 6.6 6.8-4.4 1.1-5.5 2.4-6.6 6.8-1.2-4.4-2.3-5.7-6.7-6.8 4.4-1.2 5.5-2.4 6.7-6.8Z" />
    </>}
    {role === 'writer' && <>
      <g className="starter-quill">
        <path d="M5 32c.7-6 4-14 10-20C21.7 5.2 32 1.6 36 3.5c.7 7-2.6 14.1-7 19l-7.9.2 4.6 2.8C18.8 31 11 32.5 5 32Z" fill={base} />
        <path d="M5 32C5.7 23.5 12.6 6.5 36 3.5L18.5 19.8Z" fill={light} />
        <path d="M4 36.4 13.9 24 29.6 9 16.2 26.1 6 37.2q-2.4 1.8-2-.8Z" fill="#f4d9ff" />
      </g>
      <path className="starter-ink" pathLength="1" d="M17.5 35H34" stroke={light} strokeWidth="3.4" strokeLinecap="round" />
    </>}
    {role === 'cinematographer' && <>
      <rect className="starter-frame" x="2" y="5" width="29" height="23" rx="6" fill={base} />
      <g className="starter-shot">
        <rect x="9" y="12" width="29" height="23" rx="6" fill={light} />
        <path d="M9 18a6 6 0 0 1 6-6h16v10a6 6 0 0 1-6 6H9Z" fill="#8fecff" opacity=".66" />
        <path d="M19 18.7q0-1.9 1.8-.9l8 4.7q1.6.9 0 1.9l-8 4.6q-1.8 1-1.8-.9Z" fill="#edfeff" />
      </g>
    </>}
    {role === 'art_director' && <>
      <clipPath id={`${id}-picture`}><rect x="3" y="4.5" width="34" height="31" rx="7" /></clipPath>
      <g clipPath={`url(#${id}-picture)`}>
        <rect x="3" y="4.5" width="34" height="31" fill={base} />
        <circle className="starter-sun" cx="25.5" cy="14" r="4.5" fill="#ffe2b9" />
        <path d="M0 30 11 18q2.6-3.3 5.8 0L34 37H0Z" fill={light} />
        <g className="starter-hill">
          <path d="m11 36 18-16q2.5-2.7 5.6 0l5.9 6V37Z" fill="#ff95b1" />
          <path d="m11 36 12.6-11.2L34 37Z" fill="#ffd3ef" />
        </g>
      </g>
    </>}
    {role === 'script_engineer' && <>
      <path d="M10 2h13l10 10v20.5a5.5 5.5 0 0 1-5.5 5.5h-17A5.5 5.5 0 0 1 5 32.5v-25A5.5 5.5 0 0 1 10 2Z" fill={base} />
      <path d="M23 2v6q0 4 4 4h6Z" fill={light} />
      <g stroke="#fff3d2" strokeWidth="3.3" strokeLinecap="round" className="starter-lines">
        <path pathLength="1" d="M11.5 13h5" /><path pathLength="1" d="M11.5 20h15" /><path pathLength="1" d="M11.5 27h8" />
      </g>
      <path d="m33 22 5.5 6.5L33 35" stroke="#ffcc66" strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M28 22l-5.5 6.5L28 35" stroke="#fff1c0" strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round" />
    </>}
    {role === 'sound_designer' && [11, 22, 36, 26, 12].map((height, i) => (
      <g key={i} className="starter-wave">
        <rect x={2 + i * 7.75} y={20 - height / 2} width="5" height={height} rx="2.5" fill={base} />
        <rect x={2 + i * 7.75} y={20 - height / 2} width="5" height={height * .55} rx="2.5" fill={light} />
      </g>
    ))}
    {role === 'qc_reviewer' && <>
      <path d="M34.5 19.5a15 15 0 1 1-7.4-12.9" stroke={base} strokeWidth="5.3" strokeLinecap="round" />
      <path className="starter-tick" pathLength="1" d="m12 19.5 6.5 6.2L36 7.9" stroke={light} strokeLinecap="round" strokeLinejoin="round" strokeWidth="5.3" />
    </>}
  </svg>;
}
