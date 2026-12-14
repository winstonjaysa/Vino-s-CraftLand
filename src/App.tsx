import { useEffect, useRef, useState, useCallback } from 'react';
import { ScenePipeline } from './rendering/ScenePipeline';
import { BottomDock } from './ui/BottomDock';
import { TimePreset, ToolId, ToolSelection } from './core/types';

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

  const [selection, setSelection] = useState<ToolSelection>(INITIAL_SELECTION);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState(0.46);
  const [timePreset, setTimePreset] = useState<TimePreset>('midday');
  const [muted, setMuted] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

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
    });
    pipelineRef.current = pipeline;

    return () => {
      pipeline.dispose();
      pipelineRef.current = null;
    };
  }, []);

  const handleSelectTool = useCallback((next: ToolSelection) => {
    setSelection(next);
    pipelineRef.current?.setToolSelection(next);
  }, []);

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
    link.download = `brushland-kingdom-${Date.now()}.png`;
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

  const handleExportJson = useCallback(() => {
    const json = pipelineRef.current?.exportWorldJson();
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `brushland-save-${Date.now()}.json`;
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

  // Global keyboard shortcuts (1-8 tools, Ctrl/Cmd+Z undo, Ctrl/Cmd+Y redo, H photo mode, T time cycle)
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
        setSelection((prev) => {
          const next = { ...prev, tool };
          pipelineRef.current?.setToolSelection(next);
          return next;
        });
        return;
      }

      if (key === 'h') {
        setZenMode((prev) => !prev);
      } else if (key === 't') {
        pipelineRef.current?.cycleTimePreset();
      } else if (key === '=' || key === '+') {
        pipelineRef.current?.zoomStep(-7);
      } else if (key === '-') {
        pipelineRef.current?.zoomStep(7);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#A8D5DC]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="h-full w-full cursor-crosshair" />

      {/* Subtle storybook diorama edge framing & whisper-light watercolor grain */}
      <div className="pointer-events-none fixed inset-0 z-10 diorama-frame" />
      <div className="pointer-events-none fixed inset-0 z-10 paper-grain opacity-45" />

      {/* Minimal non-blocking feedback toast */}
      {toast && (
        <div className="pointer-events-none fixed top-5 left-1/2 z-30 -translate-x-1/2 rounded-full border-2 border-white bg-[#FAF6EC] px-4 py-1.5 text-xs font-semibold text-[#283C4A] shadow-md">
          {toast}
        </div>
      )}

      {/* Unobtrusive floating bottom dock */}
      <BottomDock
        selection={selection}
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
        muted={muted}
        onToggleMute={handleToggleMute}
        zenMode={zenMode}
        onToggleZenMode={() => setZenMode((z) => !z)}
        onScreenshot={handleScreenshot}
        onLoadPreset={handleLoadPreset}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
      />
    </main>
  );
}
