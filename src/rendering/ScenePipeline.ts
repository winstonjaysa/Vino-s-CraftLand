import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { WorldState, HALF_WORLD } from '../core/WorldState';
import {
  CellContent,
  InteractionMode,
  LookDragAction,
  SerializedWorld,
  TimePreset,
  ToolSelection,
} from '../core/types';
import { clamp } from '../core/noise';
import { createPainterlyTextures, PainterlyTextureLibrary } from './PainterlyTextures';
import { TerrainSystem } from './TerrainSystem';
import { WaterSystem } from './WaterSystem';
import { ChalkCursor } from './ChalkCursor';
import { solveArchitectureLayout } from '../procedural/ArchitectureGrammar';
import { ProceduralAssetFactory } from '../procedural/ProceduralAssetFactory';
import { SpringAnimator, SpringPreset } from '../simulation/SpringAnimator';
import { ParticleSystem } from '../simulation/ParticleSystem';
import { AgentsEngine } from '../simulation/AgentsEngine';
import { AudioEngine } from '../audio/AudioEngine';

export interface SceneCallbacks {
  onHistoryChange: (canUndo: boolean, canRedo: boolean) => void;
  onTimeChange: (timeOfDay: number, preset: TimePreset) => void;
  onLoadProgress?: (progress: number, stage: string, ready: boolean) => void;
}

const TIME_PRESETS: Record<TimePreset, number> = {
  morning: 0.22,
  midday: 0.46,
  sunset: 0.74,
  twilight: 0.94,
};

const MIN_CAM_DIST = 8.5;
const MAX_CAM_DIST = 210;

// Pre-allocated lighting colors so applyLighting() performs zero per-frame allocations
const COL_MORNING_KEY = new THREE.Color('#FFEAD0');
const COL_MORNING_SKY = new THREE.Color('#B4E2FA');
const COL_MORNING_GROUND = new THREE.Color('#7B9B70');
const COL_MORNING_FOG = new THREE.Color('#B0DCE5');
const COL_SUNSET_KEY = new THREE.Color('#FBB96E');
const COL_SUNSET_SKY = new THREE.Color('#DFB69C');
const COL_SUNSET_GROUND = new THREE.Color('#6F667A');
const COL_SUNSET_FOG = new THREE.Color('#E8C4A0');
const COL_NIGHT_KEY = new THREE.Color('#9ABCEB');
const COL_NIGHT_SKY = new THREE.Color('#2A4168');
const COL_NIGHT_GROUND = new THREE.Color('#1E2D47');
const COL_NIGHT_FOG = new THREE.Color('#1A2E4B');

// Maps the user's real local/country clock smoothly onto Vino's CraftLand solar timeline (0.14..0.95)
export function getLocalTimeOfDay(date = new Date()): number {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour >= 5.5 && hour < 9.5) {
    // Dawn -> Morning (0.17 -> 0.34)
    return 0.17 + ((hour - 5.5) / 4.0) * 0.17;
  }
  if (hour >= 9.5 && hour < 16.5) {
    // Late morning -> Bright afternoon (0.34 -> 0.58)
    return 0.34 + ((hour - 9.5) / 7.0) * 0.24;
  }
  if (hour >= 16.5 && hour < 19.5) {
    // Golden hour -> Sunset (0.58 -> 0.78)
    return 0.58 + ((hour - 16.5) / 3.0) * 0.20;
  }
  if (hour >= 19.5 && hour < 21.2) {
    // Dusk -> Starry Night (0.78 -> 0.94)
    return 0.78 + ((hour - 19.5) / 1.7) * 0.16;
  }
  // Starry Night (21:12 -> 05:30)
  return 0.94;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ScenePipeline {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;

  // Crisp planar water reflection pass (renders mirrored above-water world into 768px target)
  private reflectTarget: THREE.WebGLRenderTarget | null = null;
  private reflectCamera: THREE.PerspectiveCamera;
  private reflectMatrix = new THREE.Matrix4();
  private reflectClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05);
  private frameCounter = 0;

  // Crisp Painterly Post-Process Pass: zero blur + subtle 3% cold-press paper grain + light sunlit bloom
  private postTarget: THREE.WebGLRenderTarget | null = null;
  private postScene: THREE.Scene | null = null;
  private postCamera: THREE.OrthographicCamera | null = null;
  private postMaterial: THREE.ShaderMaterial | null = null;
  private postQuadGeo: THREE.PlaneGeometry | null = null;

  private textures: PainterlyTextureLibrary;
  private world: WorldState;
  private terrain: TerrainSystem;
  private water: WaterSystem;
  private cursor: ChalkCursor;
  private factory: ProceduralAssetFactory;
  private springs: SpringAnimator;
  private particles: ParticleSystem;
  private agents: AgentsEngine;
  public readonly audio: AudioEngine;

  private propsRoot = new THREE.Group();
  private activeMeshes = new Map<string, { mesh: THREE.Object3D; gx: number; gz: number }>();
  private starfield: THREE.Points | null = null;
  private starfieldMat: THREE.ShaderMaterial | null = null;
  private loadFallbackTimer = 0;

  // Scenic wide island overview on load (users can smoothly zoom in as close as 8.5!)
  private camTarget = new THREE.Vector3(0, 0.5, 0.35);
  private camTargetGoal = new THREE.Vector3(0, 0.5, 0.35);
  private camYaw = Math.PI * 0.24;
  private camYawGoal = Math.PI * 0.24;
  private camPitch = THREE.MathUtils.degToRad(36);
  private camPitchGoal = THREE.MathUtils.degToRad(36);
  private camDist = 36;
  private camDistGoal = 36;
  private isTouchDevice = false;

  private interactionMode: InteractionMode = 'paint';
  private lookDragAction: LookDragAction = 'orbit';
  private continuousOrbitYaw = 0;
  private continuousOrbitPitch = 0;
  private continuousZoom = 0;

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rayHit = new THREE.Vector3();

  private isPainting = false;
  private isPanning = false;
  private isOrbiting = false;
  private activePointers = new Map<number, { x: number; y: number; pointerType: string }>();
  private isPinching = false;
  private lastPinchDist = 0;
  private lastPinchCenterX = 0;
  private lastPinchCenterY = 0;
  private lastPinchAngle = 0;
  private pendingTouchPaint: {
    pointerId: number;
    startX: number;
    startY: number;
    clientX: number;
    clientY: number;
    timerId: number;
  } | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastPaintedCellKey = '';
  private lastPaintedGx = -1;
  private lastPaintedGz = -1;
  private hoverWorldPos: THREE.Vector3 | null = null;
  private keysHeld = new Set<string>();

  private toolSelection: ToolSelection = {
    tool: 'terrain',
    terrainVariant: 'grass',
    floraVariant: 'forest',
    villageVariant: 'auto',
    castleVariant: 'auto',
    rockVariant: 'boulder',
    propVariant: 'gazebo',
  };

  private timeOfDay = 0.46;
  private timeOfDayGoal = 0.46;
  private callbacks: SceneCallbacks;

  private clock = new THREE.Clock();
  private elapsedTime = 0;
  private frameId = 0;
  private disposed = false;
  private autosaveTimer = 0;

  private _sunDir = new THREE.Vector3();
  private _skyColor = new THREE.Color();
  private _groundColor = new THREE.Color();
  private _keyColor = new THREE.Color();
  private _fogColor = new THREE.Color();
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    // Crisp MSAA WebGL2 renderer with zero bloom wash-out for authentic matte storybook gouache
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5)
    );
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);

    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9CD1DE');
    // Push fog far back so the entire island stays crystal clear even at full zoom-out!
    this.fog = new THREE.Fog('#9CD1DE', 290, 620);
    this.scene.fog = this.fog;

    // Gentle environment bounce for external GLB models (boats/villagers/deer)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    // Frame the full island comfortably on both widescreen desktops and portrait phones (never loaded zoomed in!)
    if (w < h) {
      this.camDist = 46;
      this.camDistGoal = 46;
    }
    this.camera = new THREE.PerspectiveCamera(24, w / h, 0.4, 750);
    this.reflectCamera = new THREE.PerspectiveCamera(24, w / h, 0.4, 750);

    if (!this.isSoftwareGl) {
      const reflRes = this.isTouchDevice ? 384 : 512;
      this.reflectTarget = new THREE.WebGLRenderTarget(reflRes, reflRes, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      });
    }

    // Crisp sunlit afternoon lighting: warm afternoon sun (sole directional light so PCFSoftShadowMap is 100% pure!) + cool sky bounce
    this.hemiLight = new THREE.HemisphereLight('#9FD4FA', '#6E8F64', 0.88);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#FFF3D6', 1.65);
    this.keyLight.position.set(34, 42, 24);
    this.keyLight.castShadow = !this.isSoftwareGl;
    const shadowRes = this.isTouchDevice ? 1024 : 1536;
    this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.keyLight.shadow.camera.near = 6;
    this.keyLight.shadow.camera.far = 145;
    const d = 26;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.022;
    this.scene.add(this.keyLight);

    // Report early boot milestone for the interactive loading screen
    this.callbacks.onLoadProgress?.(18, 'Sculpting coastlines & meadows…', false);

    // Initialize subsystems
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createPainterlyTextures(maxAniso);
    this.initPainterlyPostProcess(w, h);
    this.initNightStarfield();
    this.world = new WorldState();
    this.terrain = new TerrainSystem(this.textures, this.isTouchDevice);
    this.water = new WaterSystem();
    if (this.reflectTarget) {
      this.water.setReflectionTexture(this.reflectTarget.texture);
    }
    this.cursor = new ChalkCursor();
    this.factory = new ProceduralAssetFactory(this.textures);
    this.springs = new SpringAnimator();
    this.particles = new ParticleSystem(this.textures);

    let readyDispatched = false;
    const finishLoading = (stage: string) => {
      if (readyDispatched || this.disposed) return;
      readyDispatched = true;
      window.clearTimeout(this.loadFallbackTimer);
      this.callbacks.onLoadProgress?.(100, stage, true);
    };

    this.agents = new AgentsEngine((loaded, total, stage) => {
      if (this.disposed) return;
      const pct = Math.min(98, 56 + Math.round((loaded / total) * 42));
      if (loaded >= total) {
        finishLoading('Your island realm is ready!');
      } else {
        this.callbacks.onLoadProgress?.(pct, stage, false);
      }
    });
    this.audio = new AudioEngine();

    this.scene.add(this.terrain.group);
    this.scene.add(this.water.mesh);
    this.scene.add(this.propsRoot);
    this.scene.add(this.particles.points);
    this.scene.add(this.agents.group);
    this.scene.add(this.cursor.group);

    // Restore saved island layout if present, while ALWAYS syncing village time to user's real local/country time!
    const restored = this.world.loadFromLocalStorage();
    if (!restored.loaded) {
      this.world.loadStarterIsland();
    }
    const localTime = getLocalTimeOfDay();
    this.timeOfDay = localTime;
    this.timeOfDayGoal = localTime;

    this.callbacks.onLoadProgress?.(42, 'Raising cottages, bridges & castle towers…', false);
    this.rebuildWorldVisuals(false);
    this.applyLighting(this.timeOfDay);
    this.updateCameraTransform();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.callbacks.onLoadProgress?.(56, 'Loading villagers, boats & wildlife…', false);

    // Guarantee users enter smoothly even on slow connections while heavier GLB rigs finish streaming in background
    this.loadFallbackTimer = window.setTimeout(() => {
      finishLoading('Opening your island playground…');
    }, 3800);

    this.attachEvents();
    this.callbacks.onHistoryChange(this.world.canUndo(), this.world.canRedo());
    this.callbacks.onTimeChange(this.timeOfDay, this.getNearestTimePreset(this.timeOfDay));

    this.tick();
  }

  private initNightStarfield(): void {
    const count = 420;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = 0.12 + Math.random() * (Math.PI * 0.42);
      const r = 300 + Math.random() * 55;
      positions[i * 3 + 0] = Math.cos(theta) * Math.cos(phi) * r;
      positions[i * 3 + 1] = Math.sin(phi) * r + 10;
      positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
      phases[i] = Math.random() * 10.0;
      sizes[i] = 1.6 + Math.pow(Math.random(), 2.2) * 3.0;
      const warm = Math.random();
      colors[i * 3 + 0] = THREE.MathUtils.lerp(0.80, 1.0, warm);
      colors[i * 3 + 1] = THREE.MathUtils.lerp(0.88, 0.95, warm);
      colors[i * 3 + 2] = THREE.MathUtils.lerp(1.0, 0.82, warm);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    this.starfieldMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        attribute float aSize;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = aColor;
          vTwinkle = 0.55 + 0.45 * sin(uTime * (1.4 + mod(aPhase, 1.8)) + aPhase * 6.283);
          gl_PointSize = uOpacity > 0.01 ? aSize * (0.85 + 0.3 * vTwinkle) : 0.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          if (uOpacity <= 0.01) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;
          float a = exp(-r2 * 26.0) * vTwinkle * uOpacity;
          gl_FragColor = vec4(vColor, a);
        }
      `,
    });

    this.starfield = new THREE.Points(geo, this.starfieldMat);
    this.starfield.frustumCulled = false;
    this.starfield.visible = false;
    this.scene.add(this.starfield);
  }

  public setToolSelection(sel: ToolSelection): void {
    this.toolSelection = { ...sel };
    this.audio.unlock();
    this.audio.playFoley('ui');
  }

  public setTimePreset(preset: TimePreset): void {
    this.timeOfDayGoal = TIME_PRESETS[preset];
    this.audio.unlock();
    this.audio.playFoley('ui');
    this.callbacks.onTimeChange(this.timeOfDayGoal, preset);
  }

  public cycleTimePreset(): void {
    const order: TimePreset[] = ['morning', 'midday', 'sunset', 'twilight'];
    const current = this.getNearestTimePreset(this.timeOfDayGoal);
    const next = order[(order.indexOf(current) + 1) % order.length];
    this.setTimePreset(next);
  }

  public setTimeOfDayContinuous(t: number): void {
    this.timeOfDayGoal = clamp(t, 0.05, 0.98);
    this.callbacks.onTimeChange(this.timeOfDayGoal, this.getNearestTimePreset(this.timeOfDayGoal));
  }

  public syncToLocalTime(): void {
    const localTime = getLocalTimeOfDay();
    this.timeOfDayGoal = localTime;
    this.audio.unlock();
    this.audio.playFoley('ui');
    this.callbacks.onTimeChange(this.timeOfDayGoal, this.getNearestTimePreset(this.timeOfDayGoal));
  }

  public getNearestTimePreset(t: number): TimePreset {
    if (t < 0.34) return 'morning';
    if (t < 0.62) return 'midday';
    if (t < 0.84) return 'sunset';
    return 'twilight';
  }

  public undo(): void {
    this.audio.unlock();
    if (this.world.undo()) {
      this.audio.playFoley('erase');
      this.rebuildWorldVisuals(false);
      this.world.saveToLocalStorage(this.timeOfDayGoal);
      this.callbacks.onHistoryChange(this.world.canUndo(), this.world.canRedo());
    }
  }

  public redo(): void {
    this.audio.unlock();
    if (this.world.redo()) {
      this.audio.playFoley('village');
      this.rebuildWorldVisuals(true);
      this.world.saveToLocalStorage(this.timeOfDayGoal);
      this.callbacks.onHistoryChange(this.world.canUndo(), this.world.canRedo());
    }
  }

  public loadPreset(kind: 'starter' | 'kingdom' | 'ocean'): void {
    this.audio.unlock();
    this.audio.playFoley('splash');
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const portrait = w < h;
    if (kind === 'ocean') {
      this.world.clearToOcean();
      this.camDistGoal = portrait ? 44 : 36;
      this.camTargetGoal.set(0, 0.4, 0);
    } else if (kind === 'kingdom') {
      this.world.loadGrandKingdomPreset();
      this.camDistGoal = portrait ? 50 : 40;
      this.camTargetGoal.set(-1.2, 0.7, -0.2);
    } else {
      this.world.loadStarterIsland();
      this.camDistGoal = portrait ? 46 : 36;
      this.camTargetGoal.set(0, 0.5, 0.35);
    }
    this.clearAllPropMeshes();
    this.agents.resetAllAgents();
    this.rebuildWorldVisuals(true);
    this.world.saveToLocalStorage(this.timeOfDayGoal);
    this.callbacks.onHistoryChange(this.world.canUndo(), this.world.canRedo());
  }

  public resetGame(): void {
    this.audio.unlock();
    this.audio.playFoley('splash');
    this.world.clearSavedStorage();
    this.world.loadStarterIsland();

    const localTime = getLocalTimeOfDay();
    this.timeOfDay = localTime;
    this.timeOfDayGoal = localTime;

    this.setInteractionMode('paint');
    this.setLookDragAction('orbit');
    this.resetCameraView();
    this.clearAllPropMeshes();
    this.agents.resetAllAgents();
    this.rebuildWorldVisuals(true);
    this.callbacks.onHistoryChange(this.world.canUndo(), this.world.canRedo());
    this.callbacks.onTimeChange(this.timeOfDayGoal, this.getNearestTimePreset(this.timeOfDayGoal));
  }

  public zoomStep(delta: number): void {
    // Multiplicative zoom so tapping +/- feels smooth & responsive at both close-up and wide overview distances
    const factor = Math.exp(delta * 0.042);
    this.camDistGoal = clamp(this.camDistGoal * factor, MIN_CAM_DIST, MAX_CAM_DIST);
  }

  public setInteractionMode(mode: InteractionMode): void {
    this.interactionMode = mode;
    this.cancelPendingTouchPaint();
    if (mode === 'look') {
      if (this.isPainting) {
        this.finishPaintStroke();
      }
      this.cursor.setState(false, 0, 0, false, false);
      this.hoverWorldPos = null;
    }
  }

  public setLookDragAction(action: LookDragAction): void {
    this.lookDragAction = action;
  }

  public orbitStep(deltaYawRad: number, deltaPitchRad = 0): void {
    this.camYawGoal += deltaYawRad;
    this.camPitchGoal = clamp(
      this.camPitchGoal + deltaPitchRad,
      THREE.MathUtils.degToRad(14),
      THREE.MathUtils.degToRad(68)
    );
  }

  public setCameraContinuousInput(input: { orbitYaw?: number; orbitPitch?: number; zoom?: number }): void {
    if (input.orbitYaw !== undefined) this.continuousOrbitYaw = input.orbitYaw;
    if (input.orbitPitch !== undefined) this.continuousOrbitPitch = input.orbitPitch;
    if (input.zoom !== undefined) this.continuousZoom = input.zoom;
  }

  public resetCameraView(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camTargetGoal.set(0, 0.5, 0.35);
    this.camYawGoal = Math.PI * 0.24;
    this.camPitchGoal = THREE.MathUtils.degToRad(36);
    this.camDistGoal = w < h ? 46 : 36;
  }

  public exportWorldJson(): string {
    return JSON.stringify(this.world.serialize(this.timeOfDayGoal), null, 2);
  }

  public importWorldJson(json: string): boolean {
    try {
      const parsed = JSON.parse(json) as SerializedWorld;
      const t = this.world.deserialize(parsed);
      this.timeOfDay = t;
      this.timeOfDayGoal = t;
      this.clearAllPropMeshes();
      this.agents.resetAllAgents();
      this.rebuildWorldVisuals(true);
      this.world.saveToLocalStorage(t);
      this.callbacks.onHistoryChange(this.world.canUndo(), this.world.canRedo());
      this.callbacks.onTimeChange(t, this.getNearestTimePreset(t));
      return true;
    } catch {
      return false;
    }
  }

  private initPainterlyPostProcess(w: number, h: number): void {
    if (this.isSoftwareGl) return;

    const dpr = this.renderer.getPixelRatio();
    const rw = Math.max(1, Math.floor(w * dpr));
    const rh = Math.max(1, Math.floor(h * dpr));
    const gl = this.renderer.getContext();
    const hasFloatRender =
      this.renderer.capabilities.isWebGL2 &&
      Boolean(gl.getExtension('EXT_color_buffer_float'));

    this.postTarget = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: hasFloatRender ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: this.renderer.capabilities.isWebGL2 ? 4 : 0,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.postMaterial = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.postTarget.texture },
        tPaper: { value: this.textures.paperGrain },
        uTexelSize: { value: new THREE.Vector2(1 / rw, 1 / rh) },
        uResolution: { value: new THREE.Vector2(rw, rh) },
        uExposure: { value: 1.06 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tPaper;
        uniform vec2 uTexelSize;
        uniform vec2 uResolution;
        uniform float uExposure;
        varying vec2 vUv;

        // ACES Filmic Tone Mapping
        vec3 acesToneMap(vec3 x) {
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        void main() {
          // Razor-crisp native frame (Kuwahara blur OFF, tilt-shift blur OFF so timber beams, shingles & grass blades stay crisp!)
          vec3 col = texture2D(tDiffuse, vUv).rgb;

          // Very light sunlit warm bloom ONLY on brightest specular sparkles & cream highlights (threshold: 0.90, strength: 0.15)
          vec2 bOff = uTexelSize * 2.5;
          vec3 bTap = (
            texture2D(tDiffuse, vUv + vec2(bOff.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv - vec2(bOff.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv + vec2(0.0, bOff.y)).rgb +
            texture2D(tDiffuse, vUv - vec2(0.0, bOff.y)).rgb
          ) * 0.25;
          float bLum = dot(bTap, vec3(0.299, 0.587, 0.114));
          vec3 warmBloom = bTap * smoothstep(0.90, 1.45, bLum) * vec3(1.0, 0.96, 0.88) * 0.15;
          col += warmBloom;

          // Crisp sunlit ACES filmic tone map + linear-to-sRGB
          col = acesToneMap(col * uExposure);
          col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

          // Subtle 3% cold-press watercolor paper grain unifying the illustration (ZERO vignette!)
          vec2 paperUv = vUv * (uResolution / 256.0);
          float paper = texture2D(tPaper, paperUv).r - 0.5;
          col = clamp(col + vec3(paper * 0.030), 0.0, 1.0);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.postQuadGeo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(this.postQuadGeo, this.postMaterial);
    this.postScene.add(quad);
  }

  private renderMainFrame(): void {
    if (this.postTarget && this.postScene && this.postCamera) {
      this.renderer.setRenderTarget(this.postTarget);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.postScene, this.postCamera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public captureScreenshot(): string {
    const prevVis = this.cursor.group.visible;
    this.cursor.group.visible = false;
    this.renderReflectionPass();
    this.renderMainFrame();
    const url = this.renderer.domElement.toDataURL('image/png');
    this.cursor.group.visible = prevVis;
    return url;
  }

  private renderReflectionPass(): void {
    if (!this.reflectTarget) return;

    this.reflectCamera.fov = this.camera.fov;
    this.reflectCamera.aspect = this.camera.aspect;
    this.reflectCamera.near = this.camera.near;
    this.reflectCamera.far = this.camera.far;
    this.reflectCamera.position.set(this.camera.position.x, -this.camera.position.y, this.camera.position.z);
    this.reflectCamera.up.set(0, 1, 0);
    this.reflectCamera.lookAt(this.camTarget.x, -this.camTarget.y, this.camTarget.z);
    this.reflectCamera.updateProjectionMatrix();
    this.reflectCamera.updateMatrixWorld();

    this.reflectMatrix.multiplyMatrices(
      this.reflectCamera.projectionMatrix,
      this.reflectCamera.matrixWorldInverse
    );
    this.water.setReflectionMatrix(this.reflectMatrix);

    const prevWaterVis = this.water.mesh.visible;
    const prevCursorVis = this.cursor.group.visible;
    const prevGrassVis = this.terrain.grassMesh.visible;
    const prevReedVis = this.terrain.reedMesh.visible;
    const prevFlowerVis = this.terrain.flowerMesh.visible;
    const prevParticlesVis = this.particles.points.visible;
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;

    // Skip instanced grass/reeds/flowers/particles during wavy water reflection pass to halve GPU vertex load!
    this.water.mesh.visible = false;
    this.cursor.group.visible = false;
    this.terrain.grassMesh.visible = false;
    this.terrain.reedMesh.visible = false;
    this.terrain.flowerMesh.visible = false;
    this.particles.points.visible = false;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.clippingPlanes = [this.reflectClipPlane];

    this.renderer.setRenderTarget(this.reflectTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, this.reflectCamera);
    this.renderer.setRenderTarget(null);

    this.renderer.clippingPlanes = [];
    this.renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.water.mesh.visible = prevWaterVis;
    this.cursor.group.visible = prevCursorVis;
    this.terrain.grassMesh.visible = prevGrassVis;
    this.terrain.reedMesh.visible = prevReedVis;
    this.terrain.flowerMesh.visible = prevFlowerVis;
    this.particles.points.visible = prevParticlesVis;
  }

  private disposeOwnedGeometries(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child.userData?.ownedGeometry && (child instanceof THREE.Mesh || child instanceof THREE.Points)) {
        child.geometry.dispose();
      }
    });
  }

  private clearAllPropMeshes(): void {
    for (const entry of this.activeMeshes.values()) {
      this.propsRoot.remove(entry.mesh);
      this.disposeOwnedGeometries(entry.mesh);
    }
    this.activeMeshes.clear();
    this.springs.clear();
  }

  private rebuildWorldVisuals(animateNew: boolean, epicenterGx?: number, epicenterGz?: number): void {
    this.terrain.rebuildFromWorld(this.world);
    this.water.updateShorelineSDF(this.world);

    const layout = solveArchitectureLayout(this.world);
    const nextIds = new Set<string>();

    const syncItem = (
      id: string,
      gx: number,
      gz: number,
      preset: SpringPreset,
      createFn: () => THREE.Group,
      burstPos?: { x: number; y: number; z: number }
    ) => {
      nextIds.add(id);
      if (!this.activeMeshes.has(id)) {
        const mesh = createFn();
        this.propsRoot.add(mesh);
        this.activeMeshes.set(id, { mesh, gx, gz });
        this.springs.register(id, mesh, gx, gz, preset, animateNew);
        if (animateNew && burstPos) {
          this.particles.emitPlacementBurst(burstPos.x, burstPos.y, burstPos.z, false);
        }
      }
    };

    for (const b of layout.buildings) {
      syncItem(b.id, b.gx, b.gz, 'building', () => this.factory.createBuildingMesh(b), b);
    }
    for (const br of layout.bridges) {
      syncItem(br.id, br.gx, br.gz, 'bridge', () => this.factory.createBridgeMesh(br), br);
    }
    for (const p of layout.piers) {
      syncItem(p.id, p.gx, p.gz, 'bridge', () => this.factory.createPierMesh(p), p);
    }
    for (const t of layout.trees) {
      syncItem(t.id, t.gx, t.gz, 'tree', () => this.factory.createTreeMesh(t), t);
    }
    for (const r of layout.rocks) {
      syncItem(r.id, r.gx, r.gz, 'rock', () => this.factory.createRockMesh(r), r);
    }
    for (const pr of layout.props) {
      syncItem(pr.id, pr.gx, pr.gz, 'building', () => this.factory.createPropMesh(pr), pr);
    }
    for (const wf of layout.waterfalls) {
      syncItem(wf.id, wf.gx, wf.gz, 'rock', () => this.factory.createWaterfallMesh(wf));
    }

    for (const [id, entry] of this.activeMeshes.entries()) {
      if (!nextIds.has(id)) {
        this.propsRoot.remove(entry.mesh);
        this.disposeOwnedGeometries(entry.mesh);
        this.springs.unregister(id);
        this.activeMeshes.delete(id);
      }
    }

    if (animateNew && epicenterGx !== undefined && epicenterGz !== undefined) {
      this.springs.triggerNeighborShake(epicenterGx, epicenterGz, 1.0);
    }

    this.particles.syncEmitters(layout);
    this.agents.syncWithWorld(this.world, layout);
  }

  private applyPaintAtCell(gx: number, gz: number, isInitialClick: boolean): void {
    if (!this.world.inBounds(gx, gz)) return;
    this.lastPaintedGx = gx;
    this.lastPaintedGz = gz;

    const sel = this.toolSelection;
    const wp = this.world.cellToWorld(gx, gz);
    let changed = false;
    let raisedFromSea = false;

    if (sel.tool === 'terrain') {
      const res = this.world.paintTerrain(gx, gz, sel.terrainVariant, isInitialClick);
      changed = res.changed;
      raisedFromSea = res.raisedFromSea;
      if (changed) {
        this.audio.playFoley(raisedFromSea ? 'splash' : 'terrain');
      }
    } else if (sel.tool === 'eraser') {
      const res = this.world.eraseCell(gx, gz);
      changed = res.changed;
      if (changed) {
        this.audio.playFoley('erase');
        const y = Math.max(0.1, this.world.sampleHeight(wp.x, wp.z));
        this.particles.emitPlacementBurst(wp.x, y, wp.z, res.loweredTerrain);
      }
    } else {
      let content = CellContent.Empty;
      let foley: 'tree' | 'village' | 'castle' | 'road' | 'rock' = 'village';

      if (sel.tool === 'flora') {
        content =
          sel.floraVariant === 'pine'
            ? CellContent.TreePine
            : sel.floraVariant === 'pink'
            ? CellContent.TreePink
            : CellContent.TreeForest;
        foley = 'tree';
      } else if (sel.tool === 'village') {
        content =
          sel.villageVariant === 'tudor'
            ? CellContent.VillageTudor
            : sel.villageVariant === 'harbor'
            ? CellContent.VillageHarbor
            : CellContent.VillageAuto;
        foley = 'village';
      } else if (sel.tool === 'road') {
        content = CellContent.Road;
        foley = 'road';
      } else if (sel.tool === 'castle') {
        content =
          sel.castleVariant === 'tower'
            ? CellContent.CastleTower
            : sel.castleVariant === 'palace'
            ? CellContent.CastlePalace
            : CellContent.CastleAuto;
        foley = 'castle';
      } else if (sel.tool === 'rock') {
        content = CellContent.Rock;
        foley = 'rock';
      } else if (sel.tool === 'prop') {
        content =
          sel.propVariant === 'fountain'
            ? CellContent.PropFountain
            : sel.propVariant === 'flowers'
            ? CellContent.PropFlowers
            : CellContent.PropGazebo;
        foley = 'village';
      }

      const res = this.world.paintContent(gx, gz, content);
      changed = res.changed;
      raisedFromSea = res.raisedFromSea;
      if (changed) {
        this.audio.playFoley(raisedFromSea ? 'splash' : foley);
      }
    }

    if (changed) {
      if (raisedFromSea) {
        this.water.emitSplashRipple(wp.x, wp.z);
        this.particles.emitPlacementBurst(wp.x, 0.2, wp.z, true);
      }
      this.agents.notifyBrushInteraction(wp.x, wp.z, this.world, 2.8);
      this.rebuildWorldVisuals(true, gx, gz);
      this.autosaveTimer = 1.2;
    }
  }

  private raycastWorld(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const hits = this.raycaster.intersectObject(this.terrain.terrainMesh, false);
    if (hits.length > 0 && hits[0].point.y >= -0.05) {
      return hits[0].point;
    }
    if (this.raycaster.ray.intersectPlane(this.seaPlane, this.rayHit)) {
      return this.rayHit.clone();
    }
    return null;
  }

  private applyLighting(t: number): { sunWarmth: number; twilight: number; nightGlow: number } {
    const sunWarmth = clamp(1.0 - Math.abs(t - 0.74) / 0.22, 0, 1);
    const twilight = clamp((t - 0.78) / 0.16, 0, 1);
    const morning = clamp(1.0 - Math.abs(t - 0.2) / 0.22, 0, 1);
    // Windows stay warm leaded glass in daytime and glow cozy honey-gold ONLY at sunset/twilight!
    const nightGlow = clamp((t - 0.66) / 0.22, 0, 1);

    const elevDeg =
      THREE.MathUtils.lerp(42, 16, Math.max(sunWarmth * 0.9, morning * 0.6)) * (1 - twilight * 0.45);
    const azimDeg = THREE.MathUtils.lerp(-25, 115, t);
    const elev = THREE.MathUtils.degToRad(elevDeg);
    const azim = THREE.MathUtils.degToRad(azimDeg);

    const sunDist = 58;
    this._sunDir
      .set(Math.cos(elev) * Math.cos(azim), Math.sin(elev), Math.cos(elev) * Math.sin(azim))
      .normalize();

    this.keyLight.position.copy(this._sunDir).multiplyScalar(sunDist).add(this.camTarget);
    this.keyLight.target.position.copy(this.camTarget);
    this.keyLight.target.updateMatrixWorld();

    // Crisp sunlit afternoon palette — warm golden sun + cool blue-green sky bounce + far horizon mist (#9CD1DE)
    this._keyColor.set('#FFF3D6');
    this._skyColor.set('#9FD4FA');
    this._groundColor.set('#6E8F64');
    this._fogColor.set('#9CD1DE');

    let keyIntensity = 1.65;
    let hemiIntensity = 0.88;

    if (morning > 0.01) {
      this._keyColor.lerp(COL_MORNING_KEY, morning);
      this._skyColor.lerp(COL_MORNING_SKY, morning);
      this._groundColor.lerp(COL_MORNING_GROUND, morning);
      this._fogColor.lerp(COL_MORNING_FOG, morning);
      keyIntensity = THREE.MathUtils.lerp(keyIntensity, 1.52, morning);
      hemiIntensity = THREE.MathUtils.lerp(hemiIntensity, 0.92, morning);
    }
    if (sunWarmth > 0.01) {
      this._keyColor.lerp(COL_SUNSET_KEY, sunWarmth);
      this._skyColor.lerp(COL_SUNSET_SKY, sunWarmth * 0.85);
      this._groundColor.lerp(COL_SUNSET_GROUND, sunWarmth * 0.65);
      this._fogColor.lerp(COL_SUNSET_FOG, sunWarmth * 0.9);
      keyIntensity = THREE.MathUtils.lerp(keyIntensity, 1.72, sunWarmth);
      hemiIntensity = THREE.MathUtils.lerp(hemiIntensity, 0.78, sunWarmth);
    }
    if (twilight > 0.01) {
      this._keyColor.lerp(COL_NIGHT_KEY, twilight);
      this._skyColor.lerp(COL_NIGHT_SKY, twilight);
      this._groundColor.lerp(COL_NIGHT_GROUND, twilight);
      this._fogColor.lerp(COL_NIGHT_FOG, twilight);
      keyIntensity = THREE.MathUtils.lerp(keyIntensity, 0.78, twilight);
      hemiIntensity = THREE.MathUtils.lerp(hemiIntensity, 0.58, twilight);
    }

    this.keyLight.color.copy(this._keyColor);
    this.keyLight.intensity = keyIntensity;
    this.hemiLight.color.copy(this._skyColor);
    this.hemiLight.groundColor.copy(this._groundColor);
    this.hemiLight.intensity = hemiIntensity;
    this.fog.color.copy(this._fogColor);
    (this.scene.background as THREE.Color).copy(this._fogColor);
    this.terrain.setAtmosphere(this._fogColor, this._sunDir, sunWarmth, twilight);

    if (this.starfield && this.starfieldMat) {
      const starOpacity = twilight > 0.14 ? clamp((twilight - 0.14) / 0.6, 0, 1) : 0;
      this.starfield.visible = starOpacity > 0.01;
      this.starfieldMat.uniforms.uOpacity.value = starOpacity;
      this.starfieldMat.uniforms.uTime.value = this.elapsedTime;
    }

    return { sunWarmth, twilight, nightGlow };
  }

  private updateCameraTransform(): void {
    const horizontalDist = Math.cos(this.camPitch) * this.camDist;
    const verticalDist = Math.sin(this.camPitch) * this.camDist;

    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * horizontalDist,
      this.camTarget.y + verticalDist,
      this.camTarget.z + Math.cos(this.camYaw) * horizontalDist
    );
    this.camera.lookAt(this.camTarget);
  }

  private attachEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('blur', this.onWindowBlur);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.activePointers.clear();
    this.isPinching = false;
    this.isPanning = false;
    this.isOrbiting = false;
    this.continuousOrbitYaw = 0;
    this.continuousOrbitPitch = 0;
    this.continuousZoom = 0;
    this.keysHeld.clear();
    this.cancelPendingTouchPaint();
    if (this.isPainting) {
      this.finishPaintStroke();
    }
  };

  private cancelPendingTouchPaint(): void {
    if (this.pendingTouchPaint) {
      window.clearTimeout(this.pendingTouchPaint.timerId);
      this.pendingTouchPaint = null;
    }
  }

  private beginPaintAtScreen(clientX: number, clientY: number): boolean {
    const hit = this.raycastWorld(clientX, clientY);
    if (!hit) return false;

    this.isPainting = true;
    this.world.beginStroke();
    const { gx, gz } = this.world.worldToCell(hit.x, hit.z);
    this.lastPaintedCellKey = `${gx},${gz}`;
    this.applyPaintAtCell(gx, gz, true);

    const wp = this.world.cellToWorld(gx, gz);
    this.hoverWorldPos = new THREE.Vector3(wp.x, hit.y, wp.z);
    this.cursor.setState(true, wp.x, wp.z, true, this.toolSelection.tool === 'eraser');
    return true;
  }

  private finishPaintStroke(): void {
    if (!this.isPainting) return;
    this.isPainting = false;

    // If a bridge stroke ended out in open water, automatically form a charming small grassy landing island!
    if (
      this.toolSelection.tool === 'road' &&
      this.lastPaintedGx >= 0 &&
      this.lastPaintedGz >= 0
    ) {
      const formedIslet = this.world.formSmallIslandsAtOpenBridgeEnds(
        this.lastPaintedGx,
        this.lastPaintedGz
      );
      if (formedIslet) {
        const wp = this.world.cellToWorld(this.lastPaintedGx, this.lastPaintedGz);
        this.water.emitSplashRipple(wp.x, wp.z);
        this.particles.emitPlacementBurst(wp.x, 0.25, wp.z, true);
        this.audio.playFoley('splash');
        this.rebuildWorldVisuals(true, this.lastPaintedGx, this.lastPaintedGz);
      }
    }

    this.lastPaintedCellKey = '';
    if (this.world.commitStroke()) {
      this.world.saveToLocalStorage(this.timeOfDayGoal);
      this.callbacks.onHistoryChange(this.world.canUndo(), this.world.canRedo());
    }
    if (this.hoverWorldPos && this.interactionMode === 'paint' && !this.isTouchDevice) {
      this.cursor.setState(
        true,
        this.hoverWorldPos.x,
        this.hoverWorldPos.z,
        false,
        this.toolSelection.tool === 'eraser'
      );
    } else {
      this.cursor.setState(false, 0, 0, false, false);
    }
  }

  private initPinchFromActivePointers(): void {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return;
    const p0 = pts[0];
    const p1 = pts[1];
    this.isPinching = true;
    this.lastPinchDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    this.lastPinchCenterX = (p0.x + p1.x) * 0.5;
    this.lastPinchCenterY = (p0.y + p1.y) * 0.5;
    this.lastPinchAngle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    this.activePointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      pointerType: e.pointerType,
    });
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    // Multi-touch (2+ fingers) ALWAYS transitions seamlessly to Pinch-Zoom + Two-Finger Pan + Twist Rotate
    if (this.activePointers.size >= 2) {
      this.cancelPendingTouchPaint();
      if (this.isPainting) {
        this.finishPaintStroke();
      }
      this.isPanning = false;
      this.isOrbiting = false;
      this.cursor.setState(false, 0, 0, false, false);
      this.initPinchFromActivePointers();
      return;
    }

    // Look Around mode: 1-finger drag / left-drag orbits (yaw + pitch) or pans cleanly without painting
    if (this.interactionMode === 'look') {
      this.cursor.setState(false, 0, 0, false, false);
      if (e.button === 2 || e.button === 1 || e.shiftKey || this.lookDragAction === 'pan') {
        this.isPanning = true;
      } else if (e.button === 0 || e.pointerType !== 'mouse') {
        this.isOrbiting = true;
      }
      return;
    }

    // Paint mode — Mouse navigation shortcuts:
    // Right-drag = Orbit (yaw + pitch), Middle-drag or Shift+drag = Pan, Alt+Left-drag = Orbit
    if (e.pointerType === 'mouse') {
      if (e.button === 1 || (e.shiftKey && (e.button === 0 || e.button === 2))) {
        this.isPanning = true;
        return;
      }
      if (e.button === 2 || (e.button === 0 && e.altKey)) {
        this.isOrbiting = true;
        return;
      }
      if (e.button !== 0) return;

      this.beginPaintAtScreen(e.clientX, e.clientY);
      return;
    }

    // Paint mode — Touch (1 finger): brief 65ms gesture guard so pinch-zoom never drops accidental blobs
    this.cancelPendingTouchPaint();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const timerId = window.setTimeout(() => {
      if (this.pendingTouchPaint && this.pendingTouchPaint.pointerId === pointerId && this.activePointers.size === 1) {
        const pt = this.pendingTouchPaint;
        this.pendingTouchPaint = null;
        this.beginPaintAtScreen(pt.clientX, pt.clientY);
      }
    }, 65);
    this.pendingTouchPaint = {
      pointerId,
      startX,
      startY,
      clientX: e.clientX,
      clientY: e.clientY,
      timerId,
    };
  };

  private onPointerMove = (e: PointerEvent): void => {
    const tracked = this.activePointers.get(e.pointerId);
    if (tracked) {
      tracked.x = e.clientX;
      tracked.y = e.clientY;
    }

    // Multi-touch 2-finger pinch zoom + pan + subtle twist rotate
    if (this.isPinching && this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const p0 = pts[0];
      const p1 = pts[1];
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const cx = (p0.x + p1.x) * 0.5;
      const cy = (p0.y + p1.y) * 0.5;
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);

      // Smooth pinch zoom across full close-up to wide archipelago range
      if (this.lastPinchDist > 12 && dist > 12) {
        const ratio = this.lastPinchDist / dist;
        this.camDistGoal = clamp(this.camDistGoal * Math.pow(ratio, 1.1), MIN_CAM_DIST, MAX_CAM_DIST);
      }

      // Two-finger pan
      const panDx = cx - this.lastPinchCenterX;
      const panDy = cy - this.lastPinchCenterY;
      const panScale = this.camDist * 0.0017;
      this._forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
      this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
      this.camTargetGoal.addScaledVector(this._right, -panDx * panScale);
      this.camTargetGoal.addScaledVector(this._forward, panDy * panScale * 1.45);
      this.clampCameraTarget();

      // Two-finger twist rotate (wrap shortest angle across ±PI)
      let dAngle = angle - this.lastPinchAngle;
      if (dAngle > Math.PI) dAngle -= Math.PI * 2;
      if (dAngle < -Math.PI) dAngle += Math.PI * 2;
      if (Math.abs(dAngle) < 0.35) {
        this.camYawGoal -= dAngle * 0.9;
      }

      this.lastPinchDist = dist;
      this.lastPinchCenterX = cx;
      this.lastPinchCenterY = cy;
      this.lastPinchAngle = angle;
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.isPanning) {
      const panScale = this.camDist * (e.pointerType === 'touch' ? 0.0020 : 0.00145);
      this._forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
      this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
      this.camTargetGoal.addScaledVector(this._right, -dx * panScale);
      this.camTargetGoal.addScaledVector(this._forward, dy * panScale * 1.45);
      this.clampCameraTarget();
      return;
    }

    if (this.isOrbiting) {
      const rotSpeed = e.pointerType === 'touch' ? 0.0082 : 0.0068;
      const tiltSpeed = e.pointerType === 'touch' ? 0.0062 : 0.0052;
      this.camYawGoal -= dx * rotSpeed;
      this.camPitchGoal = clamp(
        this.camPitchGoal + dy * tiltSpeed,
        THREE.MathUtils.degToRad(14),
        THREE.MathUtils.degToRad(68)
      );
      return;
    }

    // In Look Around mode, never hover-raycast or paint
    if (this.interactionMode === 'look') {
      return;
    }

    // If a single touch moved deliberately beyond 9px before the 65ms timer, begin painting immediately
    if (this.pendingTouchPaint && this.pendingTouchPaint.pointerId === e.pointerId) {
      this.pendingTouchPaint.clientX = e.clientX;
      this.pendingTouchPaint.clientY = e.clientY;
      const moved = Math.hypot(
        e.clientX - this.pendingTouchPaint.startX,
        e.clientY - this.pendingTouchPaint.startY
      );
      if (moved > 9 && this.activePointers.size === 1) {
        const pt = this.pendingTouchPaint;
        this.cancelPendingTouchPaint();
        this.beginPaintAtScreen(pt.clientX, pt.clientY);
      }
      return;
    }

    // Avoid idle hover cursor raycasting for touch devices when not actively painting
    if (e.pointerType === 'touch' && !this.isPainting) {
      return;
    }

    const hit = this.raycastWorld(e.clientX, e.clientY);
    if (!hit) {
      this.cursor.setState(false, 0, 0, false, false);
      this.hoverWorldPos = null;
      return;
    }

    const { gx, gz } = this.world.worldToCell(hit.x, hit.z);
    if (!this.world.inBounds(gx, gz)) {
      this.cursor.setState(false, 0, 0, false, false);
      this.hoverWorldPos = null;
      return;
    }

    const wp = this.world.cellToWorld(gx, gz);
    if (!this.hoverWorldPos) this.hoverWorldPos = new THREE.Vector3();
    this.hoverWorldPos.set(wp.x, Math.max(0, hit.y), wp.z);

    this.cursor.setState(true, wp.x, wp.z, this.isPainting, this.toolSelection.tool === 'eraser');

    this.agents.notifyBrushInteraction(wp.x, wp.z, this.world, 1.5);

    if (this.isPainting) {
      const key = `${gx},${gz}`;
      if (key !== this.lastPaintedCellKey) {
        this.lastPaintedCellKey = key;
        this.applyPaintAtCell(gx, gz, false);
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);

    // Quick single-finger tap in Paint mode (<65ms) paints that cell cleanly
    if (this.pendingTouchPaint && this.pendingTouchPaint.pointerId === e.pointerId) {
      const pt = this.pendingTouchPaint;
      this.cancelPendingTouchPaint();
      if (e.type === 'pointerup' && !this.isPinching && this.interactionMode === 'paint') {
        if (this.beginPaintAtScreen(pt.clientX, pt.clientY)) {
          this.finishPaintStroke();
        }
      }
    }

    if (this.isPinching && this.activePointers.size < 2) {
      this.isPinching = false;
      // Keep lastPointer synced with any remaining finger so there is zero jump
      if (this.activePointers.size === 1) {
        const rem = this.activePointers.values().next().value;
        if (rem) {
          this.lastPointerX = rem.x;
          this.lastPointerY = rem.y;
          if (this.interactionMode === 'look') {
            this.isOrbiting = this.lookDragAction === 'orbit';
            this.isPanning = this.lookDragAction === 'pan';
          }
        }
      }
    }

    if (this.activePointers.size === 0) {
      this.finishPaintStroke();
      this.isPanning = false;
      this.isOrbiting = false;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const speed = e.ctrlKey ? 0.0065 : 0.0018;
    const factor = Math.exp(e.deltaY * speed);
    this.camDistGoal = clamp(this.camDistGoal * factor, MIN_CAM_DIST, MAX_CAM_DIST);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keysHeld.add(e.key.toLowerCase());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.key.toLowerCase());
  };

  private clampCameraTarget(): void {
    const limit = HALF_WORLD * 0.74;
    this.camTargetGoal.x = clamp(this.camTargetGoal.x, -limit, limit);
    this.camTargetGoal.z = clamp(this.camTargetGoal.z, -limit, limit);
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.postTarget && this.postMaterial) {
      const dpr = this.renderer.getPixelRatio();
      const rw = Math.max(1, Math.floor(w * dpr));
      const rh = Math.max(1, Math.floor(h * dpr));
      this.postTarget.setSize(rw, rh);
      (this.postMaterial.uniforms.uTexelSize.value as THREE.Vector2).set(1 / rw, 1 / rh);
      (this.postMaterial.uniforms.uResolution.value as THREE.Vector2).set(rw, rh);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedTime += dt;

    const panSpd = this.camDist * 0.72 * dt;
    this._forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));

    if (this.keysHeld.has('w') || this.keysHeld.has('arrowup')) {
      this.camTargetGoal.addScaledVector(this._forward, panSpd);
    }
    if (this.keysHeld.has('s') || this.keysHeld.has('arrowdown')) {
      this.camTargetGoal.addScaledVector(this._forward, -panSpd);
    }
    if (this.keysHeld.has('d') || this.keysHeld.has('arrowright')) {
      this.camTargetGoal.addScaledVector(this._right, panSpd);
    }
    if (this.keysHeld.has('a') || this.keysHeld.has('arrowleft')) {
      this.camTargetGoal.addScaledVector(this._right, -panSpd);
    }
    if (this.keysHeld.has('q')) {
      this.camYawGoal += dt * 1.55;
    }
    if (this.keysHeld.has('e')) {
      this.camYawGoal -= dt * 1.55;
    }
    if (this.keysHeld.has('r')) {
      this.camPitchGoal = clamp(
        this.camPitchGoal + dt * 0.95,
        THREE.MathUtils.degToRad(14),
        THREE.MathUtils.degToRad(68)
      );
    }
    if (this.keysHeld.has('f')) {
      this.camPitchGoal = clamp(
        this.camPitchGoal - dt * 0.95,
        THREE.MathUtils.degToRad(14),
        THREE.MathUtils.degToRad(68)
      );
    }
    if (this.continuousOrbitYaw !== 0) {
      this.camYawGoal += this.continuousOrbitYaw * dt * 1.65;
    }
    if (this.continuousOrbitPitch !== 0) {
      this.camPitchGoal = clamp(
        this.camPitchGoal + this.continuousOrbitPitch * dt * 1.0,
        THREE.MathUtils.degToRad(14),
        THREE.MathUtils.degToRad(68)
      );
    }
    if (this.continuousZoom !== 0) {
      const zFactor = Math.exp(this.continuousZoom * dt * 1.35);
      this.camDistGoal = clamp(this.camDistGoal * zFactor, MIN_CAM_DIST, MAX_CAM_DIST);
    }
    this.clampCameraTarget();

    const camLambda = 10.0;
    this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, this.camTargetGoal.x, camLambda, dt);
    this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, this.camTargetGoal.z, camLambda, dt);
    this.camYaw = THREE.MathUtils.damp(this.camYaw, this.camYawGoal, camLambda, dt);
    this.camPitch = THREE.MathUtils.damp(this.camPitch, this.camPitchGoal, camLambda, dt);
    this.camDist = THREE.MathUtils.damp(this.camDist, this.camDistGoal, camLambda, dt);
    this.timeOfDay = THREE.MathUtils.damp(this.timeOfDay, this.timeOfDayGoal, 5.5, dt);

    this.updateCameraTransform();
    const { sunWarmth, twilight, nightGlow } = this.applyLighting(this.timeOfDay);

    this.terrain.update(this.elapsedTime, this.hoverWorldPos);
    this.water.update(this.elapsedTime, this._fogColor, this._sunDir, sunWarmth, twilight);
    this.factory.update(this.elapsedTime, nightGlow, this._sunDir, sunWarmth, twilight, this._fogColor);
    this.cursor.update(dt, this.elapsedTime, this.world);
    this.springs.update(dt, this.elapsedTime);
    this.particles.update(dt, this.elapsedTime, nightGlow);
    this.agents.update(dt, this.elapsedTime, this.world, nightGlow);

    // Gently turn any emergent windmill sails in the sea breeze
    for (const entry of this.activeMeshes.values()) {
      const blades = entry.mesh.userData.windmillBlades as THREE.Object3D | undefined;
      if (blades) {
        blades.rotation.z -= dt * 0.85;
      }
    }

    if (this.autosaveTimer > 0) {
      this.autosaveTimer -= dt;
      if (this.autosaveTimer <= 0) {
        this.world.saveToLocalStorage(this.timeOfDayGoal);
      }
    }

    // Update planar water mirror reflection every 3rd frame (4th on touch devices) for smooth FPS in large villages
    const reflStep = this.isTouchDevice ? 4 : 3;
    if (this.frameCounter % reflStep === 0) {
      this.renderReflectionPass();
    }
    this.frameCounter++;

    this.renderMainFrame();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.clearTimeout(this.loadFallbackTimer);
    this.cancelPendingTouchPaint();
    this.clearAllPropMeshes();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('blur', this.onWindowBlur);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    if (this.starfield) {
      this.starfield.geometry.dispose();
    }
    this.starfieldMat?.dispose();
    this.terrain.dispose();
    this.water.dispose();
    this.reflectTarget?.dispose();
    this.postTarget?.dispose();
    this.postMaterial?.dispose();
    this.postQuadGeo?.dispose();
    this.cursor.dispose();
    this.factory.dispose();
    this.particles.dispose();
    this.agents.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
