import { useId } from 'react';
import type { StudioRole } from '../director/agentProtocol';

// Only soften the copy of the rear shape that is visible through another layer.
const diffusion: Partial<Record<StudioRole, number>> = { director: 2.5, cinematographer: 1.25, art_director: 1.1 };

// Keep the silhouette in one dominant hue. Each mark places its own light at a
// meaningful detail, in the same 40-unit space as the artwork.
export default function StarterIcon({ role }: { role: StudioRole }) {
  const id = useId();
  const light = `url(#${id})`;
  const soften = `url(#${id}-diffuse)`;
  return <svg className="studio-starter-icon" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    {diffusion[role] && <defs>
      <filter id={`${id}-diffuse`} filterUnits="userSpaceOnUse" x="-8" y="-8" width="56" height="56" colorInterpolationFilters="sRGB">
        <feGaussianBlur stdDeviation={diffusion[role]} />
      </filter>
    </defs>}
    {role === 'director' && <>
      <defs>
        <path id={`${id}-slate`} d="M3 19.5 1.65 13a5 5 0 0 1 3.9-5.9l23.3-4.8a5 5 0 0 1 5.9 3.89L35.7 11Z" />
        <clipPath id={`${id}-board`}><rect x="3" y="14" width="34" height="22" rx="6" /></clipPath>
      </defs>
      <g className="starter-clapper">
        <use href={`#${id}-slate`} fill="#a7d8ff" />
        <path fill="#347df6" d="m8 6.6 5 10.3 4.4-1.1L12.5 5.7zm12.6-2.5 5 9.45 4.4-1.15-5-9.3z" />
      </g>
      <g clipPath={`url(#${id}-board)`}>
        <path fill="#3185ff" d="M3 14h34v22H3Z" />
        <use href={`#${id}-slate`} className="starter-clapper" fill="#b5aaff" filter={soften} />
      </g>
      <path className="starter-star" fill="white" d="M20 18.7c1.1 4.4 2.2 5.6 6.6 6.8-4.4 1.1-5.5 2.4-6.6 6.8-1.2-4.4-2.3-5.7-6.7-6.8 4.4-1.2 5.5-2.4 6.7-6.8Z" />
    </>}
    {role === 'writer' && <>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="29" y1="10" x2="5" y2="32">
          <stop stopColor="#8956ff" />
          <stop offset=".4" stopColor="#995dff" />
          <stop offset=".78" stopColor="#e887ff" />
          <stop offset="1" stopColor="#ffb5ec" />
        </linearGradient>
      </defs>
      <g className="starter-quill">
        <path d="M5 32c.7-6 4-14 10-20C21.7 5.2 32 1.6 36 3.5c.7 7-2.6 14.1-7 19l-7.9.2 4.6 2.8C18.8 31 11 32.5 5 32Z" fill={light} />
        <path d="M3.4 35.4 9.5 28l2.4 2.1-6.1 7.2c-1.5 1.5-3.8-.3-2.4-1.9Z" fill="#ac73ff" />
        <path d="M6.2 32 13.9 24 29.6 9 16.2 26.1 10.3 32Z" fill="white" />
      </g>
      <path className="starter-ink" pathLength="1" d="M17.5 35H34" stroke="#995dff" strokeWidth="3.4" strokeLinecap="round" />
    </>}
    {role === 'cinematographer' && <>
      <defs>
        <rect id={`${id}-frame`} x="2" y="5" width="30" height="24" rx="6.5" />
        <clipPath id={`${id}-shot`}>
          <rect className="starter-shot" x="10" y="12" width="28" height="23" rx="6" />
        </clipPath>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="12" x2="0" y2="29">
          <stop stopColor="#b1abff" />
          <stop offset=".48" stopColor="#829eff" />
          <stop offset="1" stopColor="#58abff" />
        </linearGradient>
      </defs>
      <use href={`#${id}-frame`} className="starter-frame" fill="#96dfff" />
      <g clipPath={`url(#${id}-shot)`}>
        {/* The front clip and play glyph move together. Both rear copies follow the frame. */}
        <rect width="42" height="40" fill="#108bff" />
        <use href={`#${id}-frame`} className="starter-frame" fill={light} filter={soften} />
        <path className="starter-shot" d="M19.6 18.7q0-1.9 1.8-.9l7.7 4.7q1.6.9 0 1.9l-7.7 4.6q-1.8 1-1.8-.9Z" fill="white" />
      </g>
    </>}
    {role === 'art_director' && <>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="25.5" cy="14" r="16">
          <stop stopColor="#ffca7e" />
          <stop offset=".37" stopColor="#ff9a72" />
          <stop offset=".8" stopColor="#ff4e71" />
          <stop offset="1" stopColor="#fe4273" />
        </radialGradient>
        <clipPath id={`${id}-picture`}><rect x="3" y="4.5" width="34" height="31" rx="7" /></clipPath>
        <path id={`${id}-ridge`} d="M0 30 11 18q2.6-3.3 5.8 0L34 37H0Z" />
        <clipPath id={`${id}-hill`}><path className="starter-hill" d="m11 36 18-16q2.5-2.7 5.6 0l5.9 6V37Z" /></clipPath>
      </defs>
      <g clipPath={`url(#${id}-picture)`}>
        <path fill="#fe4273" d="M3 4.5h34v31H3Z" />
        <g className="starter-sun">
          <circle cx="25.5" cy="14" r="16" fill={light} />
          <circle cx="25.5" cy="14" r="4.5" fill="#fff7cf" />
        </g>
        <use href={`#${id}-ridge`} fill="#ff92c4" />
        <g clipPath={`url(#${id}-hill)`}>
          <path fill="#ff7f93" d="M3 4.5h34v31H3Z" />
          <use href={`#${id}-ridge`} fill="#ffd5f3" filter={soften} />
        </g>
      </g>
    </>}
    {role === 'script_engineer' && <>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="27" cy="30" r="17">
          <stop stopColor="#ffb0df" />
          <stop offset=".48" stopColor="#ff9990" />
          <stop offset="1" stopColor="#ffab05" />
        </radialGradient>
      </defs>
      <path d="M10 2h12l10 10v20a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6Z" fill={light} />
      <path d="M22 2v6q0 4 4 4h6Z" fill="#ffe19a" />
      <g stroke="white" strokeWidth="3.2" strokeLinecap="round" className="starter-lines">
        <path pathLength="1" d="M10.5 12h5.5" /><path pathLength="1" d="M10.5 19h12" /><path pathLength="1" d="M10.5 26h4" />
      </g>
      <path d="m31 23.5 5 5.5-5 5.5" stroke="#ff692c" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m25 23.5-5 5.5 5 5.5" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </>}
    {role === 'sound_designer' && <>
      <defs>
        {/* The five bars share one band of light, even as their heights change. */}
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="22" gradientTransform="translate(20 20) scale(1 .52)">
          <stop stopColor="#ffcb62" />
          <stop offset=".22" stopColor="#ffb755" />
          <stop offset=".6" stopColor="#ff7751" />
          <stop offset="1" stopColor="#ff454c" />
        </radialGradient>
      </defs>
      {[11, 22, 36, 26, 12].map((height, i) => (
        <rect key={i} className="starter-wave" x={2 + i * 7.75} y={20 - height / 2} width="5" height={height} rx="2.5" fill={light} />
      ))}
    </>}
    {role === 'qc_reviewer' && <>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="32" cy="11" r="18">
          <stop stopColor="#85cfff" />
          <stop offset=".55" stopColor="#53e7d2" />
          <stop offset="1" stopColor="#09bf88" />
        </radialGradient>
      </defs>
      <path d="M34.5 19.5a15 15 0 1 1-7.4-12.9" stroke={light} strokeWidth="5.3" strokeLinecap="round" />
      <path className="starter-tick" pathLength="1" d="m12 19.5 6.5 6.2L36 7.9" stroke={light} strokeLinecap="round" strokeLinejoin="round" strokeWidth="5.3" />
    </>}
  </svg>;
}
