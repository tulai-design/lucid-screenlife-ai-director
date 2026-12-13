import React from 'react';
import { QQStatus } from '../../types/qq';

interface IconProps {
  size?: number;
  className?: string;
}

// REAL Official QQ 2010 Penguin Icon:
// Program icon (Desktop / Superbar pin / Taskbar tile / Start menu) is ALWAYS unified full-color /qq2010/head/1.png;
// Only right-side Notification Area (trayMode=true) switches icons by online/away/busy/offline status!
export const QQPenguinIcon: React.FC<IconProps & { grayscale?: boolean; status?: QQStatus; trayMode?: boolean }> = ({
  size = 32,
  className,
  grayscale,
  status = 'online',
  trayMode = false,
}) => {
  const statusFileMap: Record<QQStatus, string> = {
    online: 'imonline.png',
    qme: 'Qme.png',
    away: 'away.png',
    busy: 'busy.png',
    dnd: 'mute.png',
    invisible: 'invisible.png',
    offline: 'imoffline.png',
  };
  const src = trayMode
    ? `/qq2010/status/qq/${grayscale ? 'imoffline.png' : statusFileMap[status] || 'imonline.png'}`
    : '/qq2010/head/1.png';

  return (
    <img
      src={src}
      alt="QQ2010"
      width={size}
      height={size}
      className={className}
      draggable={false}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        display: 'block',
        filter: trayMode && grayscale ? 'grayscale(100%) opacity(0.75)' : undefined,
      }}
    />
  );
};

// REAL Official QQ 2010 Status Badge PNG from Res/Status/FLAG/Small/!
export const QQStatusBadge: React.FC<{ status: QQStatus; size?: number }> = ({ status, size = 12 }) => {
  const fileMap: Record<QQStatus, string> = {
    online: 'imonline.png',
    qme: 'Qme.png',
    away: 'away.png',
    busy: 'busy.png',
    dnd: 'mute.png',
    invisible: 'invisible.png',
    offline: 'imoffline.png',
  };
  return (
    <img
      src={`/qq2010/status/flag/${fileMap[status] || 'imonline.png'}`}
      alt={status}
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size, objectFit: 'contain', display: 'block' }}
    />
  );
};

// REAL Official QQ 2010 Level Icons from Res/ConfigCenter/grade.png (90x20, 5 slices of 18x20: Crown, Sun, Moon, Star, ...)
export const QQLevelIcons: React.FC<{ level: number }> = ({ level }) => {
  let rem = Math.max(1, level);
  const crowns = Math.floor(rem / 64);
  rem %= 64;
  const suns = Math.floor(rem / 16);
  rem %= 16;
  const moons = Math.floor(rem / 4);
  const stars = rem % 4;

  const spriteStyle = (sliceIndex: number): React.CSSProperties => ({
    display: 'inline-block',
    width: 16,
    height: 18,
    backgroundImage: 'url(/qq2010/ui/level/grade.png)',
    backgroundSize: '80px 18px',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: `${-sliceIndex * 16}px 0px`,
    verticalAlign: 'middle',
    flexShrink: 0,
  });

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 0 }} title={`QQ等级: ${level}级`}>
      {Array.from({ length: crowns }).map((_, i) => (
        <span key={`c-${i}`} style={spriteStyle(0)} />
      ))}
      {Array.from({ length: suns }).map((_, i) => (
        <span key={`s-${i}`} style={spriteStyle(1)} />
      ))}
      {Array.from({ length: moons }).map((_, i) => (
        <span key={`m-${i}`} style={spriteStyle(2)} />
      ))}
      {Array.from({ length: stars }).map((_, i) => (
        <span key={`st-${i}`} style={spriteStyle(3)} />
      ))}
    </span>
  );
};

// REAL Official QQ 2010 VIP Level Badge from Res/Vip/vip{n}_new.png!
export const QQVipIcon: React.FC<{ active?: boolean; level?: number; size?: number }> = ({
  active = true,
  level = 4,
  size = 16,
}) => {
  const lv = Math.max(1, Math.min(6, level));
  return (
    <img
      src={`/qq2010/ui/vip/vip${lv}_new.png`}
      alt={`VIP${lv}`}
      draggable={false}
      style={{
        height: size,
        width: 'auto',
        display: 'block',
        filter: active ? undefined : 'grayscale(100%) opacity(0.55)',
      }}
    />
  );
};

export const QZoneIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16">
    <polygon
      points="8,1 10.2,5.4 15,6.1 11.5,9.5 12.3,14.3 8,12 3.7,14.3 4.5,9.5 1,6.1 5.8,5.4"
      fill="#FFD52E"
      stroke="#D48400"
      strokeWidth="1"
    />
    <circle cx="8" cy="8.2" r="2" fill="#FFF7C2" />
  </svg>
);

export const QQMailIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16">
    <rect x="1.5" y="3" width="13" height="10" rx="1.2" fill="#FFF" stroke="#367AC9" strokeWidth="1.2" />
    <path d="M2 3.8 L8 8.8 L14 3.8" fill="none" stroke="#E87A14" strokeWidth="1.2" />
  </svg>
);

export const QQMusicIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16">
    <circle cx="8" cy="8" r="7" fill="#31C27C" />
    <path d="M7 10.5 V4.5 L12 3.5 V9.5" fill="none" stroke="#FFF" strokeWidth="1.4" />
    <circle cx="5.7" cy="10.8" r="1.6" fill="#FFE44D" />
    <circle cx="10.7" cy="9.8" r="1.6" fill="#FFE44D" />
  </svg>
);

export const QQPetIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16">
    <circle cx="8" cy="8.5" r="6" fill="#52B0F7" stroke="#226EB5" strokeWidth="1" />
    <circle cx="6.2" cy="7.5" r="1.1" fill="#111" />
    <circle cx="9.8" cy="7.5" r="1.1" fill="#111" />
    <path d="M6.5 10 Q8 11.4 9.5 10" fill="none" stroke="#FF9900" strokeWidth="1.3" />
  </svg>
);

// REAL Official QQ 2010 Avatars from Data/Head/{id}.png (or custom story avatarUrl)!
export const QQAvatar: React.FC<{ avatarId: number; avatarUrl?: string; size?: number }> = ({
  avatarId,
  avatarUrl,
  size = 40,
}) => (
  <img
    src={avatarUrl || `/qq2010/head/${avatarId}.png`}
    alt={`Avatar ${avatarId}`}
    width={size}
    height={size}
    draggable={false}
    style={{ width: size, height: size, objectFit: 'cover', display: 'block', background: '#FFFFFF' }}
  />
);

// REAL Official Animated QQ 2010 GIF Emoticons from Data/Face/{id}.gif!
export const QQEmoticonGif: React.FC<{ faceId: number; label?: string; size?: number }> = ({
  faceId,
  label,
  size = 24,
}) => (
  <img
    src={`/qq2010/face/${faceId}.gif`}
    alt={label || `表情${faceId}`}
    title={label}
    width={size}
    height={size}
    draggable={false}
    style={{ width: size, height: size, objectFit: 'contain', verticalAlign: 'middle', display: 'inline-block' }}
  />
);

// Official QQ Show (QQ秀) 140x226 layered GIF outfits from qqshow2000.com (Internet Archive)!
export interface QQShowPreset {
  label: string;
  layers: string[]; // Ordered bottom -> top matching qqshow2000.com z-index stack
}

export const QQ_SHOW_PRESETS: Record<string, QQShowPreset> = {
  'blue-street': {
    label: '冰封雪林·潮男',
    layers: [
      'bg-snow.gif',
      'bhair-dark-short.gif',
      'outfit-blue-street.gif',
      'makeup-black-eyes.gif',
      'fhair-dark-short.gif',
      'glasses-black-frame.gif',
      'sparkle-snow.gif',
    ],
  },
  'qq-star': {
    label: 'QQ之星·毛领酷男',
    layers: [
      'bg-qqstar.gif',
      'bhair-dark-short.gif',
      'outfit-magic-fur.gif',
      'makeup-black-eyes.gif',
      'fhair-dark-short.gif',
      'glasses-black-frame.gif',
    ],
  },
  'emo-prince': {
    label: '紫月城堡·葬爱冷少',
    layers: [
      'bg-purple-castle.gif',
      'wings-black-angel.gif',
      'outfit-fur-coat.gif',
      'makeup-phantom-purple.gif',
      'fhair-emo-white.gif',
      'sparkle-snow.gif',
    ],
  },
  'sweet-pink': {
    label: '晴空樱花·甜心公主',
    layers: [
      'bg-sakura.gif',
      'bhair-bow-curl.gif',
      'outfit-pink-princess.gif',
      'makeup-sakura.gif',
      'fhair-bow-curl.gif',
      'sparkle-petals.gif',
    ],
  },
  'cyber-gamer': {
    label: '黑客帝国·网吧战神',
    layers: [
      'bg-matrix.gif',
      'outfit-black-leather.gif',
      'makeup-black-eyes.gif',
      'fhair-rock-black.gif',
      'glasses-classic-shades.gif',
    ],
  },
  'olympic-2008': {
    label: '海边彩虹·清新学院',
    layers: [
      'bg-rainbow-beach.gif',
      'bhair-blue-pony.gif',
      'outfit-academy-blue.gif',
      'makeup-happy-eyes.gif',
      'fhair-blue-pony.gif',
    ],
  },
  'coder-cool': {
    label: '夜半城市·西装极客',
    layers: [
      'bg-night-city.gif',
      'bhair-chestnut-short.gif',
      'outfit-black-suit.gif',
      'makeup-lake-smile.gif',
      'fhair-chestnut-short.gif',
      'glasses-round-half.gif',
      'sparkle-blue-meteor.gif',
    ],
  },
  'blue-rose': {
    label: '浪漫玫瑰·蓝色妖姬',
    layers: [
      'bg-rose.gif',
      'wings-blue-butterfly.gif',
      'bhair-purple-long.gif',
      'outfit-white-bow-dress.gif',
      'makeup-purple-blink.gif',
      'fhair-purple-long.gif',
      'sparkle-petals.gif',
    ],
  },
  'angel-crown': {
    label: '花之宫殿·白色天使',
    layers: [
      'bg-palace.gif',
      'wings-white-angel.gif',
      'outfit-white-angel.gif',
      'headset-crown-princess.gif',
    ],
  },
};

// Authentic 1:1 140x226 Classic Tencent QQ Show Layered Animated GIF Stage
export const QQShowCharacter: React.FC<{ outfit: string; name: string }> = ({ outfit, name }) => {
  const preset = QQ_SHOW_PRESETS[outfit] || QQ_SHOW_PRESETS['blue-street'];

  return (
    <div
      className="qq-show-canvas"
      title={`${name} - ${preset.label}`}
      style={{
        position: 'relative',
        width: 140,
        height: 226,
        flexShrink: 0,
        background: '#F4F9FE',
        overflow: 'hidden',
        imageRendering: 'pixelated',
      }}
    >
      {preset.layers.map((file, idx) => (
        <img
          key={`${outfit}-${file}`}
          src={`/qq2010/qqshow/${file}`}
          alt=""
          width={140}
          height={226}
          draggable={false}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: 140,
            height: 226,
            zIndex: idx + 1,
            display: 'block',
            pointerEvents: 'none',
            imageRendering: 'pixelated',
          }}
        />
      ))}
    </div>
  );
};
