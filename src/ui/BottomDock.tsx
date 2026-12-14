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
} from 'lucide-react';
import {
  CastleVariant,
  FloraVariant,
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
  muted: boolean;
  onToggleMute: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  onScreenshot: () => void;
  onLoadPreset: (kind: 'starter' | 'kingdom' | 'ocean') => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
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
  rock: [
    { value: 'boulder', label: 'Boulder' },
    { value: 'spring', label: 'Waterfall' },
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
  { id: 'rock', hotkey: '6', title: 'Place Rocks & Waterfalls', icon: <RockWaterfallIcon /> },
  { id: 'prop', hotkey: '7', title: 'Garden Gazebos & Fountains', icon: <PropGazeboIcon /> },
  { id: 'eraser', hotkey: '8', title: 'Erase or Lower Land', icon: <EraserIcon /> },
];

export const BottomDock: React.FC<BottomDockProps> = ({
  selection,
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
  muted,
  onToggleMute,
  zenMode,
  onToggleZenMode,
  onScreenshot,
  onLoadPreset,
  onExportJson,
  onImportJson,
}) => {
  const [sunOpen, setSunOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeSubOptions = SUB_OPTIONS[selection.tool];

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

  // Zen / Photo mode: minimal unobtrusive restore button tucked neatly at bottom-right
  if (zenMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-end p-5">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onScreenshot}
            title="Save 4K Screenshot"
            className="flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-white bg-[#FAF6EC] text-[#2B3E4C] shadow-lg transition-transform hover:scale-105 cursor-pointer"
          >
            <Camera className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onToggleZenMode}
            title="Show Toolbar (H)"
            className="flex h-11 items-center gap-2 rounded-full border-[3px] border-white bg-[#FAF6EC] px-4 text-sm font-semibold text-[#2B3E4C] shadow-lg transition-transform hover:scale-105 cursor-pointer"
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
      {/* Quiet top-left wordmark — zero pills, zero boxes, zero telemetry */}
      <div className="flex items-start justify-between px-6 pt-5">
        <div className="pointer-events-none select-none">
          <h1 className="font-display text-2xl font-bold tracking-tight text-white label-shadow">
            Brushland
          </h1>
        </div>
        <div className="pointer-events-none hidden sm:flex items-center gap-2 text-xs font-medium text-white/90 label-shadow">
          <span>Drag to paint</span>
          <span aria-hidden="true">·</span>
          <span>Right-drag to pan</span>
          <span aria-hidden="true">·</span>
          <span>Q/E to orbit</span>
          <span aria-hidden="true">·</span>
          <span>Scroll to zoom</span>
        </div>
      </div>

      {/* Bottom centered low-profile floating medallion dock (leaves 92%+ viewport open) */}
      <div className="relative flex flex-col items-center pb-3 px-2.5">
        {/* Pop-up Sun / Time-of-Day Scrubber Panel */}
        {sunOpen && (
          <div className="pointer-events-auto mb-2.5 w-[276px] rounded-2xl border-2 border-white/90 bg-[#FCF9F0] p-3 text-[#273845] shadow-[0_12px_28px_rgba(16,38,54,0.28)]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold tracking-wide text-[#425A6B]">Sun & Atmosphere</span>
              <span className="text-xs font-semibold capitalize text-[#8A6938]">{timePreset}</span>
            </div>
            <input
              type="range"
              min={0.12}
              max={0.96}
              step={0.01}
              value={timeOfDay}
              onChange={(e) => onScrubTime(parseFloat(e.target.value))}
              aria-label="Time of day"
              className="mb-2.5 h-2 w-full cursor-pointer appearance-none rounded-full bg-gradient-to-r from-[#A8DCEF] via-[#FFD878] via-65% to-[#2F4674]"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {(['morning', 'midday', 'sunset', 'twilight'] as TimePreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onSelectTimePreset(p)}
                  className={`rounded-lg py-1 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    timePreset === p
                      ? 'bg-[#2C4859] text-white'
                      : 'bg-[#EDE7D9] text-[#3B505F] hover:bg-[#E2DAC7]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Pop-up Minimal Settings & Presets Menu */}
        {menuOpen && (
          <div className="pointer-events-auto mb-2.5 w-[282px] rounded-2xl border-2 border-white/90 bg-[#FCF9F0] p-3.5 text-[#273845] shadow-[0_12px_28px_rgba(16,38,54,0.28)]">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-[#243642]">Kingdom Studio</span>
              <button
                type="button"
                onClick={onToggleMute}
                className="flex items-center gap-1.5 rounded-lg bg-[#EDE7D9] px-2.5 py-1 text-xs font-semibold text-[#2E4250] hover:bg-[#E2DAC8] cursor-pointer"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{muted ? 'Muted' : 'Sound On'}</span>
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
                  className="rounded-lg bg-[#EDE7D9] px-2 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
                >
                  Cove Island
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLoadPreset('kingdom');
                    setMenuOpen(false);
                  }}
                  className="rounded-lg bg-[#EDE7D9] px-2 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
                >
                  Royal Bay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLoadPreset('ocean');
                    setMenuOpen(false);
                  }}
                  className="rounded-lg bg-[#EDE7D9] px-2 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer whitespace-nowrap"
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
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#2C4859] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#233B49] cursor-pointer"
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
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Photo Mode</span>
              </button>
              <button
                type="button"
                onClick={onExportJson}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Save File</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#EDE7D9] px-3 py-1.5 text-xs font-semibold text-[#2E4250] hover:bg-[#DFD7C4] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Load File</span>
              </button>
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

        {/* Compact Pop-up Sub-Variant Swatch Row directly above the main strip */}
        {activeSubOptions && !sunOpen && !menuOpen && (
          <div className="pointer-events-auto mb-2 flex items-end gap-2">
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
                    className={`sub-swatch flex h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-white bg-[#FAF5E8] shadow-[0_3px_10px_rgba(18,42,58,0.24)] ${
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

        {/* Compact Low-Profile Horizontal Medallion Strip */}
        <div className="pointer-events-auto flex max-w-[96vw] flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          {TOOL_BUTTONS.map((btn) => {
            const active = selection.tool === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                title={`${btn.title} (${btn.hotkey})`}
                onClick={() => {
                  setSunOpen(false);
                  setMenuOpen(false);
                  onSelectTool({ ...selection, tool: btn.id });
                }}
                className={`dock-medallion relative flex h-[42px] w-[42px] items-center justify-center rounded-full border-[2.5px] border-white bg-[#FAF6EC] shadow-[0_4px_12px_rgba(18,42,58,0.26)] cursor-pointer focus-visible:outline-none ${
                  active ? 'dock-medallion-active' : ''
                }`}
              >
                <div className="scale-[0.80] flex items-center justify-center">{btn.icon}</div>
                {/* Hotkey Badge tucked neatly at bottom-left */}
                <span className="pointer-events-none absolute -bottom-1 -left-0.5 flex h-[15px] w-[15px] items-center justify-center rounded-full bg-[#242B33] text-[9px] font-bold tabular-nums text-white shadow-sm">
                  {btn.hotkey}
                </span>
              </button>
            );
          })}

          {/* Subtle breathing divider */}
          <div className="mx-0.5 hidden h-5 w-[1.5px] rounded-full bg-white/45 sm:block" />

          {/* Undo */}
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            className={`dock-medallion flex h-[38px] w-[38px] items-center justify-center rounded-full border-2 border-white bg-[#FAF6EC] text-[#2C4252] shadow-[0_4px_11px_rgba(18,42,58,0.24)] ${
              canUndo ? 'cursor-pointer opacity-100' : 'cursor-not-allowed opacity-50'
            }`}
          >
            <Undo2 className="h-4 w-4" />
          </button>

          {/* Redo */}
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Y)"
            className={`dock-medallion flex h-[38px] w-[38px] items-center justify-center rounded-full border-2 border-white bg-[#FAF6EC] text-[#2C4252] shadow-[0_4px_11px_rgba(18,42,58,0.24)] ${
              canRedo ? 'cursor-pointer opacity-100' : 'cursor-not-allowed opacity-50'
            }`}
          >
            <Redo2 className="h-4 w-4" />
          </button>

          {/* Sun / Time-of-Day Orb */}
          <button
            type="button"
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
            className={`dock-medallion flex h-[42px] w-[42px] items-center justify-center rounded-full border-[2.5px] border-white bg-[#FAF6EC] shadow-[0_4px_12px_rgba(18,42,58,0.26)] cursor-pointer ${
              sunOpen ? 'dock-medallion-active' : ''
            }`}
          >
            <div className="scale-[0.80] flex items-center justify-center">
              <SunOrbIcon preset={timePreset} />
            </div>
          </button>

          {/* Kingdom Studio / Photo Mode & Save Settings */}
          <button
            type="button"
            onClick={() => {
              setSunOpen(false);
              setMenuOpen((prev) => !prev);
            }}
            title="Studio Settings, Presets & Photo Mode"
            className={`dock-medallion flex h-[40px] w-[40px] items-center justify-center rounded-full border-2 border-white bg-[#FAF6EC] text-[#2C4252] shadow-[0_4px_11px_rgba(18,42,58,0.24)] cursor-pointer ${
              menuOpen ? 'dock-medallion-active' : ''
            }`}
          >
            {menuOpen ? <Compass className="h-4 w-4" /> : <SlidersHorizontal className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
