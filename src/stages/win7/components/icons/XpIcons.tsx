import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

const Win7ImgIcon: React.FC<{ src: string; alt: string; size?: number; className?: string }> = ({
  src,
  alt,
  size = 32,
  className,
}) => (
  <img
    src={src}
    alt={alt}
    width={size}
    height={size}
    className={className}
    draggable={false}
    style={{ width: size, height: size, objectFit: 'contain', display: 'block' }}
  />
);

export const WindowsFlagIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" className={className}>
    <defs>
      <linearGradient id="wf-r" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FF7A45" />
        <stop offset="100%" stopColor="#D83B01" />
      </linearGradient>
      <linearGradient id="wf-g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#92E336" />
        <stop offset="100%" stopColor="#4CA816" />
      </linearGradient>
      <linearGradient id="wf-b" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#5EC2FF" />
        <stop offset="100%" stopColor="#0078D7" />
      </linearGradient>
      <linearGradient id="wf-y" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FFE552" />
        <stop offset="100%" stopColor="#F2A900" />
      </linearGradient>
    </defs>
    <path d="M4 7.5 C8 5.2, 12 5.5, 15.2 7.2 L13.4 15.2 C10.4 13.7, 6.8 13.6, 2.8 15.6 Z" fill="url(#wf-r)" />
    <path d="M17.2 7.8 C20.8 9.4, 24.5 9.2, 28.6 7.0 L26.8 15.1 C23.2 17.2, 19.4 17.4, 15.4 15.8 Z" fill="url(#wf-g)" />
    <path d="M2.4 17.6 C6.4 15.5, 10.1 15.6, 13.0 17.2 L11.2 25.3 C8.2 23.8, 4.6 23.7, 0.6 25.7 Z" fill="url(#wf-b)" />
    <path d="M15.0 17.8 C18.8 19.5, 22.6 19.3, 26.4 17.2 L24.6 25.4 C21.0 27.5, 17.2 27.7, 13.2 26.0 Z" fill="url(#wf-y)" />
  </svg>
);

// REAL Official Windows 7 High-Res Icons!
export const MyComputerIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/my-computer.ico" alt="计算机" size={size} className={className} />
);

export const MyDocumentsIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/personal.ico" alt="文档" size={size} className={className} />
);

export const FolderIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/folder.ico" alt="文件夹" size={size} className={className} />
);

export const NetworkPlacesIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/desktop.ico" alt="网络" size={size} className={className} />
);

export const RecycleBinIcon: React.FC<IconProps & { full?: boolean }> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/recycle-bin.ico" alt="回收站" size={size} className={className} />
);

export const IE6Icon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/ie.webp" alt="Internet Explorer" size={size} className={className} />
);

export const NotepadIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/notepad.webp" alt="记事本" size={size} className={className} />
);

export const CalculatorIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/calculator.webp" alt="计算器" size={size} className={className} />
);

export const DriveIcon: React.FC<IconProps & { isOs?: boolean; isCd?: boolean }> = ({ size = 36, isOs, isCd, className }) => (
  <Win7ImgIcon
    src={isCd ? '/win7/icons/disk-cd.ico' : isOs ? '/win7/icons/disk-os.ico' : '/win7/icons/disk-data.ico'}
    alt={isCd ? 'DVD 驱动器' : '本地磁盘'}
    size={size}
    className={className}
  />
);

export const FileDocIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/file.ico" alt="文件" size={size} className={className} />
);

export const ControlPanelIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <Win7ImgIcon src="/win7/icons/paint.webp" alt="个性化" size={size} className={className} />
);

export const DisplayPropsIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <Win7ImgIcon src="/win7/icons/desktop.ico" alt="个性化" size={size} className={className} />
);

export const MinesweeperIcon: React.FC<IconProps> = ({ size = 36, className }) => (
  <Win7ImgIcon src="/win7/icons/minesweeper.png" alt="扫雷" size={size} className={className} />
);

export const TaskManagerIcon: React.FC<IconProps> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="tm-bezel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#DCE6F0" />
        <stop offset="100%" stopColor="#7C8E9F" />
      </linearGradient>
    </defs>
    <rect x="2" y="3" width="20" height="15" rx="2" fill="url(#tm-bezel)" stroke="#3D4C5C" strokeWidth="1" />
    <rect x="4" y="5" width="16" height="11" fill="#041908" stroke="#1E3422" strokeWidth="0.6" />
    <path d="M4.5 11.5 L8 11.5 L10 7.5 L12.5 14 L14.8 9.5 L16.5 11.5 L19.5 11.5" fill="none" stroke="#39FF5A" strokeWidth="1.4" strokeLinejoin="round" />
    <rect x="9" y="18" width="6" height="2" fill="#6F8090" />
    <rect x="6" y="20" width="12" height="1.8" rx="0.8" fill="#5A6B7A" />
  </svg>
);

export const SoundDialogIcon: React.FC<IconProps> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="snd-cone" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#F4F8FC" />
        <stop offset="55%" stopColor="#9EB1C4" />
        <stop offset="100%" stopColor="#4F6070" />
      </linearGradient>
    </defs>
    <path d="M3 9 H8 L14 4 V20 L8 15 H3 Z" fill="url(#snd-cone)" stroke="#3E4F61" strokeWidth="1" strokeLinejoin="round" />
    <path d="M16.5 8.5 Q19 12 16.5 15.5" fill="none" stroke="#1E7AD4" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M19 6 Q22.5 12 19 18" fill="none" stroke="#4AA4F4" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const ScreenSaverDialogIcon: React.FC<IconProps> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block' }}>
    <rect x="2" y="3" width="20" height="15" rx="2" fill="#DCE6F0" stroke="#4B5F73" strokeWidth="1" />
    <rect x="4" y="5" width="16" height="11" fill="#185AA9" />
    <circle cx="9.5" cy="9.5" r="3" fill="rgba(160,232,255,0.45)" stroke="#D8F8FF" strokeWidth="0.9" />
    <circle cx="15" cy="12" r="2.3" fill="rgba(255,210,255,0.45)" stroke="#FFF" strokeWidth="0.8" />
    <rect x="9" y="18" width="6" height="2" fill="#7D8E9E" />
    <rect x="6" y="20" width="12" height="1.8" rx="0.8" fill="#5D6E7E" />
  </svg>
);

export const MousePropsIcon: React.FC<IconProps> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block' }}>
    <rect x="6" y="3" width="12" height="18" rx="6" fill="#F2F6FA" stroke="#4E6275" strokeWidth="1.1" />
    <line x1="12" y1="3" x2="12" y2="11" stroke="#7A8E9F" strokeWidth="1" />
    <line x1="6" y1="11" x2="18" y2="11" stroke="#7A8E9F" strokeWidth="1" />
    <rect x="11" y="5.5" width="2" height="4" rx="1" fill="#3B82C4" />
  </svg>
);

export const CmdIcon: React.FC<IconProps> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36">
    <rect x="3" y="6" width="30" height="24" rx="2.5" fill="#121212" stroke="#6E8BA8" strokeWidth="1.5" />
    <rect x="3" y="6" width="30" height="5" rx="1.5" fill="#7AB4E8" />
    <text x="6.5" y="22" fill="#E8E8E8" fontSize="10.5" fontFamily="monospace" fontWeight="700">
      C:\&gt;_
    </text>
  </svg>
);

// Classic Windows 7 Close-Up Orange Gerbera Daisy Avatar (or custom story user avatar image)
export const XpUserAvatar: React.FC<IconProps & { src?: string }> = ({ size = 48, src }) =>
  src ? (
    <img
      src={src}
      alt="用户头像"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size, objectFit: 'cover', display: 'block' }}
    />
  ) : (
  <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block' }}>
    <defs>
      <linearGradient id="w7-d-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#AEE6FF" />
        <stop offset="45%" stopColor="#77CEFA" />
        <stop offset="100%" stopColor="#F58D1F" />
      </linearGradient>
      <linearGradient id="w7-petal-out" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFE14C" />
        <stop offset="45%" stopColor="#FF9214" />
        <stop offset="100%" stopColor="#D64800" />
      </linearGradient>
      <linearGradient id="w7-petal-in" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFC938" />
        <stop offset="65%" stopColor="#F56D05" />
        <stop offset="100%" stopColor="#B83200" />
      </linearGradient>
      <radialGradient id="w7-center" cx="50%" cy="45%" r="55%">
        <stop offset="0%" stopColor="#E8D86B" />
        <stop offset="55%" stopColor="#A68B1B" />
        <stop offset="100%" stopColor="#5C4408" />
      </radialGradient>
    </defs>
    <rect width="100" height="100" fill="url(#w7-d-sky)" />
    {/* Outer rich sunlit orange petals centered near bottom-center (50, 92) like official Win7 flower tile */}
    {Array.from({ length: 24 }).map((_, i) => {
      const angle = -92 + i * 8;
      return (
        <ellipse
          key={`o-${i}`}
          cx="50"
          cy="44"
          rx="6.2"
          ry="48"
          fill="url(#w7-petal-out)"
          stroke="#CC4400"
          strokeWidth="0.6"
          transform={`rotate(${angle} 50 92)`}
        />
      );
    })}
    {/* Inner layered petals */}
    {Array.from({ length: 19 }).map((_, i) => {
      const angle = -82 + i * 9.2;
      return (
        <ellipse
          key={`in-${i}`}
          cx="50"
          cy="58"
          rx="4.8"
          ry="34"
          fill="url(#w7-petal-in)"
          stroke="#B53800"
          strokeWidth="0.5"
          transform={`rotate(${angle} 50 92)`}
        />
      );
    })}
    {/* Golden-green fuzzy gerbera center */}
    <circle cx="50" cy="92" r="24" fill="url(#w7-center)" stroke="#FFBE33" strokeWidth="2.2" />
    <circle cx="50" cy="92" r="15" fill="#7D6B14" opacity="0.7" />
  </svg>
);

export const VolumeIcon: React.FC<{ muted?: boolean; size?: number }> = ({ muted, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 18 18">
    <path d="M2 7 L5.5 7 L10 3 L10 15 L5.5 11 L2 11 Z" fill="#FFFFFF" stroke="#223B58" strokeWidth="0.9" />
    {muted ? (
      <g stroke="#FF4A3D" strokeWidth="1.8">
        <line x1="12" y1="6" x2="16.5" y2="12" />
        <line x1="16.5" y1="6" x2="12" y2="12" />
      </g>
    ) : (
      <g fill="none" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round">
        <path d="M12 6.5 Q14 9 12 11.5" />
        <path d="M14 4.5 Q17 9 14 13.5" />
      </g>
    )}
  </svg>
);

export const NetworkTrayIcon: React.FC<IconProps & { connected?: boolean }> = ({
  size = 16,
  connected = true,
}) => (
  <svg width={size} height={size} viewBox="0 0 18 18">
    <defs>
      <linearGradient id="w7-net-screen" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#6AA4DC" />
        <stop offset="100%" stopColor="#26548A" />
      </linearGradient>
      <linearGradient id="w7-net-redx" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FF6B5B" />
        <stop offset="50%" stopColor="#DF2218" />
        <stop offset="100%" stopColor="#9C0C08" />
      </linearGradient>
    </defs>
    {connected ? (
      <>
        {/* Authentic Windows 7 Wired Network Monitor + Side Cable Plug */}
        <path d="M1.8 4.2 H3.6 V11.2 H1.8 Z" fill="#D4DEE8" stroke="#6E7C8C" strokeWidth="0.6" />
        <line x1="2.7" y1="11.2" x2="2.7" y2="13.8" stroke="#C4D2E0" strokeWidth="1.2" />
        <rect x="4.5" y="2.8" width="11.4" height="8.6" rx="1" fill="#F2F6FA" stroke="#4D5F75" strokeWidth="0.9" />
        <rect x="5.7" y="4" width="9" height="6.2" fill="url(#w7-net-screen)" />
        <rect x="8.6" y="11.5" width="3.2" height="1.9" fill="#DCE5EE" stroke="#5A6C80" strokeWidth="0.5" />
        <rect x="6.5" y="13.4" width="7.4" height="1.5" rx="0.5" fill="#EFF4F9" stroke="#526478" strokeWidth="0.6" />
      </>
    ) : (
      <>
        {/* Authentic Windows 7 Disconnected Wired Network Monitor + Glossy Red X Circle */}
        <path d="M1.6 4.2 H3.4 V10.8 H1.6 Z" fill="#D4DEE8" stroke="#6E7C8C" strokeWidth="0.6" />
        <line x1="2.5" y1="10.8" x2="2.5" y2="13.2" stroke="#C4D2E0" strokeWidth="1.1" />
        <rect x="4.2" y="2.6" width="10.8" height="8.2" rx="1" fill="#ECEFF3" stroke="#4D5F75" strokeWidth="0.9" />
        <rect x="5.4" y="3.8" width="8.4" height="5.8" fill="#5A6978" />
        <rect x="8.1" y="10.9" width="3" height="1.8" fill="#DCE5EE" stroke="#5A6C80" strokeWidth="0.5" />
        <rect x="6.1" y="12.7" width="7" height="1.4" rx="0.5" fill="#EFF4F9" stroke="#526478" strokeWidth="0.6" />
        <circle cx="13.4" cy="13.2" r="4.1" fill="url(#w7-net-redx)" stroke="#FFFFFF" strokeWidth="0.95" />
        <path d="M11.6 11.4 L15.2 15 M15.2 11.4 L11.6 15" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
      </>
    )}
  </svg>
);
