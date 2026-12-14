import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VillagerRole } from './KayKitCharacterLoader';

export type BoatVariant = 'yacht' | 'jute';

export interface BoatPassengerSlot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  role: VillagerRole;
  seated: boolean;
  scaleMultiplier: number;
}

export interface BuiltBoatVisual {
  root: THREE.Group;
  variant: BoatVariant;
  passengerSlots: BoatPassengerSlot[];
  wakeZ: number;
  wakeScale: number;
}

export class BoatModelLibrary {
  private yachtTemplate: THREE.Group | null = null;
  private juteTemplate: THREE.Group | null = null;
  private loadPromise: Promise<boolean> | null = null;
  public isReady = false;

  public load(): Promise<boolean> {
    if (this.loadPromise) return this.loadPromise;

    const loadGltfFromDir = (dir: string, file: string) =>
      new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((resolve, reject) => {
        const loader = new GLTFLoader();
        loader.setPath(dir);
        loader.setResourcePath(dir);
        loader.load(file, resolve, undefined, reject);
      });

    const base = import.meta.env.BASE_URL;
    this.loadPromise = Promise.allSettled([
      loadGltfFromDir(`${base}models/boats/yacht_amadis/`, 'scene.gltf'),
      loadGltfFromDir(`${base}models/boats/jute_boat/`, 'scene.gltf'),
    ]).then(([yachtRes, juteRes]) => {
      if (yachtRes.status === 'fulfilled') {
        this.yachtTemplate = this.prepareYacht(yachtRes.value.scene);
      } else {
        console.warn('Yacht GLTF load failed:', yachtRes.reason);
      }

      if (juteRes.status === 'fulfilled') {
        this.juteTemplate = this.prepareJuteBoat(juteRes.value.scene);
      } else {
        console.warn('Jute boat GLTF load failed:', juteRes.reason);
      }

      this.isReady = Boolean(this.yachtTemplate || this.juteTemplate);
      return this.isReady;
    });

    return this.loadPromise;
  }

  private tuneStorybookMaterials(root: THREE.Object3D, minRoughness = 0.78): void {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        // Skip shadow-map pass on 454k-tri yacht & 46k-tri jute scan for massive FPS boost;
        // boats use a crisp soft contact shadow on the water instead!
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'roughness' in m) {
            const std = m as THREE.MeshStandardMaterial;
            // Prevent daytime glare/glow on white sails, varnished planks, and gold stern trim
            std.roughness = Math.max(std.roughness ?? 0.85, minRoughness);
            std.metalness = Math.min(std.metalness ?? 0.0, 0.22);
            std.envMapIntensity = 0.26;
            std.needsUpdate = true;
          }
        }
      }
    });
  }

  private createWaterShadowMesh(width: number, length: number): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(10, 34, 48, 0.34)');
    g.addColorStop(0.6, 'rgba(12, 42, 56, 0.16)');
    g.addColorStop(1, 'rgba(12, 42, 56, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(width, length);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, 0.025, 0);
    return m;
  }

  private prepareYacht(rawScene: THREE.Group): THREE.Group {
    const wrapper = new THREE.Group();
    this.tuneStorybookMaterials(rawScene, 0.78);

    // Raw Swedish Royal Yacht Amadis is in cm: hull Z=[-1008..+792] (+Z is bow!), deck floor at Y=+159, keel Y=-159
    // Scale 0.00145 gives ~2.61u hull length, 0.79u beam, deck at Y=+0.23 above waterline
    const s = 0.00145;
    rawScene.scale.setScalar(s);
    rawScene.position.set(0, -0.02, 0.14);
    wrapper.add(rawScene);
    wrapper.add(this.createWaterShadowMesh(1.35, 3.1));
    return wrapper;
  }

  private prepareJuteBoat(rawScene: THREE.Group): THREE.Group {
    const wrapper = new THREE.Group();
    this.tuneStorybookMaterials(rawScene, 0.86);

    // Compute centered pivot & rotate +90deg around Y so the long X axis (0.728u) aligns cleanly with +Z bow!
    rawScene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rawScene);
    const center = box.getCenter(new THREE.Vector3());

    const pivot = new THREE.Group();
    rawScene.position.set(-center.x, -center.y, -center.z);
    pivot.add(rawScene);

    // Scale 3.0 -> 2.18u long x 0.66u wide x 0.64u tall wooden river/harbor boat
    pivot.rotation.y = Math.PI / 2;
    pivot.scale.setScalar(3.0);
    // Raise slightly so keel dips realistically into sea while open hull cockpits sit above waves
    pivot.position.set(0, 0.15, 0);
    wrapper.add(pivot);
    wrapper.add(this.createWaterShadowMesh(0.95, 2.45));
    return wrapper;
  }

  public createBoat(variant: BoatVariant): BuiltBoatVisual | null {
    if (!this.isReady) return null;

    if (variant === 'yacht' && this.yachtTemplate) {
      const root = this.yachtTemplate.clone(true);
      return {
        root,
        variant: 'yacht',
        // Deck floor sits at y = 0.21..0.24 inside blue & gold gunwale rails (width +-0.35, top rail y = 0.34)
        passengerSlots: [
          {
            // Helmsman standing at stern quarterdeck
            x: 0.0,
            y: 0.22,
            z: -0.78,
            yaw: 0,
            role: 'traveler',
            seated: false,
            scaleMultiplier: 0.84,
          },
          {
            // Seated fisherman inside starboard midship gunwale
            x: 0.16,
            y: 0.2,
            z: -0.22,
            yaw: -Math.PI * 0.45,
            role: 'fisherman',
            seated: true,
            scaleMultiplier: 1.05,
          },
          {
            // Lookout standing on port foredeck
            x: -0.14,
            y: 0.21,
            z: 0.38,
            yaw: 0.25,
            role: 'townswoman',
            seated: false,
            scaleMultiplier: 0.82,
          },
        ],
        wakeZ: -1.28,
        wakeScale: 1.55,
      };
    }

    if (variant === 'jute' && this.juteTemplate) {
      const root = this.juteTemplate.clone(true);
      return {
        root,
        variant: 'jute',
        // Open wooden bow & stern cockpits inside the curved jute boat hull
        passengerSlots: [
          {
            // Boatman seated inside the stern open cockpit facing forward
            x: 0.0,
            y: 0.06,
            z: -0.58,
            yaw: 0,
            role: 'fisherman',
            seated: true,
            scaleMultiplier: 1.04,
          },
          {
            // Villager seated inside the forward open cockpit facing aft
            x: 0.0,
            y: 0.06,
            z: 0.54,
            yaw: Math.PI,
            role: 'farmer',
            seated: true,
            scaleMultiplier: 1.02,
          },
        ],
        wakeZ: -1.04,
        wakeScale: 1.22,
      };
    }

    return null;
  }

  public dispose(): void {
    const disposeTree = (root: THREE.Object3D | null) => {
      if (!root) return;
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (!mat) continue;
            const std = mat as THREE.MeshStandardMaterial;
            std.map?.dispose();
            std.normalMap?.dispose();
            std.roughnessMap?.dispose();
            std.metalnessMap?.dispose();
            mat.dispose();
          }
        }
      });
    };
    disposeTree(this.yachtTemplate);
    disposeTree(this.juteTemplate);
  }
}
