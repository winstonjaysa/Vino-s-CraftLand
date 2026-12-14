import React from 'react';

// Hand-crafted isometric storybook SVG illustrations for each circular medallion in the Brushland dock.

export const TerrainIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
    {/* Isometric earth block */}
    <polygon points="24,11 40,20 24,29 8,20" fill="#88BA4E" stroke="#44682E" strokeWidth="1.5" strokeLinejoin="round" />
    <polygon points="8,20 24,29 24,39 8,30" fill="#9E7B57" stroke="#5E4631" strokeWidth="1.5" strokeLinejoin="round" />
    <polygon points="40,20 24,29 24,39 40,30" fill="#7D5E41" stroke="#5E4631" strokeWidth="1.5" strokeLinejoin="round" />
    {/* Soft grass lip & highlight */}
    <polygon points="24,13 36,20 24,27 12,20" fill="#A5D264" opacity="0.7" />
    <circle cx="20" cy="19" r="1.4" fill="#FFF9DE" />
    <circle cx="29" cy="21" r="1.2" fill="#F9C8D4" />
  </svg>
);

export const FloraIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
    {/* Pine tree back */}
    <rect x="30" y="29" width="3.5" height="9" rx="1" fill="#6B4C35" />
    <polygon points="31.7,11 39,24 24.5,24" fill="#2F625A" stroke="#1E413C" strokeWidth="1.3" strokeLinejoin="round" />
    <polygon points="31.7,18 40,31 23.5,31" fill="#3D766B" stroke="#1E413C" strokeWidth="1.3" strokeLinejoin="round" />
    {/* Deciduous oak front */}
    <rect x="17" y="28" width="4.5" height="11" rx="1.2" fill="#6E4E37" />
    <circle cx="19" cy="22" r="9.5" fill="#6EA649" stroke="#3B6232" strokeWidth="1.4" />
    <circle cx="14.5" cy="24" r="6" fill="#548B40" />
    <circle cx="22.5" cy="19" r="5.5" fill="#98C85E" />
  </svg>
);

export const VillageIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
    {/* Stone base & cream plaster Tudor wall */}
    <polygon points="11,24 24,31 24,40 11,33" fill="#EFECE1" stroke="#47382E" strokeWidth="1.4" strokeLinejoin="round" />
    <polygon points="37,24 24,31 24,40 37,33" fill="#D9D3C3" stroke="#47382E" strokeWidth="1.4" strokeLinejoin="round" />
    {/* Timber beams */}
    <line x1="17.5" y1="27.5" x2="17.5" y2="36.5" stroke="#47382E" strokeWidth="1.5" />
    <line x1="30.5" y1="27.5" x2="30.5" y2="36.5" stroke="#47382E" strokeWidth="1.5" />
    {/* Warm glowing window */}
    <rect x="27" y="30" width="4.5" height="4.5" rx="0.8" fill="#FFD56A" stroke="#47382E" strokeWidth="1.1" />
    {/* Steep burgundy gabled roof */}
    <polygon points="8,24 24,11 40,24 24,32" fill="#9A564E" stroke="#572D28" strokeWidth="1.5" strokeLinejoin="round" />
    <polygon points="24,11 40,24 24,32" fill="#7D433D" opacity="0.55" />
    {/* Chimney */}
    <rect x="29" y="12" width="4" height="7" rx="0.8" fill="#B5ABA0" stroke="#47382E" strokeWidth="1.2" />
  </svg>
);

export const RoadBridgeIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
    {/* Turquoise river beneath */}
    <ellipse cx="24" cy="34" rx="16" ry="7" fill="#4DB3C6" />
    <path d="M12,35 Q24,39 36,35" stroke="#E5FAFF" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    {/* Arched wooden footbridge */}
    <path d="M8,30 Q24,13 40,30 L40,35 Q24,20 8,35 Z" fill="#9F7250" stroke="#543925" strokeWidth="1.5" strokeLinejoin="round" />
    {/* Bridge balustrade */}
    <path d="M10,25 Q24,10 38,25" stroke="#6B4A31" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    <line x1="16" y1="20" x2="16" y2="27" stroke="#543925" strokeWidth="1.5" />
    <line x1="24" y1="16" x2="24" y2="23" stroke="#543925" strokeWidth="1.5" />
    <line x1="32" y1="20" x2="32" y2="27" stroke="#543925" strokeWidth="1.5" />
  </svg>
);

export const CastleIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
    {/* Cylindrical limestone keep */}
    <rect x="14" y="21" width="20" height="19" rx="2" fill="#DDD4C5" stroke="#6E675F" strokeWidth="1.5" />
    {/* Crenellations */}
    <path d="M12,21 L12,16 L16,16 L16,19 L20,19 L20,16 L24,16 L24,19 L28,19 L28,16 L32,16 L32,19 L36,19 L36,21 Z" fill="#E8E0D2" stroke="#6E675F" strokeWidth="1.3" strokeLinejoin="round" />
    {/* Rose-terracotta turret spire */}
    <polygon points="24,6 32,17 16,17" fill="#BC756B" stroke="#6E3F39" strokeWidth="1.4" strokeLinejoin="round" />
    {/* Arched wooden gate & glowing lancet */}
    <path d="M21,40 L21,33 Q24,29 27,33 L27,40 Z" fill="#634734" stroke="#433023" strokeWidth="1.2" />
    <rect x="22.3" y="23.5" width="3.4" height="5" rx="1.5" fill="#FFD56A" stroke="#6E675F" strokeWidth="1" />
    {/* Gold banner */}
    <polygon points="31,23 35,23 35,31 33,29.5 31,31" fill="#F2C641" stroke="#9B7718" strokeWidth="1" />
  </svg>
);

export const RockWaterfallIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
    {/* Mossy boulder massif */}
    <polygon points="9,35 15,17 27,14 39,24 38,36" fill="#8C9397" stroke="#50585D" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M15,17 Q22,12 29,16 Q25,20 15,19 Z" fill="#6D984A" />
    {/* Cascading cyan waterfall */}
    <path d="M23,18 Q28,26 27,37 L33,37 Q34,26 28,18 Z" fill="#62C6D3" />
    <line x1="26" y1="20" x2="29" y2="35" stroke="#ECFDFF" strokeWidth="1.6" strokeLinecap="round" />
    <ellipse cx="30" cy="37" rx="6" ry="2.5" fill="#E8FCFF" />
  </svg>
);

export const PropGazeboIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
    {/* Stone base */}
    <ellipse cx="24" cy="36" rx="13" ry="4.5" fill="#CFC7B8" stroke="#6E675F" strokeWidth="1.4" />
    {/* Columns */}
    <line x1="15" y1="22" x2="15" y2="35" stroke="#8E6548" strokeWidth="2.4" />
    <line x1="24" y1="22" x2="24" y2="36" stroke="#8E6548" strokeWidth="2.4" />
    <line x1="33" y1="22" x2="33" y2="35" stroke="#8E6548" strokeWidth="2.4" />
    {/* Terracotta hexagonal roof */}
    <polygon points="24,10 38,23 10,23" fill="#C47C72" stroke="#6E3F39" strokeWidth="1.5" strokeLinejoin="round" />
    <circle cx="24" cy="9.5" r="2.2" fill="#F2C641" />
  </svg>
);

export const EraserIcon: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-8 h-8" aria-hidden="true">
    <g transform="rotate(-32 24 24)">
      <rect x="11" y="16" width="26" height="15" rx="3.5" fill="#F8B4C0" stroke="#7A414E" strokeWidth="1.6" />
      <rect x="11" y="16" width="11" height="15" rx="3" fill="#F7F5F2" stroke="#7A414E" strokeWidth="1.6" />
      <line x1="22" y1="16" x2="22" y2="31" stroke="#7A414E" strokeWidth="1.4" />
    </g>
  </svg>
);

export const SunOrbIcon: React.FC<{ preset: string }> = ({ preset }) => {
  const isNight = preset === 'twilight';
  const isSunset = preset === 'sunset';
  return (
    <svg viewBox="0 0 48 48" className="w-9 h-9" aria-hidden="true">
      {isNight ? (
        <>
          <circle cx="24" cy="24" r="14" fill="#2A406B" />
          <path d="M27,13 A11,11 0 1,0 35,28 A8.5,8.5 0 1,1 27,13 Z" fill="#FFE694" />
          <circle cx="32" cy="16" r="1.5" fill="#FFF7D6" />
          <circle cx="15" cy="17" r="1.2" fill="#FFF7D6" />
        </>
      ) : (
        <>
          <circle cx="24" cy="24" r="10.5" fill={isSunset ? '#F59B56' : '#FFD45C'} stroke={isSunset ? '#B85A26' : '#C98A1B'} strokeWidth="1.5" />
          <circle cx="21.5" cy="21.5" r="4" fill="#FFF5C4" opacity="0.7" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="24"
              y1="7"
              x2="24"
              y2="11"
              stroke={isSunset ? '#F59B56' : '#F4B936'}
              strokeWidth="2.4"
              strokeLinecap="round"
              transform={`rotate(${deg} 24 24)`}
            />
          ))}
        </>
      )}
    </svg>
  );
};

// Sub-variant small swatch visuals
export const SwatchVisual: React.FC<{ variant: string }> = ({ variant }) => {
  switch (variant) {
    case 'grass':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <circle cx="18" cy="18" r="13" fill="#88B84E" />
          <path d="M12,22 L15,12 M18,24 L18,11 M24,22 L21,13" stroke="#527D32" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'dirt':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <circle cx="18" cy="18" r="13" fill="#D2B389" />
          <path d="M9,22 Q18,16 27,22" fill="#B59164" />
          <circle cx="14" cy="15" r="1.5" fill="#9E7B52" />
          <circle cx="22" cy="17" r="1.3" fill="#9E7B52" />
        </svg>
      );
    case 'stone':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <circle cx="18" cy="18" r="13" fill="#92979C" />
          <rect x="9" y="13" width="8" height="5" rx="1.5" fill="#B4B8BC" />
          <rect x="19" y="13" width="8" height="5" rx="1.5" fill="#A6AAAF" />
          <rect x="13" y="20" width="10" height="5" rx="1.5" fill="#B8BCC0" />
        </svg>
      );
    case 'forest':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <rect x="16" y="21" width="4" height="9" fill="#6B4C35" />
          <circle cx="18" cy="16" r="8.5" fill="#68A048" />
          <circle cx="21" cy="14" r="4.5" fill="#96C65D" />
        </svg>
      );
    case 'pink':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <rect x="16" y="21" width="4" height="9" fill="#6B4C35" />
          <circle cx="18" cy="16" r="8.5" fill="#F2A5B5" />
          <circle cx="21" cy="14" r="4.5" fill="#FBD5DF" />
        </svg>
      );
    case 'pine':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <rect x="16.5" y="24" width="3" height="6" fill="#6B4C35" />
          <polygon points="18,6 26,18 10,18" fill="#2A5852" />
          <polygon points="18,13 27,25 9,25" fill="#3B7268" />
        </svg>
      );
    case 'auto':
    case 'tudor':
    case 'harbor':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <rect x="10" y="18" width="16" height="11" fill={variant === 'harbor' ? '#9B7A5D' : '#EFECE1'} stroke="#47382E" strokeWidth="1.2" />
          <polygon points="8,18 18,9 28,18" fill={variant === 'tudor' ? '#4F637A' : variant === 'harbor' ? '#54685E' : '#96544D'} />
          <rect x="16" y="21" width="4" height="4" fill="#FFD56A" />
        </svg>
      );
    case 'tower':
    case 'palace':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <rect x="11" y="17" width="14" height="13" fill="#DDD4C5" stroke="#6E675F" strokeWidth="1.2" />
          <polygon points="18,7 26,17 10,17" fill={variant === 'palace' ? '#C47B71' : '#566A80'} />
          <rect x="16.5" y="21" width="3" height="5" fill="#FFD56A" />
        </svg>
      );
    case 'boulder':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <polygon points="8,26 13,13 24,12 29,24" fill="#8C9397" stroke="#50585D" strokeWidth="1.2" />
          <path d="M13,13 Q19,10 24,13 Q20,16 13,15 Z" fill="#6A9547" />
        </svg>
      );
    case 'spring':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <circle cx="18" cy="18" r="12" fill="#5FC2D0" />
          <path d="M13,14 Q18,22 23,14" stroke="#EFFFFF" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <circle cx="18" cy="24" r="3" fill="#E8FCFF" />
        </svg>
      );
    case 'gazebo':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <line x1="12" y1="18" x2="12" y2="28" stroke="#8E6548" strokeWidth="2.2" />
          <line x1="24" y1="18" x2="24" y2="28" stroke="#8E6548" strokeWidth="2.2" />
          <polygon points="18,8 28,19 8,19" fill="#C47C72" />
        </svg>
      );
    case 'fountain':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <ellipse cx="18" cy="25" rx="10" ry="4" fill="#DDD4C5" stroke="#6E675F" strokeWidth="1.2" />
          <ellipse cx="18" cy="24" rx="7.5" ry="2.5" fill="#63C4D1" />
          <rect x="16.5" y="14" width="3" height="10" fill="#CFC6B6" />
          <path d="M18,13 Q13,10 12,17 M18,13 Q23,10 24,17" stroke="#E5FAFF" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'flowers':
    default:
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7">
          <circle cx="18" cy="21" r="9" fill="#659B49" />
          <circle cx="14" cy="17" r="3" fill="#F27E89" />
          <circle cx="22" cy="18" r="3" fill="#F9D55C" />
          <circle cx="18" cy="14" r="2.8" fill="#C99EEB" />
        </svg>
      );
  }
};
