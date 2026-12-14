import React, { useEffect, useRef, useState } from 'react';
import { TimePreset } from '../core/types';

interface LoadingScreenProps {
  progress: number;
  stage: string;
  ready: boolean;
  timePreset: TimePreset;
  onFinished: () => void;
}

interface RippleBurst {
  id: number;
  x: number;
  y: number;
}

const CRAFTING_HINTS = [
  'Tap anywhere on the ocean to make ripples while your island awakens!',
  'Paint roads across open water to automatically arch a scenic bridge.',
  'Watch your cottages at night — festive lights & boat lanterns glow softly!',
  'Your island sky matches your real local time automatically.',
  'Use Look Around anytime to spin, tilt, and zoom freely on mobile or desktop.',
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  progress,
  stage,
  ready,
  timePreset,
  onFinished,
}) => {
  const [displayProgress, setDisplayProgress] = useState(12);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [hintIndex, setHintIndex] = useState(0);
  const [ripples, setRipples] = useState<RippleBurst[]>([]);
  const [exiting, setExiting] = useState(false);
  const nextIdRef = useRef(1);
  const finishedRef = useRef(false);

  // Smoothly advance visual progress bar toward actual loading progress
  useEffect(() => {
    const id = window.setInterval(() => {
      setDisplayProgress((prev) => {
        const target = ready ? 100 : Math.max(prev + 0.65, Math.min(96, progress));
        const next = prev + (target - prev) * 0.22;
        return Math.min(ready ? 100 : 96, next);
      });
    }, 55);
    return () => window.clearInterval(id);
  }, [progress, ready]);

  // Track elapsed loading time so longer loads show friendly reassuring messages
  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => {
      setElapsedSec((performance.now() - start) / 1000);
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  // Rotate helpful tips gently every 3.4s
  useEffect(() => {
    const id = window.setInterval(() => {
      setHintIndex((i) => (i + 1) % CRAFTING_HINTS.length);
    }, 3400);
    return () => window.clearInterval(id);
  }, []);

  // Dismiss smoothly once ready & visual bar reaches 99%+
  useEffect(() => {
    if (!ready || finishedRef.current) return;
    const minWait = elapsedSec < 0.75 ? Math.round((0.75 - elapsedSec) * 1000) : 140;
    const t1 = window.setTimeout(() => {
      setDisplayProgress(100);
      setExiting(true);
    }, minWait);
    const t2 = window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onFinished();
      }
    }, minWait + 440);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [ready, elapsedSec, onFinished]);

  const handleInteractiveTap = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id = nextIdRef.current++;
    setRipples((prev) => [...prev.slice(-7), { id, x, y }]);
    setHintIndex((i) => (i + 1) % CRAFTING_HINTS.length);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 980);
  };

  const isNight = timePreset === 'twilight';
  const isSunset = timePreset === 'sunset';

  const bgGradient = isNight
    ? 'linear-gradient(180deg, #162847 0%, #24436B 52%, #1D3A5B 100%)'
    : isSunset
    ? 'linear-gradient(180deg, #D9977E 0%, #ECC39B 46%, #4F8AA2 100%)'
    : 'linear-gradient(180deg, #72BCE0 0%, #A9DEF0 48%, #4C9EB5 100%)';

  const patienceLine = ready
    ? 'Your island realm is ready!'
    : elapsedSec >= 4.2
    ? 'Hold tight — finishing the last details, your playground is almost ready!'
    : elapsedSec >= 2.0
    ? 'Hang tight — your playground is almost ready!'
    : stage || 'Loading your assets…';

  const clampedPct = Math.round(Math.min(100, Math.max(8, displayProgress)));

  return (
    <div
      role="status"
      aria-live="polite"
      onPointerDown={handleInteractiveTap}
      style={{ background: bgGradient }}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden select-none px-5 transition-opacity duration-450 ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Ambient twinkling stars during night local time */}
      {isNight && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {[
            { top: '12%', left: '14%', delay: '0s', s: 5 },
            { top: '18%', left: '78%', delay: '0.7s', s: 6 },
            { top: '9%', left: '54%', delay: '1.3s', s: 4 },
            { top: '26%', left: '28%', delay: '0.4s', s: 5 },
            { top: '22%', left: '88%', delay: '1.7s', s: 4 },
            { top: '32%', left: '66%', delay: '0.9s', s: 5 },
            { top: '14%', left: '38%', delay: '1.1s', s: 3.5 },
          ].map((st, idx) => (
            <span
              key={idx}
              style={{
                top: st.top,
                left: st.left,
                width: st.s,
                height: st.s,
                animationDelay: st.delay,
              }}
              className="animate-twinkle absolute rounded-full bg-[#FFF6D6] shadow-[0_0_10px_rgba(255,244,196,0.9)]"
            />
          ))}
        </div>
      )}

      {/* Drifting painted clouds */}
      <svg
        aria-hidden="true"
        viewBox="0 0 180 64"
        className="animate-drift-cloud pointer-events-none absolute top-[10%] left-[8%] w-32 sm:w-44 opacity-75"
      >
        <path
          d="M28 50h118a18 18 0 0 0 2-36 26 26 0 0 0-49-8 20 20 0 0 0-34 8 18 18 0 0 0-37 14 14 14 0 0 0 0 22Z"
          fill={isNight ? '#34537D' : isSunset ? '#FFE6D0' : '#FFFFFF'}
        />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 180 64"
        className="animate-drift-cloud-slow pointer-events-none absolute top-[15%] right-[9%] w-28 sm:w-40 opacity-65"
      >
        <path
          d="M28 50h118a18 18 0 0 0 2-36 26 26 0 0 0-49-8 20 20 0 0 0-34 8 18 18 0 0 0-37 14 14 14 0 0 0 0 22Z"
          fill={isNight ? '#2F4D76' : isSunset ? '#FDE0C6' : '#F8FDFF'}
        />
      </svg>

      {/* Interactive click/tap water ripples & sparkle bursts */}
      {ripples.map((r) => (
        <React.Fragment key={r.id}>
          <span
            style={{ left: r.x, top: r.y }}
            className="animate-ripple-expand pointer-events-none absolute h-16 w-16 rounded-full border-2 border-[#FFF6D8]/85"
          />
          <span
            style={{ left: r.x, top: r.y }}
            className="animate-sparkle-pop pointer-events-none absolute text-xl text-[#FFE58F] drop-shadow"
          >
            ✦
          </span>
        </React.Fragment>
      ))}

      {/* Central Storybook Parchment Medallion & Bobbing Miniature Island */}
      <div className="relative z-10 flex w-full max-w-[380px] flex-col items-center text-center">
        {/* Animated floating miniature island SVG */}
        <div className="animate-float-island mb-3 relative">
          <svg
            viewBox="0 0 220 154"
            className="h-32 w-48 sm:h-36 sm:w-52 drop-shadow-[0_14px_22px_rgba(14,38,54,0.34)]"
            aria-hidden="true"
          >
            {/* Ocean glow & ripple rings */}
            <ellipse cx="110" cy="128" rx="92" ry="18" fill="#FFFFFF" fillOpacity="0.22" />
            <ellipse cx="110" cy="126" rx="74" ry="13" fill="#9CE5DF" fillOpacity="0.45" />
            {/* Sandy shoreline */}
            <path d="M36 118 Q110 135 184 118 Q174 102 150 98 L70 98 Q46 102 36 118 Z" fill="#E8CFA3" />
            {/* Lush green hills */}
            <path d="M46 112 Q84 78 118 96 Q152 78 176 112 Q110 124 46 112 Z" fill="#82B954" />
            <path d="M62 108 Q104 64 150 106 Q106 116 62 108 Z" fill="#9DCF5B" />
            {/* Cozy stone tower */}
            <rect x="97" y="56" width="22" height="44" rx="2" fill="#E4DCCB" stroke="#7A6B5C" strokeWidth="1.5" />
            <polygon points="93,57 108,30 123,57" fill="#C46B5E" stroke="#6E3B34" strokeWidth="1.5" />
            <line x1="108" y1="30" x2="108" y2="20" stroke="#DCAE44" strokeWidth="2" />
            <polygon points="108,20 120,24 108,28" fill="#E6B84C" />
            {/* Tower window (glows warm at night!) */}
            <rect
              x="105"
              y="68"
              width="6"
              height="9"
              rx="3"
              fill={isNight ? '#FFE082' : '#3C5468'}
            />
            {/* Cozy half-timbered cottage */}
            <rect x="122" y="80" width="26" height="22" rx="1.5" fill="#F4EAD5" stroke="#5A4232" strokeWidth="1.5" />
            <polygon points="118,81 135,64 152,81" fill="#6D8092" stroke="#425160" strokeWidth="1.5" />
            <rect x="131" y="88" width="7" height="7" rx="1" fill={isNight ? '#FFE082' : '#3C5468'} />
            {/* Christmas fairy lights on cottage eaves if night */}
            {isNight && (
              <g>
                <circle cx="122" cy="81" r="2.2" fill="#FFD966" />
                <circle cx="129" cy="82.5" r="2.2" fill="#FF6B72" />
                <circle cx="136" cy="82.5" r="2.2" fill="#6AE894" />
                <circle cx="143" cy="82" r="2.2" fill="#7BD6FF" />
                <circle cx="149" cy="81" r="2.2" fill="#FFD966" />
              </g>
            )}
            {/* Trees */}
            <circle cx="76" cy="86" r="13" fill="#5D964B" />
            <circle cx="72" cy="80" r="10" fill="#8BC452" />
            <circle cx="158" cy="91" r="11" fill="#F0AEC0" />
            <circle cx="155" cy="86" r="8" fill="#FAD0DC" />
            <polygon points="56,104 64,74 72,104" fill="#35685A" />
          </svg>
        </div>

        {/* Storybook Title */}
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#FFF8E6] drop-shadow-[0_3px_10px_rgba(18,40,56,0.48)]">
          Vino&apos;s CraftLand
        </h1>
        <p className="mt-1 text-xs sm:text-sm font-semibold tracking-wide text-[#FFF5D6]/95 drop-shadow-sm">
          Preparing your tiny island realm
        </p>

        {/* Parchment Progress Bar with Sailing Miniature Boat */}
        <div className="mt-6 w-full rounded-2xl border-2 border-[#FFF8E7]/85 bg-[#FCF8EC] p-4 shadow-[0_14px_34px_rgba(12,34,50,0.34)]">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold text-[#334857]">
            <span className="truncate text-left">{patienceLine}</span>
            <span className="shrink-0 tabular-nums text-[#9B6C28]">{clampedPct}%</span>
          </div>

          <div className="relative mt-4 h-3.5 w-full rounded-full bg-[#E5DEC9] p-0.5 shadow-inner">
            <div
              style={{ width: `${clampedPct}%` }}
              className="h-full rounded-full bg-gradient-to-r from-[#58B3C5] via-[#7BC97F] to-[#F2B749] transition-[width] duration-150"
            />
            {/* Tiny sailboat gliding along the progress tip */}
            <div
              style={{ left: `calc(${clampedPct}% - 12px)` }}
              className="animate-bob-boat pointer-events-none absolute -top-5 transition-[left] duration-150"
            >
              <svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true">
                <path d="M12 2 L12 14 L20 14 Z" fill="#FFFDF5" stroke="#8C6B47" strokeWidth="1" />
                <path d="M11 4 L11 14 L5 14 Z" fill="#FCE7B2" stroke="#8C6B47" strokeWidth="1" />
                <path d="M3 15 L21 15 L18 19 L6 19 Z" fill="#8B5A38" />
              </svg>
            </div>
          </div>

          {/* Interactive rotating hint */}
          <p className="mt-3 text-[11px] sm:text-xs font-medium leading-relaxed text-[#576B78]">
            {CRAFTING_HINTS[hintIndex]}
          </p>
        </div>
      </div>
    </div>
  );
};
