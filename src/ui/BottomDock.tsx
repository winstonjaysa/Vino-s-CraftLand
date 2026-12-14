import React, { useState, useRef } from 'react';
import {
  Undo2,
  Redo2,
  Camera,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Download,
  Upload,
  Eye,
  EyeOff,
  Compass,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Hand,
  LocateFixed,
  Orbit,
  Clock,
  BookOpen,
  RefreshCw,
} from 'lucide-react';
import {
  CastleVariant,
  FloraVariant,
  InteractionMode,
  LookDragAction,
  PropVariant,
  RockVariant,
  TerrainVariant,
  TimePreset,
  ToolId,
  ToolSelection,
  VillageVariant,
} from '../core/types';
import {
  CastleIcon,
  EraserIcon,
  FloraIcon,
  PropGazeboIcon,
  RoadBridgeIcon,
  RockWaterfallIcon,
  SunOrbIcon,
  SwatchVisual,
  TerrainIcon,
  VillageIcon,
} from './ToolIcons';

interface BottomDockProps {
  selection: ToolSelection;
  interactionMode: InteractionMode;
  lookDragAction: LookDragAction;
  onSetInteractionMode: (mode: InteractionMode) => void;
  onSetLookDragAction: (action: LookDragAction) => void;
  onOrbitStep: (deltaYawRad: number, deltaPitchRad?: number) => void;
  onZoomStep: (delta: number) => void;
  onCameraContinuous: (input: { orbitYaw?: number; orbitPitch?: number; zoom?: number }) => void;
  onResetCamera: () => void;
  onSelectTool: (next: ToolSelection) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  timeOfDay: number;
  timePreset: TimePreset;
  onCycleTime: () => void;
  onSelectTimePreset: (preset: TimePreset) => void;
  onScrubTime: (t: number) => void;
  onSyncLocalTime: () => void;
  muted: boolean;
  onToggleMute: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  onScreenshot: () => void;
  onLoadPreset: (kind: 'starter' | 'kingdom' | 'ocean') => void;
  onResetGame: () => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
  onShowWelcome: () => void;
}

interface SubOption {
  value: string;
  label: string;
}

const SUB_OPTIONS: Partial<Record<ToolId, SubOption[]>> = {
  terrain: [
    { value: 'grass', label: 'Grass' },
    { value: 'dirt', label: 'Dirt' },
    { value: 'stone', label: 'Stone' },
  ],
  flora: [
    { value: 'forest', label: 'Forest' },
    { value: 'pink', label: 'Pink' },
    { value: 'pine', label: 'Pine' },
  ],
  village: [
    { value: 'auto', label: 'Auto' },
    { value: 'tudor', label: 'Tudor' },
    { value: 'harbor', label: 'Harbor' },
  ],
  castle: [
    { value: 'auto', label: 'Wall' },
    { value: 'tower', label: 'Tower' },
    { value: 'palace', label: 'Palace' },
  ],
  prop: [
    { value: 'gazebo', label: 'Gazebo' },
    { value: 'fountain', label: 'Fountain' },
    { value: 'flowers', label: 'Flowers' },
  ],
};

const TOOL_BUTTONS: { id: ToolId; hotkey: string; title: string; icon: React.ReactNode }[] = [
  { id: 'terrain', hotkey: '1', title: 'Paint Land & Hills', icon: <TerrainIcon /> },
  { id: 'flora', hotkey: '2', title: 'Plant Trees & Blossoms', icon: <FloraIcon /> },
  { id: 'village', hotkey: '3', title: 'Paint Cottages & Harbors', icon: <VillageIcon /> },
  { id: 'road', hotkey: '4', title: 'Paint Roads & Bridges', icon: <RoadBridgeIcon /> },
  { id: 'castle', hotkey: '5', title: 'Build Castles & Palaces', icon: <CastleIcon /> },
  { id: 'rock', hotkey: '6', title: 'Place Mossy Boulders', icon: <RockWaterfallIcon /> },
  { id: 'prop', hotkey: '7', title: 'Garden Gazebos & Fountains', icon: <PropGazeboIcon /> },
  { id: 'eraser', hotkey: '8', title: 'Erase or Lower Land', icon: <EraserIcon /> },
];

export const BottomDock: React.FC<BottomDockProps> = ({
  selection,
  interactionMode,
  lookDragAction,
  onSetInteractionMode,
  onSetLookDragAction,
  onOrbitStep,
  onZoomStep,
  onCameraContinuous,
  onResetCamera,
  onSelectTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  timeOfDay,
  timePreset,
  onCycleTime,
  onSelectTimePreset,
  onScrubTime,
  onSyncLocalTime,
  muted,
  onToggleMute,
  zenMode,
  onToggleZenMode,
  onScreenshot,
  onLoadPreset,
  onResetGame,
  onExportJson,
  onImportJson,
  onShowWelcome,
}) => {
  const [sunOpen, setSunOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLookMode = interactionMode === 'look';
  const activeSubOptions = !isLookMode ? SUB_OPTIONS[selection.tool] : undefined;

  const getActiveSubValue = (): string => {
    switch (selection.tool) {
      case 'terrain':
        return selection.terrainVariant;
      case 'flora':
        return selection.floraVariant;
      case 'village':
        return selection.villageVariant;
      case 'castle':
        return selection.castleVariant;
      case 'rock':
        return selection.rockVariant;
      case 'prop':
        return selection.propVariant;
      default:
        return '';
    }
  };

  const handleSelectSubVariant = (value: string) => {
    const next = { ...selection };
    if (selection.tool === 'terrain') next.terrainVariant = value as TerrainVariant;
    else if (selection.tool === 'flora') next.floraVariant = value as FloraVariant;
    else if (selection.tool === 'village') next.villageVariant = value as VillageVariant;
    else if (selection.tool === 'castle') next.castleVariant = value as CastleVariant;
    else if (selection.tool === 'rock') next.rockVariant = value as RockVariant;
    else if (selection.tool === 'prop') next.propVariant = value as PropVariant;
    onSelectTool(next);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const holdStateRef = useRef<{ held: boolean; timer: number }>({ held: false, timer: 0 });

  const stopCameraHold = () => {
    window.clearTimeout(holdStateRef.current.timer);
    holdStateRef.current.timer = 0;
    if (holdStateRef.current.held) {
      holdStateRef.current.held = false;
      onCameraContinuous({ orbitYaw: 0, orbitPitch: 0, zoom: 0 });
    }
  };

  const bindHold = (onStart: () => void, onTap: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      stopCameraHold();
      holdStateRef.current.held = false;
      holdStateRef.current.timer = window.setTimeout(() => {
        holdStateRef.current.held = true;
        onStart();
      }, 140);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      const wasHeld = holdStateRef.current.held;
      stopCameraHold();
      if (!wasHeld) {
        onTap();
      }
    },
    onPointerLeave: () => {
      stopCameraHold();
    },
    onPointerCancel: () => {
      stopCameraHold();
    },
  });

  // Zen / Photo mode: minimal unobtrusive restore button tucked neatly at bottom-right
  if (zenMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-end p-4 pb-safe">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onScreenshot}
            title="Save Screenshot"
            className="flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-white bg-[#FAF6EC] text-[#2B3E4C] shadow-lg transition-transform hover:scale-105 cursor-pointer"
          >
            <Camera className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onToggleZenMode}
            title="Show Toolbar (H)"
            className="flex h-11 items-center gap-2 rounded-full border-[3px] border-white bg-[#FAF6EC] px-4 text-sm font-semibold text-[#2B3E4C] shadow-lg transition-transform hover:scale-105 cursor-pointer whitespace-nowrap"
          >
            <Eye className="h-4 w-4" />
            <span>Show Dock</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Quiet top bar — clean wordmark left, contextual desktop hints right */}
      <div className="flex items-center justify-between px-4 sm:px-6 pt-safe">
        <div className="pointer-events-none select-none">
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white label-shadow whitespace-nowrap">
            Vino&apos;s CraftLand
          </h1>
        </div>
        <div className="pointer-events-none hidden md:flex items-center gap-2 text-xs font-medium text-white/95 label-shadow whitespace-nowrap">
          {isLookMode ? (
            <>
              <span>Drag to rotate &amp; tilt</span>
              <span aria-hidden="true">·</span>
              <span>Right-drag to pan</span>
              <span aria-hidden="true">·</span>
              <span>Scroll to zoom</span>
              <span aria-hidden="true">·</span>
              <span>Space to paint</span>
            </>
          ) : (
            <>
              <span>Drag to paint</span>
              <span aria-hidden="true">·</span>
              <span>Right-drag to rotate</span>
              <span aria-hidden="true">·</span>
              <span>Shift-drag to pan</span>
              <span aria-hidden="true">·</span>
              <span>Scroll to zoom</span>
            </>
          )}
        </div>
      </div>

      {/* Bottom centered low-profile floating dock (100% thumb-zone, mobile & desktop friendly) */}
      <div className="relative flex flex-col items-center pb-safe px-2 sm:px-3">
        {/* Pop-up Sun / Time-of-Day Scrubber Panel */}
        {sunOpen && (
          <div className="pointer-events-auto mb-2.5 w-[min(288px,92vw)] rounded-2xl border-2 border-white/90 bg-[#FCF9F0] p-3 text-[#273845] shadow-[0_12px_28px_rgba(16,38,54,0.28)]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold tracking-wide text-[#425A6B]">Sun &amp; Atmosphere</span>
              <span className="text-xs font-semibold capitalize text-[#8A6938]">
                {timePreset === 'twilight' ? 'Night' : timePreset}
              </span>
            </div>
            <input
              type="range"
              min={0.12}
              max={0.96}
              step={0.01}
              value={timeOfDay}
              onChange={(e) => onScrubTime(parseFloat(e.target.value))}
              aria-label="Time of day"
              className="mb-2.5 h-2.5 w-full cursor-pointer appearance-none rounded-full bg-gradient-to-r from-[#A8DCEF] via-[#FFD878] via-65% to-[#1A2E4B]"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {(['morning', 'midday', 'sunset', 'twilight'] as TimePreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onSelectTimePreset(p)}
                  className={`min-h-[36px] rounded-lg py-1 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    timePreset === p
                      ? 'bg-[#2C4859] text-white'
                      : 'bg-[#EDE7D9] text-[#3B505F] hover:bg-[#E2DAC7]'
                  }`}
                >
                  {p === 'twilight' ? 'Night' : p}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onSyncLocalTime}
              className="mt-2 flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1 text-xs font-semibold text-[#2E4250] hover:bg-[#E2DAC7] cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>
                Use Local Time ({new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})
              </span>
            </button>
          </div>
        )}

        {/* Pop-up Studio Settings & Presets Menu */}
        {menuOpen && (
          <div className="pointer-events-auto mb-2.5 w-[min(296px,92vw)] rounded-2xl border-2 border-white/90 bg-[#FCF9F0] p-3.5 text-[#273845] shadow-[0_12px_28px_rgba(16,38,54,0.28)]">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-[#243642] whitespace-nowrap">
                Vino&apos;s CraftLand
              </span>
              <button
                type="button"
                onClick={onToggleMute}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#EDE7D9] px-2.5 py-1 text-xs font-semibold text-[#2E4250] hover:bg-[#E2DAC8] cursor-pointer whitespace-nowrap"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{muted ? 'Muted' : 'Sound On'}</span>
              </button>
            </div>

            {/* Mobile quick Redo & Reset View row */}
            <div className="mb-2.5 grid grid-cols-2 gap-1.5 sm:hidden">
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] ${
                  canRedo ? 'cursor-pointer opacity-100' : 'cursor-not-allowed opacity-45'
                }`}
              >
                <Redo2 className="h-3.5 w-3.5" />
                <span>Redo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetCamera();
                  setMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] cursor-pointer"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                <span>Center View</span>
              </button>
            </div>

            <div className="mb-2.5">
              <div className="mb-1 text-[11px] font-semibold text-[#5C707E]">World Canvas</div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onLoadPreset('starter');
                    setMenuOpen(false);
                  }}
                  className="min-h-[38px] rounded-lg bg-[#EDE7D9] px-2 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
                >
                  Cove Island
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLoadPreset('kingdom');
                    setMenuOpen(false);
                  }}
                  className="min-h-[38px] rounded-lg bg-[#EDE7D9] px-2 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
                >
                  Royal Bay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLoadPreset('ocean');
                    setMenuOpen(false);
                  }}
                  className="min-h-[38px] rounded-lg bg-[#EDE7D9] px-2 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
                >
                  Open Sea
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onScreenshot();
                  setMenuOpen(false);
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#2C4859] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#233B49] cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Screenshot</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleZenMode();
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Photo Mode</span>
              </button>
              <button
                type="button"
                onClick={onExportJson}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Save File</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Load File</span>
              </button>
            </div>

            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmReset(false);
                  onShowWelcome();
                }}
                className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-2.5 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Welcome Card</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-[#F5E4DF] px-2.5 py-1.5 text-xs font-semibold text-[#8E3B2E] hover:bg-[#EED3CB] cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reset Game</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex min-h-[36px] items-center justify-center rounded-lg bg-[#EDE7D9] px-2.5 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              )}
            </div>

            {confirmReset && (
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-[#E5BFB5] bg-[#FDF1ED] px-2.5 py-2">
                <span className="text-[11px] font-semibold text-[#7A3227]">
                  Erase saved island &amp; start fresh?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    setMenuOpen(false);
                    onResetGame();
                  }}
                  className="min-h-[30px] shrink-0 rounded-md bg-[#B54B3C] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#9C3E30] cursor-pointer whitespace-nowrap"
                >
                  Reset Now
                </button>
              </div>
            )}

            <div className="mt-2.5 border-t border-[#E6DFCE] pt-2 text-[11px] leading-snug text-[#5B6F7D]">
              Tip: Pinch with 2 fingers to zoom &amp; pan anytime, or tap Look Around to rotate freely.
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        )}

        {/* Contextual Look Around Camera Strip (Orbit/Pan toggle + Rotate L/R + Zoom -/+ + Reset) */}
        {isLookMode && !sunOpen && !menuOpen && (
          <div className="pointer-events-auto mb-2 flex max-w-[96vw] items-center gap-0.5 sm:gap-1 rounded-full border-2 border-white bg-[#FAF6EC] px-1.5 py-1 text-[#263A47] shadow-[0_6px_18px_rgba(16,38,54,0.26)]">
            {/* 1-Finger Drag Mode Toggle: Orbit vs Pan */}
            <div className="flex items-center rounded-full bg-[#EAE2D0] p-0.5">
              <button
                type="button"
                onClick={() => onSetLookDragAction('orbit')}
                title="Drag to Rotate & Tilt"
                className={`flex min-h-[34px] sm:min-h-[36px] items-center gap-1 rounded-full px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  lookDragAction === 'orbit'
                    ? 'bg-[#2C4859] text-white shadow-sm'
                    : 'text-[#3B5160] hover:text-[#1D303C]'
                }`}
              >
                <Orbit className="h-3.5 w-3.5" />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={() => onSetLookDragAction('pan')}
                title="Drag to Move Across Island"
                className={`flex min-h-[34px] sm:min-h-[36px] items-center gap-1 rounded-full px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  lookDragAction === 'pan'
                    ? 'bg-[#2C4859] text-white shadow-sm'
                    : 'text-[#3B5160] hover:text-[#1D303C]'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
                <span>Move</span>
              </button>
            </div>

            <div className="mx-0.5 h-5 w-[1px] bg-[#D8CFBC]" />

            {/* Rotate Left (tap or hold) */}
            <button
              type="button"
              aria-label="Rotate Left"
              title="Rotate Left (Hold to spin)"
              {...bindHold(
                () => onCameraContinuous({ orbitYaw: 1 }),
                () => onOrbitStep(0.45)
              )}
              className="flex h-[36px] w-[36px] sm:h-[38px] sm:w-[38px] items-center justify-center rounded-full text-[#2A404F] hover:bg-[#EDE6D6] active:scale-95 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            {/* Rotate Right (tap or hold) */}
            <button
              type="button"
              aria-label="Rotate Right"
              title="Rotate Right (Hold to spin)"
              {...bindHold(
                () => onCameraContinuous({ orbitYaw: -1 }),
                () => onOrbitStep(-0.45)
              )}
              className="flex h-[36px] w-[36px] sm:h-[38px] sm:w-[38px] items-center justify-center rounded-full text-[#2A404F] hover:bg-[#EDE6D6] active:scale-95 cursor-pointer"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            {/* Zoom Out (tap or hold) */}
            <button
              type="button"
              aria-label="Zoom Out"
              title="Zoom Out (Hold)"
              {...bindHold(
                () => onCameraContinuous({ zoom: 1 }),
                () => onZoomStep(6)
              )}
              className="flex h-[36px] w-[36px] sm:h-[38px] sm:w-[38px] items-center justify-center rounded-full text-[#2A404F] hover:bg-[#EDE6D6] active:scale-95 cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" />
            </button>

            {/* Zoom In (tap or hold) */}
            <button
              type="button"
              aria-label="Zoom In"
              title="Zoom In (Hold)"
              {...bindHold(
                () => onCameraContinuous({ zoom: -1 }),
                () => onZoomStep(-6)
              )}
              className="flex h-[36px] w-[36px] sm:h-[38px] sm:w-[38px] items-center justify-center rounded-full text-[#2A404F] hover:bg-[#EDE6D6] active:scale-95 cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            {/* Reset View */}
            <button
              type="button"
              aria-label="Reset Camera View"
              title="Center View (0)"
              onClick={onResetCamera}
              className="flex h-[36px] w-[36px] sm:h-[38px] sm:w-[38px] items-center justify-center rounded-full text-[#2A404F] hover:bg-[#EDE6D6] active:scale-95 cursor-pointer"
            >
              <LocateFixed className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Compact Pop-up Sub-Variant Swatch Row when painting */}
        {activeSubOptions && !sunOpen && !menuOpen && (
          <div className="pointer-events-auto mb-2 flex items-end gap-2.5">
            {activeSubOptions.map((opt) => {
              const isActive = getActiveSubValue() === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectSubVariant(opt.value)}
                  className="group flex flex-col items-center gap-0.5 cursor-pointer focus-visible:outline-none"
                >
                  <div
                    className={`sub-swatch flex h-[38px] w-[38px] sm:h-[34px] sm:w-[34px] items-center justify-center rounded-full border-2 border-white bg-[#FAF5E8] shadow-[0_3px_10px_rgba(18,42,58,0.24)] ${
                      isActive ? 'sub-swatch-active' : ''
                    }`}
                  >
                    <div className="scale-[0.82] flex items-center justify-center">
                      <SwatchVisual variant={opt.value} />
                    </div>
                  </div>
                  <span className="text-[10px] font-bold tracking-wide text-white label-shadow">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Single-Row Responsive Medallion Dock: pinned Look toggle + scrollable tools on mobile + utility buttons */}
        <div className="pointer-events-auto flex w-full max-w-[96vw] sm:w-auto items-center justify-center gap-1.5 sm:gap-2">
          {/* Pinned Look Around Toggle (always 1 tap away on mobile & desktop!) */}
          <button
            type="button"
            aria-label={isLookMode ? 'Exit Look Around Mode' : 'Look Around — Rotate & Zoom'}
            aria-pressed={isLookMode}
            title={isLookMode ? 'Look Around Active — Tap to Paint (Space / V)' : 'Look Around — Rotate, Tilt & Zoom (Space / V)'}
            onClick={() => {
              setSunOpen(false);
              setMenuOpen(false);
              onSetInteractionMode(isLookMode ? 'paint' : 'look');
            }}
            className={`dock-medallion relative flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full border-[2.5px] border-white shadow-[0_4px_12px_rgba(18,42,58,0.28)] cursor-pointer focus-visible:outline-none ${
              isLookMode
                ? 'dock-medallion-active bg-[#2C4859] text-white'
                : 'bg-[#FAF6EC] text-[#2C4252]'
            }`}
          >
            <Orbit className="h-5 w-5" />
            <span className="pointer-events-none hidden sm:flex absolute -bottom-1 -left-0.5 h-[15px] w-[15px] items-center justify-center rounded-full bg-[#242B33] text-[9px] font-bold text-white shadow-sm">
              V
            </span>
          </button>

          <div className="h-5 w-[1.5px] shrink-0 rounded-full bg-white/45" />

          {/* Horizontally scrollable tools strip on phones (single row!), centered on tablets/desktop */}
          <div className="flex min-w-0 flex-1 sm:flex-none items-center gap-1.5 sm:gap-2 overflow-x-auto sm:overflow-visible no-scrollbar py-2 -my-2 px-1">
            {TOOL_BUTTONS.map((btn) => {
              const active = !isLookMode && selection.tool === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  aria-label={btn.title}
                  title={`${btn.title} (${btn.hotkey})`}
                  onClick={() => {
                    setSunOpen(false);
                    setMenuOpen(false);
                    onSelectTool({ ...selection, tool: btn.id });
                  }}
                  className={`dock-medallion relative flex h-[44px] w-[44px] sm:h-[42px] sm:w-[42px] shrink-0 items-center justify-center rounded-full border-[2.5px] border-white bg-[#FAF6EC] shadow-[0_4px_12px_rgba(18,42,58,0.26)] cursor-pointer focus-visible:outline-none ${
                    active ? 'dock-medallion-active' : ''
                  }`}
                >
                  <div className="scale-[0.82] sm:scale-[0.80] flex items-center justify-center">{btn.icon}</div>
                  {/* Hotkey Badge shown on desktop only */}
                  <span className="pointer-events-none hidden sm:flex absolute -bottom-1 -left-0.5 h-[15px] w-[15px] items-center justify-center rounded-full bg-[#242B33] text-[9px] font-bold tabular-nums text-white shadow-sm">
                    {btn.hotkey}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="h-5 w-[1.5px] shrink-0 rounded-full bg-white/45" />

          {/* Pinned Right Utilities */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Undo */}
            <button
              type="button"
              aria-label="Undo"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              className={`dock-medallion flex h-[42px] w-[42px] sm:h-[38px] sm:w-[38px] items-center justify-center rounded-full border-2 border-white bg-[#FAF6EC] text-[#2C4252] shadow-[0_4px_11px_rgba(18,42,58,0.24)] ${
                canUndo ? 'cursor-pointer opacity-100' : 'cursor-not-allowed opacity-50'
              }`}
            >
              <Undo2 className="h-4 w-4" />
            </button>

            {/* Redo (inline on sm+, inside Menu on compact phones to keep strip clean & 1-row) */}
            <button
              type="button"
              aria-label="Redo"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo (Ctrl+Y)"
              className={`dock-medallion hidden sm:flex h-[38px] w-[38px] items-center justify-center rounded-full border-2 border-white bg-[#FAF6EC] text-[#2C4252] shadow-[0_4px_11px_rgba(18,42,58,0.24)] ${
                canRedo ? 'cursor-pointer opacity-100' : 'cursor-not-allowed opacity-50'
              }`}
            >
              <Redo2 className="h-4 w-4" />
            </button>

            {/* Sun / Time-of-Day Orb */}
            <button
              type="button"
              aria-label="Time of Day & Sun Dial"
              onClick={() => {
                setMenuOpen(false);
                if (sunOpen) {
                  onCycleTime();
                } else {
                  setSunOpen(true);
                }
              }}
              onDoubleClick={onCycleTime}
              title="Time of Day & Sun Dial (T)"
              className={`dock-medallion flex h-[44px] w-[44px] sm:h-[42px] sm:w-[42px] items-center justify-center rounded-full border-[2.5px] border-white bg-[#FAF6EC] shadow-[0_4px_12px_rgba(18,42,58,0.26)] cursor-pointer ${
                sunOpen ? 'dock-medallion-active' : ''
              }`}
            >
              <div className="scale-[0.82] sm:scale-[0.80] flex items-center justify-center">
                <SunOrbIcon preset={timePreset} />
              </div>
            </button>

            {/* Settings, Presets & Photo Mode */}
            <button
              type="button"
              aria-label="Studio Settings"
              onClick={() => {
                setSunOpen(false);
                setConfirmReset(false);
                setMenuOpen((prev) => !prev);
              }}
              title="Studio Settings, Presets & Photo Mode"
              className={`dock-medallion flex h-[44px] w-[44px] sm:h-[40px] sm:w-[40px] items-center justify-center rounded-full border-2 border-white bg-[#FAF6EC] text-[#2C4252] shadow-[0_4px_11px_rgba(18,42,58,0.24)] cursor-pointer ${
                menuOpen ? 'dock-medallion-active' : ''
              }`}
            >
              {menuOpen ? <Compass className="h-4 w-4" /> : <SlidersHorizontal className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
