import React from 'react';

interface IconProps {
  size?: number;
}

const RealAppPng: React.FC<{ src: string; alt: string; size?: number; rounded?: number }> = ({
  src,
  alt,
  size = 32,
  rounded = 0,
}) => (
  <img
    src={src}
    alt={alt}
    width={size}
    height={size}
    draggable={false}
    style={{
      width: size,
      height: size,
      objectFit: 'contain',
      display: 'block',
      borderRadius: rounded ? `${rounded}px` : undefined,
      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.32))',
    }}
  />
);

/** Official unpacked QQMusic 2010 desktop icon */
export const QQMusicIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/qqmusic/skin2010/Common/QQmusic.png" alt="QQ音乐" size={size} />
);

/** Official Adobe Photoshop CS4 desktop icon (Wikimedia Commons) */
export const PhotoshopIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/ps.png" alt="Photoshop CS4" size={size} />
);

/** Real PPTV 网络电视 Windows desktop icon (Tencent PC Manager) */
export const PPTVIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/pptv.png" alt="PPTV网络电视" size={size} />
);

/** Real 暴风影音 Windows desktop icon (Tencent PC Manager) */
export const BaofengIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/baofeng.png" alt="暴风影音" size={size} rounded={5} />
);

/** Official unpacked QQ影音 3.x (2011) desktop icon */
export const QQPlayerIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/qqplayer/icon.png" alt="QQ影音" size={size} />
);

/** Official unpacked 迅雷 5.9 (2010) desktop icon from Thunder.exe */
export const XunleiIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/thunder5/icon.png" alt="迅雷5" size={size} />
);

/** Official unpacked 360安全卫士 7.3 (2010) desktop icon from 360Safe.ico */
export const Safe360Icon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/360safe.png" alt="360安全卫士" size={size} />
);

/** Official unpacked 360软件管家 2.7 (2010) desktop icon from SoftManager.exe */
export const SoftMgr360Icon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/360softmgr.png" alt="360软件管家" size={size} />
);

/** Official unpacked 360杀毒 (2010) 3D green shield icon from 360Safe AdvTools */
export const Antivirus360Icon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/360sd.png" alt="360杀毒" size={size} />
);

/** Real 穿越火线 (CF) Windows desktop icon (Tencent PC Manager) */
export const CrossFireIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/cf.png" alt="穿越火线" size={size} />
);

/** Real 搜狗高速浏览器 Windows desktop icon (Tencent PC Manager) */
export const SogouBrowserIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/sogou-browser.png" alt="搜狗高速浏览器" size={size} />
);

/** Official unpacked 美图秀秀 desktop icon from XiuXiu.exe */
export const MeituXiuXiuIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/meituxiuxiu.png" alt="美图秀秀" size={size} />
);

/** Official unpacked 美图看看 desktop icon from KanKan.exe */
export const MeituKanKanIcon: React.FC<IconProps> = ({ size = 32 }) => (
  <RealAppPng src="/icons/apps2010/meitukankan.png" alt="美图看看" size={size} />
);
