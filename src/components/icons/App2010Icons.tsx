import React from 'react';

interface IconProps {
  size?: number;
}

// 100% Official Unpacked QQMusic 2010 Icon (/qqmusic/QQmusic.png)
export const QQMusicIcon: React.FC<IconProps> = ({ size = 38 }) => (
  <img
    src="/qqmusic/QQmusic.png"
    alt="QQ音乐"
    width={size}
    height={size}
    draggable={false}
    style={{ width: size, height: size, objectFit: 'contain', display: 'block' }}
  />
);

// 2010 Adobe Photoshop CS4 Glossy Tile Icon
export const PhotoshopIcon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="ps-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#3B8AE0" />
        <stop offset="48%" stopColor="#144A8E" />
        <stop offset="100%" stopColor="#08244B" />
      </linearGradient>
      <linearGradient id="ps-gloss" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.04" />
      </linearGradient>
    </defs>
    <rect x="4" y="4" width="40" height="40" rx="5" fill="url(#ps-bg)" stroke="#6AC4FF" strokeWidth="2" />
    <rect x="6" y="6" width="36" height="17" rx="3" fill="url(#ps-gloss)" />
    <text
      x="24"
      y="32"
      textAnchor="middle"
      fontFamily="'Segoe UI', Arial, sans-serif"
      fontSize="21"
      fontWeight="700"
      fill="#8EE0FF"
      letterSpacing="-0.5"
    >
      Ps
    </text>
  </svg>
);

// 2010 PPTV 网络电视 Classic Sky-Blue Glossy Icon
export const PPTVIcon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="pptv-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#58C4FF" />
        <stop offset="52%" stopColor="#1A84DC" />
        <stop offset="100%" stopColor="#0C56A6" />
      </linearGradient>
    </defs>
    <rect x="4" y="5" width="40" height="38" rx="9" fill="url(#pptv-bg)" stroke="#8AD8FF" strokeWidth="1.5" />
    <ellipse cx="24" cy="13" rx="16" ry="6" fill="#FFFFFF" opacity="0.28" />
    <polygon points="18,16 33,24 18,32" fill="#FFFFFF" />
    <text
      x="24"
      y="40"
      textAnchor="middle"
      fontFamily="Arial, sans-serif"
      fontSize="8.5"
      fontWeight="800"
      fill="#E8F8FF"
      letterSpacing="0.8"
    >
      PPTV
    </text>
  </svg>
);

// 2010 暴风影音 (Baofeng Storm Player) Classic Blue Orb + Play Swirl
export const BaofengIcon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <radialGradient id="bf-orb" cx="35%" cy="28%" r="70%">
        <stop offset="0%" stopColor="#8DE3FF" />
        <stop offset="48%" stopColor="#1D7FE0" />
        <stop offset="100%" stopColor="#0A3B86" />
      </radialGradient>
    </defs>
    <circle cx="24" cy="24" r="20" fill="url(#bf-orb)" stroke="#C8E8FF" strokeWidth="1.6" />
    <path
      d="M11 26 C14 14, 30 11, 38 19 C33 17, 21 18, 17 28 Z"
      fill="#FFFFFF"
      opacity="0.35"
    />
    <polygon points="19,15 34,24 19,33" fill="#FFFFFF" stroke="#0C4594" strokeWidth="1" strokeLinejoin="round" />
    <path d="M13 33 C20 39, 32 38, 38 30" fill="none" stroke="#8CE5FF" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

// 2010 迅雷 7 (Xunlei Thunder 7) Electric Blue Hummingbird
export const XunleiIcon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="xl-wing" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#72D9FF" />
        <stop offset="50%" stopColor="#1A88E8" />
        <stop offset="100%" stopColor="#0B47A1" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="20" fill="#F2F9FF" stroke="#4CA9F2" strokeWidth="1.6" />
    <path
      d="M10 15 C18 14, 24 19, 28 24 C32 18, 37 15, 41 14 C36 20, 34 25, 31 29 C34 32, 34 36, 30 39 C27 34, 25 32, 21 31 C16 33, 12 35, 9 36 C13 31, 16 28, 19 26 C14 23, 11 19, 10 15 Z"
      fill="url(#xl-wing)"
    />
    <path d="M29 19 L37 15 L32 22 Z" fill="#BCEEFF" opacity="0.7" />
  </svg>
);

// 2010 360安全卫士 Classic Green Shield with White Cross & Gold Trim
export const Safe360Icon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="s360-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#65D64B" />
        <stop offset="55%" stopColor="#26A623" />
        <stop offset="100%" stopColor="#127316" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="20" fill="#FFCC1D" stroke="#D99B00" strokeWidth="1.4" />
    <circle cx="24" cy="24" r="16.5" fill="url(#s360-bg)" stroke="#FFFFFF" strokeWidth="1.4" />
    <rect x="20.5" y="13" width="7" height="22" rx="1.5" fill="#FFFFFF" />
    <rect x="13" y="20.5" width="22" height="7" rx="1.5" fill="#FFFFFF" />
    <ellipse cx="24" cy="13" rx="11" ry="4.5" fill="#FFFFFF" opacity="0.28" />
  </svg>
);

// 2010 360杀毒 Classic Emerald Shield with Silver Checkmark
export const Antivirus360Icon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="av360-shield" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#5BE26B" />
        <stop offset="52%" stopColor="#1CA53A" />
        <stop offset="100%" stopColor="#0D6826" />
      </linearGradient>
    </defs>
    <path
      d="M24 4 L40 10 V23 C40 34 32 41 24 44 C16 41 8 34 8 23 V10 Z"
      fill="url(#av360-shield)"
      stroke="#DCE8DF"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M24 6 L38 11.2 V22 C38 25 24 22 10 22 V11.2 Z" fill="#FFFFFF" opacity="0.2" />
    <path
      d="M15.5 24 L21.5 30 L33 17.5"
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

// 2010 穿越火线 (CrossFire) Classic Metallic Gold CF Emblem
export const CrossFireIcon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="cf-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#463E35" />
        <stop offset="100%" stopColor="#161412" />
      </linearGradient>
      <linearGradient id="cf-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFF0A8" />
        <stop offset="50%" stopColor="#E69B1E" />
        <stop offset="100%" stopColor="#8C4A08" />
      </linearGradient>
    </defs>
    <rect x="4" y="4" width="40" height="40" rx="6" fill="url(#cf-bg)" stroke="#C88B2B" strokeWidth="2" />
    <line x1="24" y1="7" x2="24" y2="14" stroke="#E05226" strokeWidth="1.5" />
    <line x1="24" y1="34" x2="24" y2="41" stroke="#E05226" strokeWidth="1.5" />
    <text
      x="24"
      y="31"
      textAnchor="middle"
      fontFamily="Impact, Arial Black, sans-serif"
      fontSize="21"
      fill="url(#cf-gold)"
      stroke="#3B1D00"
      strokeWidth="0.7"
      letterSpacing="1"
    >
      CF
    </text>
  </svg>
);

// 2010 搜狗高速浏览器 Classic Silver-Blue Ring with Orange S Rocket
export const SogouBrowserIcon: React.FC<IconProps> = ({ size = 38 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="sgb-ring" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#EBF5FF" />
        <stop offset="50%" stopColor="#66B2F0" />
        <stop offset="100%" stopColor="#1D66B8" />
      </linearGradient>
      <linearGradient id="sgb-org" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FF9C38" />
        <stop offset="100%" stopColor="#E04B08" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="20" fill="url(#sgb-ring)" stroke="#FFFFFF" strokeWidth="1.5" />
    <circle cx="24" cy="24" r="13" fill="#FFFFFF" />
    <text
      x="24"
      y="31"
      textAnchor="middle"
      fontFamily="Arial Black, Impact, sans-serif"
      fontSize="21"
      fill="url(#sgb-org)"
    >
      S
    </text>
  </svg>
);
