import { useEffect, useRef, useState, useCallback } from 'react';
import { getLocalTimeOfDay, ScenePipeline } from './rendering/ScenePipeline';
import { BottomDock } from './ui/BottomDock';
import { LoadingScreen } from './ui/LoadingScreen';
import { WelcomeCard } from './ui/WelcomeCard';
import {
  InteractionMode,
  LookDragAction,
  TimePreset,
  ToolId,
  ToolSelection,
} from './core/types';

const WELCOME_STORAGE_KEY = 'vinos_craftland_welcomed_v1';
const EXISTING_WORLD_KEY = 'brushland_world_v2';
const WELCOME_COOKIE_TOKEN = 'vinos_craftland_welcomed=1';

function presetForTime(t: number): TimePreset {
  if (t < 0.34) return 'morning';
  if (t < 0.62) return 'midday';
  if (t < 0.84) return 'sunset';
  return 'twilight';
}

function markUserWelcomed(): void {
  try {
    window.localStorage.setItem(WELCOME_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota/privacy restrictions
  }
  try {
    document.cookie = `${WELCOME_COOKIE_TOKEN}; max-age=31536000; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie restrictions
  }
}

function isNewUser(): boolean {
  try {
    if (window.localStorage.getItem(WELCOME_STORAGE_KEY) === '1') {
      return false;
    }
    // Returning players who already have a saved island are NOT first-time users
    if (window.localStorage.getItem(EXISTING_WORLD_KEY) !== null) {
      markUserWelcomed();
      return false;
    }
  } catch {
    // Fall through to cookie check
  }
  try {
    if (document.cookie.includes(WELCOME_COOKIE_TOKEN)) {
      return false;
    }
  } catch {
    // Ignore cookie errors
  }
  return true;
}

const INITIAL_SELECTION: ToolSelection = {
  tool: 'terrain',
  terrainVariant: 'grass',
  floraVariant: 'forest',
  villageVariant: 'auto',
  castleVariant: 'auto',
  rockVariant: 'boulder',
  propVariant: 'gazebo',
};

const HOTKEY_TO_TOOL: Record<string, ToolId> = {
  '1': 'terrain',
  '2': 'flora',
  '3': 'village',
  '4': 'road',
  '5': 'castle',
  '6': 'rock',
  '7': 'prop',
  '8': 'eraser',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const pipelineRef = useRef<ScenePipeline | null>(null);

  const [initialLocalTime] = useState(() => getLocalTimeOfDay());
  const [selection, setSelection] = useState<ToolSelection>(INITIAL_SELECTION);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('paint');
  const [lookDragAction, setLookDragAction] = useState<LookDragAction>('orbit');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState(initialLocalTime);
  const [timePreset, setTimePreset] = useState<TimePreset>(() => presetForTime(initialLocalTime));
  const [muted, setMuted] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Interactive animated loading screen & new-user-only Welcome Aboard card
  const [loadProgress, setLoadProgress] = useState(14);
  const [loadStage, setLoadStage] = useState('Loading your assets…');
  const [sceneReady, setSceneReady] = useState(false);
  const [showLoading, setShowLoading] = useState(true);
  const [showWelcome, setShowWelcome] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2200);
  }, []);

  // Mount Three.js ScenePipeline once into isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const pipeline = new ScenePipeline(mount, {
      onHistoryChange: (u, r) => {
        setCanUndo(u);
        setCanRedo(r);
      },
      onTimeChange: (t, preset) => {
        setTimeOfDay(t);
        setTimePreset(preset);
      },
      onLoadProgress: (pct, stage, ready) => {
        setLoadProgress(pct);
        setLoadStage(stage);
        if (ready) {
          setSceneReady(true);
        }
      },
    });
    pipelineRef.current = pipeline;

    return () => {
      pipeline.dispose();
      pipelineRef.current = null;
    };
  }, []);

  const shouldShowWelcomeRef = useRef<boolean>(isNewUser());

  const handleLoadingFinished = useCallback(() => {
    setShowLoading(false);
    if (shouldShowWelcomeRef.current) {
      shouldShowWelcomeRef.current = false;
      markUserWelcomed();
      setShowWelcome(true);
    }
  }, []);

  const handleCloseWelcome = useCallback(() => {
    setShowWelcome(false);
    markUserWelcomed();
  }, []);

  const handleSetInteractionMode = useCallback((mode: InteractionMode) => {
    setInteractionMode(mode);
    pipelineRef.current?.setInteractionMode(mode);
  }, []);

  const handleSetLookDragAction = useCallback((action: LookDragAction) => {
    setLookDragAction(action);
    pipelineRef.current?.setLookDragAction(action);
  }, []);

  const handleSelectTool = useCallback((next: ToolSelection) => {
    setSelection(next);
    setInteractionMode('paint');
    pipelineRef.current?.setInteractionMode('paint');
    pipelineRef.current?.setToolSelection(next);
  }, []);

  const handleOrbitStep = useCallback((deltaYawRad: number, deltaPitchRad = 0) => {
    pipelineRef.current?.orbitStep(deltaYawRad, deltaPitchRad);
  }, []);

  const handleZoomStep = useCallback((delta: number) => {
    pipelineRef.current?.zoomStep(delta);
  }, []);

  const handleCameraContinuous = useCallback(
    (input: { orbitYaw?: number; orbitPitch?: number; zoom?: number }) => {
      pipelineRef.current?.setCameraContinuousInput(input);
    },
    []
  );

  const handleResetCamera = useCallback(() => {
    pipelineRef.current?.resetCameraView();
    showToast('View centered');
  }, [showToast]);

  const handleUndo = useCallback(() => {
    pipelineRef.current?.undo();
  }, []);

  const handleRedo = useCallback(() => {
    pipelineRef.current?.redo();
  }, []);

  const handleCycleTime = useCallback(() => {
    pipelineRef.current?.cycleTimePreset();
  }, []);

  const handleSelectTimePreset = useCallback((preset: TimePreset) => {
    pipelineRef.current?.setTimePreset(preset);
  }, []);

  const handleScrubTime = useCallback((t: number) => {
    pipelineRef.current?.setTimeOfDayContinuous(t);
  }, []);

  const handleSyncLocalTime = useCallback(() => {
    pipelineRef.current?.syncToLocalTime();
    const formatted = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    showToast(`Synced to local time (${formatted})`);
  }, [showToast]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      pipelineRef.current?.audio.setMuted(next);
      return next;
    });
  }, []);

  const handleScreenshot = useCallback(() => {
    const url = pipelineRef.current?.captureScreenshot();
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `vinos-craftland-${Date.now()}.png`;
    link.click();
    showToast('Saved kingdom screenshot');
  }, [showToast]);

  const handleLoadPreset = useCallback(
    (kind: 'starter' | 'kingdom' | 'ocean') => {
      pipelineRef.current?.loadPreset(kind);
      const label =
        kind === 'ocean' ? 'Cleared to Open Sea' : kind === 'kingdom' ? 'Loaded Royal Bay' : 'Loaded Cove Island';
      showToast(label);
    },
    [showToast]
  );

  const handleResetGame = useCallback(() => {
    setSelection(INITIAL_SELECTION);
    setInteractionMode('paint');
    setLookDragAction('orbit');
    pipelineRef.current?.setToolSelection(INITIAL_SELECTION);
    pipelineRef.current?.resetGame();
    showToast('Game reset to fresh Cove Island');
  }, [showToast]);

  const handleExportJson = useCallback(() => {
    const json = pipelineRef.current?.exportWorldJson();
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vinos-craftland-save-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Kingdom saved to file');
  }, [showToast]);

  const handleImportJson = useCallback(
    (text: string) => {
      const ok = pipelineRef.current?.importWorldJson(text);
      showToast(ok ? 'Kingdom loaded' : 'Could not read save file');
    },
    [showToast]
  );

  // Global keyboard shortcuts (1-8 tools, V/Space look mode, 0 reset view, Ctrl/Cmd+Z undo, H photo mode, T time cycle)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();

      if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          pipelineRef.current?.redo();
        } else {
          pipelineRef.current?.undo();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 'y') {
        e.preventDefault();
        pipelineRef.current?.redo();
        return;
      }

      if (HOTKEY_TO_TOOL[key]) {
        const tool = HOTKEY_TO_TOOL[key];
        setInteractionMode('paint');
        pipelineRef.current?.setInteractionMode('paint');
        setSelection((prev) => {
          const next = { ...prev, tool };
          pipelineRef.current?.setToolSelection(next);
          return next;
        });
        return;
      }

      if (key === 'v' || e.code === 'Space') {
        e.preventDefault();
        setInteractionMode((prev) => {
          const next: InteractionMode = prev === 'look' ? 'paint' : 'look';
          pipelineRef.current?.setInteractionMode(next);
          return next;
        });
      } else if (key === '0') {
        pipelineRef.current?.resetCameraView();
      } else if (key === 'h') {
        setZenMode((prev) => !prev);
      } else if (key === 't') {
        pipelineRef.current?.cycleTimePreset();
      } else if (key === '=' || key === '+') {
        pipelineRef.current?.zoomStep(-5.5);
      } else if (key === '-') {
        pipelineRef.current?.zoomStep(5.5);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#3B8EA8]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className={`h-full w-full ${
          interactionMode === 'look' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
        }`}
      />

      {/* Minimal non-blocking feedback toast */}
      {toast && (
        <div className="pointer-events-none fixed top-5 left-1/2 z-30 -translate-x-1/2 rounded-full border-2 border-white bg-[#FAF6EC] px-4 py-1.5 text-xs font-semibold text-[#283C4A] shadow-md whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Unobtrusive floating bottom dock */}
      <BottomDock
        selection={selection}
        interactionMode={interactionMode}
        lookDragAction={lookDragAction}
        onSetInteractionMode={handleSetInteractionMode}
        onSetLookDragAction={handleSetLookDragAction}
        onOrbitStep={handleOrbitStep}
        onZoomStep={handleZoomStep}
        onCameraContinuous={handleCameraContinuous}
        onResetCamera={handleResetCamera}
        onSelectTool={handleSelectTool}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        timeOfDay={timeOfDay}
        timePreset={timePreset}
        onCycleTime={handleCycleTime}
        onSelectTimePreset={handleSelectTimePreset}
        onScrubTime={handleScrubTime}
        onSyncLocalTime={handleSyncLocalTime}
        muted={muted}
        onToggleMute={handleToggleMute}
        zenMode={zenMode}
        onToggleZenMode={() => setZenMode((z) => !z)}
        onScreenshot={handleScreenshot}
        onLoadPreset={handleLoadPreset}
        onResetGame={handleResetGame}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onShowWelcome={() => setShowWelcome(true)}
      />

      {/* Interactive animated storybook loading screen */}
      {showLoading && (
        <LoadingScreen
          progress={loadProgress}
          stage={loadStage}
          ready={sceneReady}
          timePreset={timePreset}
          onFinished={handleLoadingFinished}
        />
      )}

      {/* Storybook Welcome Aboard card shown automatically for first-time players */}
      {!showLoading && showWelcome && <WelcomeCard onClose={handleCloseWelcome} />}
    </main>
  );
}
