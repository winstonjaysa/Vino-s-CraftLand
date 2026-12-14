import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type DeerAnimState = 'graze' | 'lookup' | 'walk' | 'run';

interface AnkleLink {
  ankle: THREE.Object3D;
  ikFoot: THREE.Bone;
  relMat: THREE.Matrix4; // inv(ankleWorld) * ikFootWorld in bind pose
}

interface BoneAxisInfo {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  localLeftAxis: THREE.Vector3; // Deer's +X axis (left) in bone local space: -angle swings leg forward (+Z)!
  localUpAxis: THREE.Vector3;   // Deer's +Y axis (up) in bone local space for head yaw
}

export interface AnimatedDeerRig {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  updateAnimation: (dt: number, state: DeerAnimState) => void;
}

const _matA = new THREE.Matrix4();
const _matB = new THREE.Matrix4();
const _matInv = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _worldQ = new THREE.Quaternion();
const _invQ = new THREE.Quaternion();
const _deltaQ = new THREE.Quaternion();
const _tmpQ = new THREE.Quaternion();

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(20, 38, 30, 0.36)');
  grad.addColorStop(0.55, 'rgba(20, 38, 30, 0.16)');
  grad.addColorStop(1, 'rgba(20, 38, 30, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class DeerModelLibrary {
  private baseScene: THREE.Group | null = null;
  private eatClip: THREE.AnimationClip | null = null;
  private idleClip: THREE.AnimationClip | null = null;
  private walkClip: THREE.AnimationClip | null = null;
  private runClip: THREE.AnimationClip | null = null;

  private normalizedScale = 0.22;
  private groundOffsetY = 0;
  private loadPromise: Promise<boolean> | null = null;
  private shadowTex: THREE.CanvasTexture;
  private shadowMat: THREE.MeshBasicMaterial;
  private shadowGeo: THREE.PlaneGeometry;
  public isReady = false;

  constructor() {
    this.shadowTex = createContactShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.shadowGeo = new THREE.PlaneGeometry(0.58, 0.92);
    this.shadowGeo.rotateX(-Math.PI / 2);
  }

  public load(): Promise<boolean> {
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = new Promise<boolean>((resolve) => {
      const base = import.meta.env.BASE_URL;
      const loader = new GLTFLoader();
      loader.setPath(`${base}models/deer/`);
      loader.setResourcePath(`${base}models/deer/`);
      loader.load(
        'scene.gltf',
        (gltf) => {
          const scene = gltf.scene;

          // Hide heavy 78k-tri fur-card overlay (Material.001), keeping detailed 34k-tri Main deer body
          scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
              if (mat && mat.name === 'Material.001') {
                mesh.visible = false;
                return;
              }
              mesh.castShadow = false;
              mesh.receiveShadow = true;
              mesh.frustumCulled = false;
              if (mat && 'roughness' in mat) {
                const std = mat as THREE.MeshStandardMaterial;
                std.roughness = Math.max(std.roughness ?? 0.85, 0.86);
                std.metalness = 0.0;
                std.envMapIntensity = 0.25;
                std.needsUpdate = true;
              }
            }
          });

          scene.updateMatrixWorld(true);
          const box = new THREE.Box3();
          scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh && obj.visible) {
              box.expandByObject(obj);
            }
          });
          const size = box.getSize(new THREE.Vector3());
          if (size.y > 0.001) {
            this.normalizedScale = 0.92 / size.y;
            this.groundOffsetY = -box.min.y * this.normalizedScale;
          }

          // Synthesize real looping skeletal AnimationClips (Idle, Walk, Run) from exact bind-pose bone axes!
          const axes = this.captureAllBoneAxes(scene);
          this.eatClip = gltf.animations[0] ?? null;
          this.idleClip = this.buildIdleClip(axes);
          this.walkClip = this.buildWalkClip(axes);
          this.runClip = this.buildRunClip(axes);

          this.baseScene = scene;
          this.isReady = true;
          resolve(true);
        },
        undefined,
        (err) => {
          console.warn('Deer GLTF load failed, keeping procedural deer:', err);
          resolve(false);
        }
      );
    });

    return this.loadPromise;
  }

  private captureAllBoneAxes(root: THREE.Object3D): Map<string, BoneAxisInfo> {
    root.updateMatrixWorld(true);
    const map = new Map<string, BoneAxisInfo>();
    const names = [
      'Body_01',
      'Back_02',
      'Torso_08',
      'Torso2_09',
      'Torso3_018',
      'Neck1_019',
      'Neck2_020',
      'Neck3_021',
      'Head_022',
      'Ear1.L_023',
      'Ear1.R_028',
      'Tail1_038',
      'FrontShoulder.L_010',
      'FrontUpperLeg.L_011',
      'FrontLowerLeg.L_012',
      'FrontShoulder.R_014',
      'FrontUpperLeg.R_015',
      'FrontLowerLeg.R_016',
      'BackLeg.L_04',
      'BackUpperLeg.L_05',
      'BackLowerLeg.L_06',
      'BackLeg.R_034',
      'BackUpperLeg.R_035',
      'BackLowerLeg.R_036',
    ];
    for (const name of names) {
      const obj = root.getObjectByName(name);
      if (obj && (obj as THREE.Bone).isBone) {
        const bone = obj as THREE.Bone;
        bone.getWorldQuaternion(_worldQ);
        _invQ.copy(_worldQ).invert();
        map.set(name, {
          bone,
          restQuat: bone.quaternion.clone(),
          localLeftAxis: new THREE.Vector3(1, 0, 0).applyQuaternion(_invQ).normalize(),
          localUpAxis: new THREE.Vector3(0, 1, 0).applyQuaternion(_invQ).normalize(),
        });
      }
    }
    return map;
  }

  private makeQuatTrack(
    info: BoneAxisInfo | undefined,
    times: number[],
    evalAngles: (phase01: number) => [number, number] // [pitchRad around +X left, yawRad around +Y up]
  ): THREE.QuaternionKeyframeTrack | null {
    if (!info) return null;
    const values: number[] = [];
    for (let i = 0; i < times.length; i++) {
      const p = i / (times.length - 1);
      const [pitch, yaw] = evalAngles(p);
      _tmpQ.copy(info.restQuat);
      if (Math.abs(pitch) > 0.0001) {
        _deltaQ.setFromAxisAngle(info.localLeftAxis, pitch);
        _tmpQ.multiply(_deltaQ);
      }
      if (Math.abs(yaw) > 0.0001) {
        _deltaQ.setFromAxisAngle(info.localUpAxis, yaw);
        _tmpQ.multiply(_deltaQ);
      }
      values.push(_tmpQ.x, _tmpQ.y, _tmpQ.z, _tmpQ.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${info.bone.name}.quaternion`, times, values);
  }

  // Calm alert upright standing idle with gentle breathing, scanning head & twitching ears
  private buildIdleClip(axes: Map<string, BoneAxisInfo>): THREE.AnimationClip {
    const steps = 16;
    const duration = 3.2;
    const times = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * duration);
    const tracks: THREE.KeyframeTrack[] = [];

    const add = (name: string, fn: (p: number) => [number, number]) => {
      const t = this.makeQuatTrack(axes.get(name), times, fn);
      if (t) tracks.push(t);
    };

    const tau = Math.PI * 2;
    add('Body_01', (p) => [Math.sin(p * tau) * 0.018, 0]);
    add('Back_02', () => [0, 0]);
    add('Torso_08', () => [-0.02, 0]);
    add('Neck1_019', (p) => [-0.1 + Math.sin(p * tau) * 0.03, Math.sin(p * tau) * 0.16]);
    add('Neck2_020', (p) => [-0.06, Math.sin(p * tau) * 0.14]);
    add('Head_022', (p) => [0.06, Math.sin(p * tau) * 0.26]);
    add('Ear1.L_023', (p) => [Math.sin(p * tau * 2) * 0.12, 0]);
    add('Ear1.R_028', (p) => [-Math.sin(p * tau * 2 + 0.6) * 0.1, 0]);
    add('Tail1_038', (p) => [0.04, Math.sin(p * tau * 2) * 0.1]);

    // Hold all legs steady in clean upright stand pose
    for (const leg of [
      'FrontShoulder.L_010', 'FrontUpperLeg.L_011', 'FrontLowerLeg.L_012',
      'FrontShoulder.R_014', 'FrontUpperLeg.R_015', 'FrontLowerLeg.R_016',
      'BackLeg.L_04', 'BackUpperLeg.L_05', 'BackLowerLeg.L_06',
      'BackLeg.R_034', 'BackUpperLeg.R_035', 'BackLowerLeg.R_036',
    ]) {
      add(leg, () => [0, 0]);
    }

    return new THREE.AnimationClip('Deer_Idle', duration, tracks);
  }

  // Smooth 4-beat / diagonal quadruped walk cycle:
  // Remember: -angle around +X swings hanging leg FORWARD (+Z); +angle bends front knee back; -angle bends hind hock forward!
  private buildWalkClip(axes: Map<string, BoneAxisInfo>): THREE.AnimationClip {
    const steps = 20;
    const duration = 0.92;
    const times = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * duration);
    const tracks: THREE.KeyframeTrack[] = [];

    const add = (name: string, fn: (p: number) => [number, number]) => {
      const t = this.makeQuatTrack(axes.get(name), times, fn);
      if (t) tracks.push(t);
    };

    const tau = Math.PI * 2;
    add('Body_01', (p) => [Math.sin(p * tau * 2) * 0.03, 0]);
    add('Back_02', (p) => [Math.cos(p * tau * 2) * 0.025, 0]);
    add('Torso_08', (p) => [-Math.cos(p * tau * 2) * 0.025, 0]);
    add('Neck1_019', (p) => [-0.08 + Math.sin(p * tau * 2 - 0.6) * 0.06, 0]);
    add('Neck2_020', (p) => [-0.04, 0]);
    add('Head_022', (p) => [0.06 - Math.sin(p * tau * 2 - 0.6) * 0.05, 0]);
    add('Tail1_038', (p) => [0.1, Math.sin(p * tau) * 0.14]);

    // Diagonal gait phases: FL=0, BR=0.1, FR=0.5, BL=0.6
    const frontLeg = (p: number, offset: number): [number, number] => {
      const ph = (p + offset) * tau;
      return [-Math.sin(ph) * 0.34, 0];
    };
    const frontKnee = (p: number, offset: number): [number, number] => {
      const ph = (p + offset) * tau;
      // Lift knee during forward swing (when cos > 0)
      const lift = Math.max(0, Math.cos(ph));
      return [lift * 0.48, 0];
    };
    const backHip = (p: number, offset: number): [number, number] => {
      const ph = (p + offset) * tau;
      return [-Math.sin(ph) * 0.32, 0];
    };
    const backHock = (p: number, offset: number): [number, number] => {
      const ph = (p + offset) * tau;
      const lift = Math.max(0, Math.cos(ph));
      return [-lift * 0.42, 0];
    };

    add('FrontShoulder.L_010', (p) => [-Math.sin(p * tau) * 0.1, 0]);
    add('FrontUpperLeg.L_011', (p) => frontLeg(p, 0.0));
    add('FrontLowerLeg.L_012', (p) => frontKnee(p, 0.0));

    add('FrontShoulder.R_014', (p) => [-Math.sin((p + 0.5) * tau) * 0.1, 0]);
    add('FrontUpperLeg.R_015', (p) => frontLeg(p, 0.5));
    add('FrontLowerLeg.R_016', (p) => frontKnee(p, 0.5));

    add('BackLeg.L_04', (p) => [-Math.sin((p + 0.55) * tau) * 0.12, 0]);
    add('BackUpperLeg.L_05', (p) => backHip(p, 0.55));
    add('BackLowerLeg.L_06', (p) => backHock(p, 0.55));

    add('BackLeg.R_034', (p) => [-Math.sin((p + 0.05) * tau) * 0.12, 0]);
    add('BackUpperLeg.R_035', (p) => backHip(p, 0.05));
    add('BackLowerLeg.R_036', (p) => backHock(p, 0.05));

    return new THREE.AnimationClip('Deer_Walk', duration, tracks);
  }

  // Energetic bounding gallop / run cycle with flexed spine, tucked knees & raised alarm tail!
  private buildRunClip(axes: Map<string, BoneAxisInfo>): THREE.AnimationClip {
    const steps = 20;
    const duration = 0.54;
    const times = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * duration);
    const tracks: THREE.KeyframeTrack[] = [];

    const add = (name: string, fn: (p: number) => [number, number]) => {
      const t = this.makeQuatTrack(axes.get(name), times, fn);
      if (t) tracks.push(t);
    };

    const tau = Math.PI * 2;
    // Spine collects and extends rhythmically during gallop
    add('Body_01', (p) => [Math.cos(p * tau) * 0.11, 0]);
    add('Back_02', (p) => [-Math.sin(p * tau) * 0.14, 0]);
    add('Torso_08', (p) => [Math.sin(p * tau) * 0.15, 0]);
    add('Neck1_019', (p) => [-0.16 + Math.sin(p * tau - 0.5) * 0.12, 0]);
    add('Neck2_020', () => [-0.08, 0]);
    add('Head_022', (p) => [0.12 - Math.sin(p * tau - 0.5) * 0.08, 0]);
    // White-tail deer raises tail high while running!
    add('Tail1_038', (p) => [-0.65 + Math.sin(p * tau) * 0.15, 0]);

    // Rotary gallop: front legs slightly offset (0.0 & 0.12), hind legs drive opposite (0.5 & 0.62)
    add('FrontShoulder.L_010', (p) => [-Math.sin(p * tau) * 0.18, 0]);
    add('FrontUpperLeg.L_011', (p) => [-Math.sin(p * tau) * 0.56, 0]);
    add('FrontLowerLeg.L_012', (p) => [Math.max(0, Math.cos(p * tau)) * 0.78, 0]);

    add('FrontShoulder.R_014', (p) => [-Math.sin((p + 0.12) * tau) * 0.18, 0]);
    add('FrontUpperLeg.R_015', (p) => [-Math.sin((p + 0.12) * tau) * 0.56, 0]);
    add('FrontLowerLeg.R_016', (p) => [Math.max(0, Math.cos((p + 0.12) * tau)) * 0.78, 0]);

    add('BackLeg.L_04', (p) => [-Math.sin((p + 0.5) * tau) * 0.2, 0]);
    add('BackUpperLeg.L_05', (p) => [-Math.sin((p + 0.5) * tau) * 0.58, 0]);
    add('BackLowerLeg.L_06', (p) => [-Math.max(0, Math.cos((p + 0.5) * tau)) * 0.64, 0]);

    add('BackLeg.R_034', (p) => [-Math.sin((p + 0.62) * tau) * 0.2, 0]);
    add('BackUpperLeg.R_035', (p) => [-Math.sin((p + 0.62) * tau) * 0.58, 0]);
    add('BackLowerLeg.R_036', (p) => [-Math.max(0, Math.cos((p + 0.62) * tau)) * 0.64, 0]);

    return new THREE.AnimationClip('Deer_Run', duration, tracks);
  }

  public createDeer(): AnimatedDeerRig | null {
    if (!this.isReady || !this.baseScene) return null;

    const cloned = SkeletonUtils.clone(this.baseScene) as THREE.Group;
    cloned.scale.setScalar(this.normalizedScale);
    cloned.position.set(0, this.groundOffsetY, 0);

    const root = new THREE.Group();
    root.add(cloned);

    const shadowDecal = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadowDecal.position.set(0, 0.03, 0.05);
    root.add(shadowDecal);

    // Capture exact bind-pose offset between each lower-leg ankle tip and its detached IK hoof bone!
    // This keeps all 4 hooves welded seamlessly to the ankles during Walk/Run/Idle (ZERO leg stretching!).
    root.updateMatrixWorld(true);
    const anklePairs: [string, string][] = [
      ['FrontLowerLeg.L_end_013', 'IKFrontLeg.L_052'],
      ['FrontLowerLeg.R_end_017', 'IKFrontLeg.R_058'],
      ['BackLowerLeg.L_end_07', 'IKBackLeg.L_049'],
      ['BackLowerLeg.R_end_037', 'IKBackLeg.R_055'],
    ];
    const ankleLinks: AnkleLink[] = [];
    for (const [ankleName, ikName] of anklePairs) {
      const ankle = cloned.getObjectByName(ankleName);
      const ikObj = cloned.getObjectByName(ikName);
      if (ankle && ikObj && (ikObj as THREE.Bone).isBone) {
        const relMat = new THREE.Matrix4()
          .copy(ankle.matrixWorld)
          .invert()
          .multiply(ikObj.matrixWorld);
        ankleLinks.push({ ankle, ikFoot: ikObj as THREE.Bone, relMat });
      }
    }

    const mixer = new THREE.AnimationMixer(cloned);
    const makeAction = (clip: THREE.AnimationClip | null) => {
      if (!clip) return null;
      const a = mixer.clipAction(clip);
      a.loop = THREE.LoopRepeat;
      return a;
    };

    const actions: Record<DeerAnimState, THREE.AnimationAction | null> = {
      graze: makeAction(this.eatClip),
      lookup: makeAction(this.idleClip),
      walk: makeAction(this.walkClip),
      run: makeAction(this.runClip),
    };

    let currentState: DeerAnimState = 'graze';
    let currentAction = actions.graze ?? actions.lookup;
    if (currentAction) {
      currentAction.time = Math.random() * currentAction.getClip().duration;
      currentAction.play();
    }

    const syncHoovesToAnkles = () => {
      cloned.updateMatrixWorld(true);
      for (const link of ankleLinks) {
        const parent = link.ikFoot.parent;
        if (!parent) continue;
        // targetWorld = ankle.matrixWorld * relMat
        _matA.multiplyMatrices(link.ankle.matrixWorld, link.relMat);
        // targetLocal = inv(parent.matrixWorld) * targetWorld
        _matInv.copy(parent.matrixWorld).invert();
        _matB.multiplyMatrices(_matInv, _matA);
        _matB.decompose(_pos, _quat, _scale);
        link.ikFoot.position.copy(_pos);
        link.ikFoot.quaternion.copy(_quat);
      }
    };

    return {
      root,
      mixer,
      updateAnimation: (dt, state) => {
        if (state !== currentState) {
          const next = actions[state] ?? actions.lookup;
          if (next && next !== currentAction) {
            next.reset();
            next.setEffectiveWeight(1.0);
            next.setEffectiveTimeScale(1.0);
            next.play();
            if (currentAction) {
              const fade = state === 'run' ? 0.16 : 0.28;
              currentAction.crossFadeTo(next, fade, false);
            }
            currentAction = next;
          }
          currentState = state;
        }

        mixer.update(dt);

        // Whenever not purely eating, weld all 4 IK hoof bones directly to their ankle tips!
        const eatW = actions.graze ? actions.graze.getEffectiveWeight() : 0;
        if (eatW < 0.99) {
          syncHoovesToAnkles();
        }
      },
    };
  }

  public dispose(): void {
    this.shadowTex.dispose();
    this.shadowMat.dispose();
    this.shadowGeo.dispose();
    if (this.baseScene) {
      this.baseScene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (!mat) return;
            const std = mat as THREE.MeshStandardMaterial;
            std.map?.dispose();
            std.normalMap?.dispose();
            mat.dispose();
          });
        }
      });
    }
  }
}
