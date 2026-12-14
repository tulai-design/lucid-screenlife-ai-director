import { useState, type ReactNode } from 'react';

const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

/** Optional transparent art logo slot (/assets/ui/title-logo.png), gracefully falling back to serif typography. */
export function TitleLogo({ src = '/assets/ui/title-logo.png', alt, fallback }: {
  src?: string;
  alt: string;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <img
      src={src}
      alt={alt}
      className="vn-title-logo-img"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

/** Optional starlight/grain screen-blend texture (/assets/ui/overlay-grain.png), silently hidden when absent. */
export function OverlayGrain({ src = '/assets/ui/overlay-grain.png' }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className="vn-overlay-grain"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

/** Delicate celestial arc & astrolabe SVG ornament behind title and overlay screens. */
export function TitleAstrolabe({ className = 'vn-astrolabe' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 640 640" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="vn-astro-ring" x1="60" y1="60" x2="580" y2="580" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a8c5ff" stopOpacity="0.48" />
          <stop offset="50%" stopColor="#f2b5a7" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#a8c5ff" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      <g className="vn-astro-outer">
        <circle cx="320" cy="320" r="286" stroke="url(#vn-astro-ring)" strokeWidth="0.75" strokeDasharray="2 9" />
        <path d="M 88 180 A 264 264 0 0 1 545 190" stroke="url(#vn-astro-ring)" strokeWidth="0.85" />
        <path d="M 552 456 A 264 264 0 0 1 95 450" stroke="url(#vn-astro-ring)" strokeWidth="0.65" />
        <circle cx="320" cy="320" r="228" stroke="url(#vn-astro-ring)" strokeWidth="0.6" opacity="0.7" />
        {ROMAN.map((num, idx) => (
          <g key={num} transform={`rotate(${idx * 30} 320 320)`}>
            <line x1="320" y1="56" x2="320" y2="65" stroke="#a8c5ff" strokeOpacity="0.32" strokeWidth="0.8" />
            <text x="320" y="80" textAnchor="middle" fill="#a8c5ff" fillOpacity="0.24"
              fontSize="10.5" fontFamily="Georgia, serif" letterSpacing="1.6">{num}</text>
          </g>
        ))}
      </g>
      <g className="vn-astro-inner">
        <circle cx="320" cy="320" r="168" stroke="#f2b5a7" strokeOpacity="0.16" strokeWidth="0.65" />
        <path d="M320 144 L322.5 152 L330.5 154.5 L322.5 157 L320 165 L317.5 157 L309.5 154.5 L317.5 152 Z" fill="#f2b5a7" fillOpacity="0.58" />
        <circle cx="320" cy="488" r="2.2" fill="#a8c5ff" fillOpacity="0.45" />
      </g>
    </svg>
  );
}

/** Ultra-thin center-lit gradient hairline + starlight diamond for top edge of ADV dialogue veil. */
export function DialogueDivider() {
  return (
    <svg className="vn-dialogue-divider" viewBox="0 0 1200 18" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="vn-div-line" x1="0" y1="9" x2="1200" y2="9" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a8c5ff" stopOpacity="0" />
          <stop offset="18%" stopColor="#a8c5ff" stopOpacity="0.32" />
          <stop offset="50%" stopColor="#f2b5a7" stopOpacity="0.72" />
          <stop offset="82%" stopColor="#a8c5ff" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#a8c5ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1="9" x2="1200" y2="9" stroke="url(#vn-div-line)" strokeWidth="1" />
      <path d="M600 2 L603 7.5 L610 9 L603 10.5 L600 16 L597 10.5 L590 9 L597 7.5 Z" fill="#f2b5a7" fillOpacity="0.88" />
    </svg>
  );
}

/** Delicate SVG corner starburst filigree for NVL & preview frames. */
export function DialogueFiligree() {
  return (
    <span className="vn-filigree" aria-hidden="true">
      <svg className="vn-filigree-corner vn-fc-tl" viewBox="0 0 36 36" fill="none">
        <path d="M1 34 L1 12 L12 1 L34 1" stroke="currentColor" strokeWidth="1" strokeOpacity="0.52" />
        <path d="M12 1 L13.6 4.4 L17 6 L13.6 7.6 L12 11 L10.4 7.6 L7 6 L10.4 4.4 Z" fill="currentColor" fillOpacity="0.75" />
      </svg>
      <svg className="vn-filigree-corner vn-fc-tr" viewBox="0 0 36 36" fill="none">
        <path d="M2 1 L24 1 L35 12 L35 34" stroke="currentColor" strokeWidth="1" strokeOpacity="0.52" />
        <path d="M24 1 L25.6 4.4 L29 6 L25.6 7.6 L24 11 L22.4 7.6 L19 6 L22.4 4.4 Z" fill="currentColor" fillOpacity="0.75" />
      </svg>
      <svg className="vn-filigree-corner vn-fc-bl" viewBox="0 0 36 36" fill="none">
        <path d="M1 2 L1 24 L12 35 L34 35" stroke="currentColor" strokeWidth="1" strokeOpacity="0.38" />
      </svg>
      <svg className="vn-filigree-corner vn-fc-br" viewBox="0 0 36 36" fill="none">
        <path d="M35 2 L35 24 L24 35 L2 35" stroke="currentColor" strokeWidth="1" strokeOpacity="0.38" />
      </svg>
    </span>
  );
}
