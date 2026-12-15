import { useId, type MouseEventHandler } from 'react';
import { Slot } from 'radix-ui';
import { STUDIO_NAME } from '../branding';

// Three equally spaced holes bring the reels back to their resting pose every 120°.
function advanceFilm(link: HTMLElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const reels = link.querySelectorAll<SVGUseElement>('[data-reel]');
  if (reels[0]?.getAnimations().length) return;
  for (const reel of reels) {
    reel.animate({ transform: ['rotate(0deg)', 'rotate(120deg)'] }, {
      duration: 680, easing: 'cubic-bezier(.32, 0, .18, 1)',
    });
  }
}

function Camera({ transform }: { transform?: string }) {
  const id = useId();
  return (
    <g transform={transform}>
      <defs>
        <linearGradient id={`${id}-film`} x1="29" y1="44" x2="54" y2="73" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8052ff" />
          <stop offset="1" stopColor="#ff357b" />
        </linearGradient>
        <path id={`${id}-reel`} fillRule="evenodd" d="
          M-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0Z
          M-2.2 -4.33a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0Z
          M1.55 2.165a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0Z
          M-5.95 2.165a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0Z" />
        <path id={`${id}-lens`} d="M55 60.5Q55 57 59 54.5L85.6 38.6C92 34.8 96 37 96 44.4V76.6C96 84 92 86.2 85.6 82.4L59 66.5Q55 64 55 60.5Z" />
        <clipPath id={`${id}-camera`}>
          <path d="M4 52C4 41.7 9.7 36 20 36H55C65.3 36 71 41.7 71 52V69C71 79.3 65.3 85 55 85H53
            L41.8 68.9 50.4 66.8C53.2 66.1 53.5 64.3 51.3 62.9L26.1 47.8C24 46.5 22.6 47.5 22.8 50
            L25 77.3C25.2 79.9 26.8 80.5 28.6 78.7L34.3 72.8 42.7 85H20C9.7 85 4 79.3 4 69Z" />
        </clipPath>
        <filter id={`${id}-diffuse`} filterUnits="userSpaceOnUse" x="-24" y="-10" width="136" height="110" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="2.15" />
        </filter>
      </defs>
      <g transform="translate(8.5 38) rotate(20) scale(1.75)">
        <use data-reel="left" href={`#${id}-reel`} fill="#13d3c8" />
      </g>
      <g transform="translate(43 24.5) rotate(8) scale(1.75)">
        <use data-reel="right" href={`#${id}-reel`} fill="#5374ff" />
      </g>
      <use href={`#${id}-lens`} fill="#ff991d" />
      <g clipPath={`url(#${id}-camera)`}>
        <path fill={`url(#${id}-film)`} d="M0 0H100V88H0Z" />
        {/* Only the rims diffuse through the casing. The moving holes stay behind it. */}
        <g filter={`url(#${id}-diffuse)`}>
          <circle cx="8.5" cy="38" r="17.5" fill="#83beff" />
          <circle cx="43" cy="24.5" r="17.5" fill="#c096ff" />
          <use href={`#${id}-lens`} fill="#ffb290" />
        </g>
      </g>
    </g>
  );
}

export function LucidMark({ className }: { className: string }) {
  return (
    <svg viewBox="-12 4 111 84" aria-hidden="true" className={className}>
      <Camera />
    </svg>
  );
}

interface LogoProps {
  className: string;
  label?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

export default function LucidLogo({ className, label = STUDIO_NAME, onClick }: LogoProps) {
  return (
    <Slot.Root
      onPointerEnter={event => { if (event.pointerType !== 'touch') advanceFilm(event.currentTarget); }}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) advanceFilm(event.currentTarget); }}
    >
      <a href="/" className={className} aria-label={label} onClick={onClick}>
        <svg viewBox="0 0 916 332" aria-hidden="true" className="lucid-logo" fill="currentColor">
          <Camera transform="translate(46 -6) scale(3.84)" />
          <path d="M500.5 111H570L675 321H637L547 141H500.5ZM528 179H566L495 321H457Z
            M692 120H777.3V215L753.5 258 787.5 321H753.5L736.5 289 719 321H685L719 258 695.2 215V165H725.8V208L736.5 227 747 208V151H692Z
            M799.5 106H832.5L841 154H900V185H846.2L853.5 226 898.3 197.5V233L859 258 864.5 290H902V321H837L830 277 788.5 303V267.5L823.5 245 813 185H786V154H808Z
            M848.5 111H880.5L890.5 143.5H858.5Z" />
        </svg>
      </a>
    </Slot.Root>
  );
}
