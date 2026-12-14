import React from 'react';
import { X } from 'lucide-react';

interface WelcomeCardProps {
  onClose: () => void;
}

export const WelcomeCard: React.FC<WelcomeCardProps> = ({ onClose }) => {
  const islandArtUrl = `${import.meta.env.BASE_URL}assets/aistudio/ttt_57a36fda.webp`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-card-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#143045]/58 p-3 sm:p-6 overflow-y-auto"
    >
      {/* Storybook Parchment Welcome Card (Portrait stacked on mobile, 2-column landscape on desktop) */}
      <div className="animate-card-pop relative my-auto w-full max-w-[410px] md:max-w-[840px] rounded-[26px] border-[3px] border-[#E7D8B6] bg-[#FDF8EA] p-4 sm:p-6 md:p-7 text-[#2A221B] shadow-[0_24px_60px_rgba(9,25,38,0.48)]">
        {/* Top-Right Circular Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Welcome Card"
          className="absolute top-3.5 right-3.5 z-20 flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#CBB68E] bg-[#FAF2DD] text-[#7D603E] shadow-sm transition-transform hover:scale-105 hover:bg-[#F3E6C6] active:scale-95 cursor-pointer"
        >
          <X className="h-4.5 w-4.5 stroke-[2.5]" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-[1.03fr_1fr] items-center gap-4 md:gap-7">
          {/* Desktop Left Column / Mobile Middle: Framed Hand-Illustrated Island Artwork */}
          <div className="order-2 md:order-1 flex flex-col items-center">
            <div className="relative w-full max-w-[330px] md:max-w-[390px] aspect-[1.02] overflow-hidden rounded-2xl border-2 border-[#C7A672] bg-[#8BCBE0] shadow-[inset_0_0_0_2px_rgba(255,248,230,0.85),0_8px_20px_rgba(61,44,24,0.16)]">
              <img
                src={islandArtUrl}
                alt="Hand-illustrated tiny island realm of Vino's CraftLand"
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{
                  width: '238%',
                  height: 'auto',
                  left: '-22.6%',
                  top: '-15.5%',
                }}
              />
            </div>
          </div>

          {/* Mobile Top + Bottom / Desktop Right Column: Ribbon Emblem, Copy, Golden CTA & Footer */}
          <div className="order-1 md:order-2 flex flex-col items-center text-center">
            {/* Curved Parchment Ribbon: WELCOME ABOARD! */}
            <div className="relative -mt-1 w-full max-w-[310px]">
              <svg viewBox="0 0 320 62" className="w-full h-auto drop-shadow-[0_2px_3px_rgba(122,74,34,0.18)]" aria-hidden="true">
                {/* Tiny decorative bunting left & right */}
                <path d="M8 46 Q28 39 48 34" fill="none" stroke="#B68B56" strokeWidth="1.4" />
                <polygon points="16,44 23,41 21,51" fill="#D9735B" />
                <polygon points="28,40 35,38 33,47" fill="#77AFC7" />
                <polygon points="40,36 46,35 45,43" fill="#E8BC57" />

                <path d="M312 46 Q292 39 272 34" fill="none" stroke="#B68B56" strokeWidth="1.4" />
                <polygon points="304,44 297,41 299,51" fill="#D9735B" />
                <polygon points="292,40 285,38 287,47" fill="#77AFC7" />
                <polygon points="280,36 274,35 275,43" fill="#E8BC57" />

                {/* Sparkle stars */}
                <path d="M40 16 L43 22 L49 24 L43 26 L40 32 L37 26 L31 24 L37 22 Z" fill="#E7B74E" />
                <path d="M278 13 L281 20 L288 22 L281 24 L278 31 L275 24 L268 22 L275 20 Z" fill="#E7B74E" />

                {/* Ribbon folds */}
                <path d="M34 32 L68 26 L68 48 L36 53 L46 42 Z" fill="#E5B789" stroke="#9B6339" strokeWidth="1.6" />
                <path d="M286 32 L252 26 L252 48 L284 53 L274 42 Z" fill="#E5B789" stroke="#9B6339" strokeWidth="1.6" />
                {/* Curved front ribbon */}
                <path
                  d="M54 24 Q160 4 266 24 L260 48 Q160 28 60 48 Z"
                  fill="#F7DFB4"
                  stroke="#9B6339"
                  strokeWidth="2"
                />
                <path id="welcomeArc" d="M68 40 Q160 20 252 40" fill="none" />
                <text
                  fill="#923828"
                  fontSize="16"
                  fontWeight="800"
                  letterSpacing="1.2"
                  fontFamily="Fraunces, Georgia, serif"
                >
                  <textPath href="#welcomeArc" startOffset="50%" textAnchor="middle">
                    WELCOME ABOARD!
                  </textPath>
                </text>
              </svg>
            </div>

            {/* Ornate Golden Serif Title: VINO'S CRAFTLAND */}
            <div className="-mt-1.5 flex items-center justify-center gap-2">
              <span aria-hidden="true" className="hidden sm:inline-block text-lg text-[#759B4E]">❧</span>
              <h2
                id="welcome-card-title"
                className="font-display text-[28px] sm:text-[34px] leading-[1.03] font-black tracking-tight text-[#C77722]"
                style={{
                  textShadow:
                    '0 2px 0 #70390E, 1.5px 0 0 #70390E, -1.5px 0 0 #70390E, 0 -1.5px 0 #70390E, 0 4px 10px rgba(112,57,14,0.22)',
                }}
              >
                <span className="block text-[26px] sm:text-[31px] text-[#E4A138]">VINO&apos;S</span>
                <span className="block text-[#D88B28]">CRAFTLAND</span>
              </h2>
              <span aria-hidden="true" className="hidden sm:inline-block text-lg text-[#759B4E] -scale-x-100">❧</span>
            </div>

            {/* Subtitle Ribbon Pill */}
            <div className="mt-2 rounded-full border border-[#C69C63] bg-gradient-to-b from-[#F9E6BC] to-[#EAD09B] px-3.5 py-1 text-[11px] sm:text-xs font-bold text-[#5C3A1B] shadow-xs">
              Build, Paint &amp; Explore Your Own Tiny Island Realm
            </div>

            {/* Desktop Copy + CTA + Footer (visible inline on desktop right column; on mobile shown below map cleanly) */}
            <div className="hidden md:flex md:flex-col md:items-center mt-4 w-full">
              <h3 className="text-lg font-extrabold tracking-tight text-[#2B2016]">
                Welcome to Vino&apos;s CraftLand!
              </h3>
              <p className="mt-2 max-w-[340px] text-[13.5px] leading-relaxed font-medium text-[#46382B]">
                Grab your brush, place your towers, and watch your tiny world come to life. Thank you for playing—we are so excited to have you on this creative journey!
              </p>
              <p className="mt-3 text-sm font-extrabold tracking-wide text-[#241B12]">
                HAPPY CRAFTING!
              </p>

              <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full max-w-[260px] rounded-full border-2 border-[#B96814] bg-gradient-to-b from-[#FFCE54] via-[#F5A623] to-[#DF8212] px-7 py-3 text-base font-extrabold tracking-wide text-white shadow-[inset_0_2px_0_rgba(255,250,224,0.75),0_6px_16px_rgba(181,100,15,0.36)] transition-transform hover:scale-[1.03] active:scale-[0.97] cursor-pointer"
                style={{ textShadow: '0 1.5px 2px rgba(124,62,6,0.75)' }}
              >
                START CRAFTING!
              </button>

              <div className="mt-4 flex items-center justify-center gap-2 text-[11.5px] font-semibold text-[#75614B]">
                <span>— A Tiny World Builder by Vino —</span>
              </div>
            </div>
          </div>

          {/* Mobile Copy + CTA + Footer (placed cleanly below the framed island artwork on portrait screens!) */}
          <div className="order-3 flex flex-col items-center text-center md:hidden">
            <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-[#2B2016]">
              Welcome to Vino&apos;s CraftLand!
            </h3>
            <p className="mt-1.5 max-w-[330px] text-xs sm:text-[13px] leading-relaxed font-medium text-[#46382B]">
              Grab your brush, place your towers, and watch your tiny world come to life. Thank you for playing—we are so excited to have you on this creative journey!
            </p>
            <p className="mt-2.5 text-xs sm:text-sm font-extrabold tracking-wide text-[#241B12]">
              HAPPY CRAFTING!
            </p>

            <button
              type="button"
              onClick={onClose}
              className="mt-3 w-full max-w-[240px] rounded-full border-2 border-[#B96814] bg-gradient-to-b from-[#FFCE54] via-[#F5A623] to-[#DF8212] px-6 py-2.5 text-sm sm:text-base font-extrabold tracking-wide text-white shadow-[inset_0_2px_0_rgba(255,250,224,0.75),0_6px_16px_rgba(181,100,15,0.36)] transition-transform active:scale-[0.97] cursor-pointer"
              style={{ textShadow: '0 1.5px 2px rgba(124,62,6,0.75)' }}
            >
              START CRAFTING!
            </button>

            <div className="mt-3 text-[11px] font-semibold text-[#75614B]">
              — A Tiny World Builder by Vino —
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
