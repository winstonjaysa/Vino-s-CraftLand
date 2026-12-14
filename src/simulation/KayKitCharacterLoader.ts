import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type VillagerRole = 'farmer' | 'fisherman' | 'townswoman' | 'traveler';

export interface AnimatedVillagerRig {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: {
    walk: THREE.AnimationAction | null;
    idle: THREE.AnimationAction | null;
    wave: THREE.AnimationAction | null;
    cheer: THREE.AnimationAction | null;
    interact: THREE.AnimationAction | null;
    sit: THREE.AnimationAction | null;
  };
  currentAction: THREE.AnimationAction | null;
  playState: (state: 'walk' | 'idle' | 'wave' | 'cheer' | 'interact' | 'sit', fade?: number) => void;
}

interface PaletteEntry {
  tunic: string;
  tunicDark: string;
  sleeve: string;
  trouser: string;
  skin: string;
  cheek: string;
  belt: string;
}

const VILLAGER_PALETTES: PaletteEntry[] = [
  {
    tunic: '#A54E44',
    tunicDark: '#7C3730',
    sleeve: '#E6DEC9',
    trouser: '#493B31',
    skin: '#E5BA96',
    cheek: '#D88D82',
    belt: '#4B3627',
  },
  {
    tunic: '#496E52',
    tunicDark: '#33523B',
    sleeve: '#E4DCC8',
    trouser: '#4A433B',
    skin: '#DDA983',
    cheek: '#CF8478',
    belt: '#523C2B',
  },
  {
    tunic: '#BE8B3D',
    tunicDark: '#8F6529',
    sleeve: '#E7E0CD',
    trouser: '#4D3C2E',
    skin: '#E9C3A0',
    cheek: '#DC9489',
    belt: '#423023',
  },
  {
    tunic: '#45607B',
    tunicDark: '#30455B',
    sleeve: '#DFD9C8',
    trouser: '#3B3C42',
    skin: '#D69E76',
    cheek: '#C57B6E',
    belt: '#443326',
  },
  {
    tunic: '#7B5471',
    tunicDark: '#5A3B52',
    sleeve: '#EAE3D2',
    trouser: '#473D45',
    skin: '#E7BD9B',
    cheek: '#D88F88',
    belt: '#473527',
  },
];

// Creates a hand-painted 512x512 gouache character texture matching the KayKit Mannequin UV layout:
// - Bottom-left quadrant: warm storybook face with painted eyes, rosy cheeks & friendly smile
// - Bottom-right quadrant: medieval laced tunic bodice, leather belt & brass buckle (replaces name sticker!)
// - Top halves: earthy gouache cloth & leather strips
function createMedievalFaceAndTunicTexture(palette: PaletteEntry): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 1. Top-left 4 strips (charcoal boots, dark leather, warm stone, linen cream)
  const topLeftColors = ['#3B312B', '#57463A', '#8D7C6A', '#E6DFCE'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = topLeftColors[i];
    ctx.fillRect(i * 64, 0, 64, 256);
  }

  // 2. Top-right 4 strips (tunic colors + warm ochre accents)
  const topRightColors = [palette.tunic, palette.tunicDark, '#C2964F', '#A15347'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = topRightColors[i];
    ctx.fillRect(256 + i * 64, 0, 64, 256);
  }

  // 3. Bottom-left quadrant (0..256, 256..512): warm storybook face
  const faceGrad = ctx.createLinearGradient(0, 256, 0, 512);
  faceGrad.addColorStop(0, palette.skin);
  faceGrad.addColorStop(1, '#D2A17E');
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 256, 256, 256);

  // Soft rosy cheeks
  ctx.fillStyle = palette.cheek;
  ctx.globalAlpha = 0.42;
  ctx.beginPath();
  ctx.ellipse(58, 412, 22, 13, 0, 0, Math.PI * 2);
  ctx.ellipse(198, 412, 22, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1.0;

  // Expressive hand-painted eyes with subtle specular catchlights
  ctx.fillStyle = '#2B211C';
  ctx.beginPath();
  ctx.ellipse(84, 386, 13, 21, 0, 0, Math.PI * 2);
  ctx.ellipse(172, 386, 13, 21, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F6F2E8';
  ctx.beginPath();
  ctx.arc(88, 379, 4.5, 0, Math.PI * 2);
  ctx.arc(176, 379, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Soft eyebrows
  ctx.strokeStyle = '#5B4030';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(84, 362, 18, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(172, 362, 18, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Warm friendly smile
  ctx.strokeStyle = '#4A2F24';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 408, 28, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();

  // 4. Bottom-right quadrant (256..512, 256..512): medieval laced vest & leather belt
  const tunicGrad = ctx.createLinearGradient(256, 256, 256, 512);
  tunicGrad.addColorStop(0, palette.tunic);
  tunicGrad.addColorStop(1, palette.tunicDark);
  ctx.fillStyle = tunicGrad;
  ctx.fillRect(256, 256, 256, 256);

  // Linen V-neck shirt collar at top center of chest
  ctx.fillStyle = palette.sleeve;
  ctx.beginPath();
  ctx.moveTo(340, 256);
  ctx.lineTo(428, 256);
  ctx.lineTo(384, 344);
  ctx.closePath();
  ctx.fill();

  // Criss-cross lacing down the front of tunic
  ctx.strokeStyle = '#D9C8A6';
  ctx.lineWidth = 4;
  for (let y = 282; y <= 332; y += 16) {
    ctx.beginPath();
    ctx.moveTo(364, y);
    ctx.lineTo(404, y + 12);
    ctx.moveTo(404, y);
    ctx.lineTo(364, y + 12);
    ctx.stroke();
  }

  // Leather belt & warm brass buckle across waist
  ctx.fillStyle = palette.belt;
  ctx.fillRect(256, 424, 256, 36);
  ctx.strokeStyle = '#C9A452';
  ctx.lineWidth = 7;
  ctx.strokeRect(364, 428, 40, 28);

  // Subtle matte fabric grain across whole atlas
  ctx.fillStyle = 'rgba(40, 30, 20, 0.045)';
  for (let i = 0; i < 420; i++) {
    const gx = (i * 73) % 512;
    const gy = (i * 139) % 512;
    ctx.fillRect(gx, gy, 4, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // GLTF UVs use flipY = false
  tex.needsUpdate = true;
  return tex;
}

// Dedicated warm skin + hair atlas for Mannequin_Medium_Head so all head quadrants (BL face + TL/TR sides/back)
// render as natural warm storybook skin & hair with zero plastic stripes.
function createMedievalHeadTexture(palette: PaletteEntry): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Fill entire texture with warm matte skin base
  ctx.fillStyle = palette.skin;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle warmer hair/ear shading on darkest TL strips (u: 0..0.25, v: 0..0.5)
  ctx.fillStyle = '#6B4C36';
  ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = '#D5A783';
  ctx.fillRect(64, 0, 64, 256);
  ctx.fillStyle = palette.skin;
  ctx.fillRect(128, 0, 128, 256);

  // Bottom-left quadrant (0..256, 256..512): warm storybook face
  const faceGrad = ctx.createLinearGradient(0, 256, 0, 512);
  faceGrad.addColorStop(0, palette.skin);
  faceGrad.addColorStop(1, '#D3A380');
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 256, 256, 256);

  // Soft rosy cheeks
  ctx.fillStyle = palette.cheek;
  ctx.globalAlpha = 0.42;
  ctx.beginPath();
  ctx.ellipse(58, 412, 22, 13, 0, 0, Math.PI * 2);
  ctx.ellipse(198, 412, 22, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1.0;

  // Expressive hand-painted eyes with subtle catchlights
  ctx.fillStyle = '#2B211C';
  ctx.beginPath();
  ctx.ellipse(84, 386, 13, 21, 0, 0, Math.PI * 2);
  ctx.ellipse(172, 386, 13, 21, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F2EDE2';
  ctx.beginPath();
  ctx.arc(88, 379, 4.5, 0, Math.PI * 2);
  ctx.arc(176, 379, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Soft eyebrows
  ctx.strokeStyle = '#5B4030';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(84, 362, 18, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(172, 362, 18, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Warm friendly smile
  ctx.strokeStyle = '#4A2F24';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 408, 28, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

export class KayKitCharacterLibrary {
  private loader = new GLTFLoader();
  private baseScene: THREE.Group | null = null;
  private clips = new Map<string, THREE.AnimationClip>();
  private atlasTextures: THREE.CanvasTexture[] = [];
  private bodyPartMats: {
    head: THREE.MeshStandardMaterial;
    body: THREE.MeshStandardMaterial;
    sleeve: THREE.MeshStandardMaterial;
    trouser: THREE.MeshStandardMaterial;
  }[] = [];

  private matStrawHat: THREE.MeshStandardMaterial;
  private matLinen: THREE.MeshStandardMaterial;
  private matHairBrown: THREE.MeshStandardMaterial;
  private matWoodProp: THREE.MeshStandardMaterial;
  private matBasket: THREE.MeshStandardMaterial;
  private matCapBlue: THREE.MeshStandardMaterial;
  private matBootsDark: THREE.MeshStandardMaterial;

  private loadPromise: Promise<boolean> | null = null;
  public isReady = false;

  constructor() {
    for (const pal of VILLAGER_PALETTES) {
      const headAtlas = createMedievalHeadTexture(pal);
      const bodyAtlas = createMedievalFaceAndTunicTexture(pal);
      this.atlasTextures.push(headAtlas, bodyAtlas);

      const headMat = new THREE.MeshStandardMaterial({
        map: headAtlas,
        roughness: 0.89,
        metalness: 0.0,
      });
      const bodyMat = new THREE.MeshStandardMaterial({
        map: bodyAtlas,
        roughness: 0.91,
        metalness: 0.0,
      });
      const sleeveMat = new THREE.MeshStandardMaterial({
        color: pal.sleeve,
        roughness: 0.92,
        metalness: 0.0,
      });
      const trouserMat = new THREE.MeshStandardMaterial({
        color: pal.trouser,
        roughness: 0.93,
        metalness: 0.0,
      });

      this.bodyPartMats.push({
        head: headMat,
        body: bodyMat,
        sleeve: sleeveMat,
        trouser: trouserMat,
      });
    }

    this.matStrawHat = new THREE.MeshStandardMaterial({ color: '#D4B064', roughness: 0.92 });
    this.matLinen = new THREE.MeshStandardMaterial({ color: '#E8E1D0', roughness: 0.92 });
    this.matHairBrown = new THREE.MeshStandardMaterial({ color: '#563C29', roughness: 0.92 });
    this.matWoodProp = new THREE.MeshStandardMaterial({ color: '#6E4F37', roughness: 0.92 });
    this.matBasket = new THREE.MeshStandardMaterial({ color: '#B78B54', roughness: 0.92 });
    this.matCapBlue = new THREE.MeshStandardMaterial({ color: '#45607B', roughness: 0.92 });
    this.matBootsDark = new THREE.MeshStandardMaterial({ color: '#3F2F25', roughness: 0.94 });
  }

  public load(): Promise<boolean> {
    if (this.loadPromise) return this.loadPromise;

    const loadGltf = (url: string) =>
      new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((resolve, reject) => {
        this.loader.load(url, resolve, undefined, reject);
      });

    const base = import.meta.env.BASE_URL;
    this.loadPromise = Promise.all([
      loadGltf(`${base}models/kaykit/Mannequin_Medium.glb`),
      loadGltf(`${base}models/kaykit/Rig_Medium_MovementBasic.glb`),
      loadGltf(`${base}models/kaykit/Rig_Medium_General.glb`),
      loadGltf(`${base}models/kaykit/Rig_Medium_Simulation.glb`),
    ])
      .then(([charGltf, moveGltf, genGltf, simGltf]) => {
        this.baseScene = charGltf.scene;

        // Collect all animation clips & remove optional handslot tracks that aren't on Mannequin_Medium
        const allClips = [
          ...moveGltf.animations,
          ...genGltf.animations,
          ...simGltf.animations,
        ];
        for (const clip of allClips) {
          const cleaned = clip.clone();
          cleaned.tracks = cleaned.tracks.filter(
            (t) => !t.name.startsWith('handslot.')
          );
          this.clips.set(cleaned.name, cleaned);
        }

        this.isReady = true;
        return true;
      })
      .catch((err) => {
        console.warn('KayKit GLB load failed, falling back to procedural villagers:', err);
        return false;
      });

    return this.loadPromise;
  }

  public createVillager(
    role: VillagerRole,
    colorIndex: number,
    seated = false
  ): AnimatedVillagerRig | null {
    if (!this.isReady || !this.baseScene) return null;

    const cloned = SkeletonUtils.clone(this.baseScene) as THREE.Group;
    const matSet = this.bodyPartMats[colorIndex % this.bodyPartMats.length];

    // Style each skinned body part with our custom matte medieval materials
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const name = mesh.name;
        if (name.includes('Head')) {
          mesh.material = matSet.head;
        } else if (name.includes('Body')) {
          mesh.material = matSet.body;
        } else if (name.includes('Arm')) {
          mesh.material = matSet.sleeve;
        } else if (name.includes('Leg')) {
          mesh.material = matSet.trouser;
        }
      }
    });

    // Attach medieval headwear, clothing details & hand props directly onto real skeleton bones!
    const headBone = cloned.getObjectByName('head');
    const chestBone = cloned.getObjectByName('chest');
    const spineBone = cloned.getObjectByName('spine');
    const handR = cloned.getObjectByName('hand.r');
    const handL = cloned.getObjectByName('hand.l');

    if (headBone) {
      if (role === 'farmer') {
        // Wide-brimmed golden straw sunhat
        const brim = new THREE.Mesh(
          new THREE.CylinderGeometry(0.76, 0.82, 0.08, 14),
          this.matStrawHat
        );
        brim.position.set(0, 0.82, 0.02);
        brim.castShadow = true;
        const crown = new THREE.Mesh(
          new THREE.CylinderGeometry(0.4, 0.48, 0.34, 12),
          this.matStrawHat
        );
        crown.position.set(0, 1.0, 0.02);
        crown.castShadow = true;
        const ribbon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.49, 0.5, 0.09, 12),
          matSet.body
        );
        ribbon.position.set(0, 0.88, 0.02);
        headBone.add(brim, crown, ribbon);
      } else if (role === 'townswoman') {
        // Soft white linen coif / bonnet + hair bun
        const coif = new THREE.Mesh(
          new THREE.SphereGeometry(0.48, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
          this.matLinen
        );
        coif.position.set(0, 0.52, -0.05);
        coif.rotation.x = -0.35;
        coif.castShadow = true;
        const bun = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 10, 8),
          this.matHairBrown
        );
        bun.position.set(0, 0.45, -0.46);
        headBone.add(coif, bun);
      } else if (role === 'fisherman') {
        // Slouchy coastal wool cap + full rustic beard
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(0.48, 0.62, 12),
          this.matCapBlue
        );
        cap.position.set(0, 0.94, -0.08);
        cap.rotation.x = -0.38;
        cap.castShadow = true;
        const cuff = new THREE.Mesh(
          new THREE.CylinderGeometry(0.47, 0.49, 0.14, 12),
          this.matCapBlue
        );
        cuff.position.set(0, 0.72, 0.0);
        const beard = new THREE.Mesh(
          new THREE.BoxGeometry(0.44, 0.32, 0.2),
          this.matHairBrown
        );
        beard.position.set(0, 0.08, 0.44);
        headBone.add(cap, cuff, beard);
      } else {
        // Medieval traveler hood / feathered cap
        const hood = new THREE.Mesh(
          new THREE.ConeGeometry(0.5, 0.72, 12),
          matSet.body
        );
        hood.position.set(0, 0.96, -0.06);
        hood.rotation.x = -0.28;
        hood.castShadow = true;
        headBone.add(hood);
      }
    }

    // Chest / spine attachments
    if (role === 'townswoman' && spineBone) {
      const apron = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.56, 0.08),
        this.matLinen
      );
      apron.position.set(0, -0.06, 0.28);
      spineBone.add(apron);
    } else if (role === 'traveler' && chestBone) {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.68, 0.34),
        this.matBasket
      );
      pack.position.set(0, 0.02, -0.38);
      pack.castShadow = true;
      const bedroll = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.62, 8),
        this.matLinen
      );
      bedroll.rotation.z = Math.PI / 2;
      bedroll.position.set(0, 0.38, -0.36);
      chestBone.add(pack, bedroll);
    }

    // Hand-carried medieval props (skip bulky rake/staff when seated in sailboat)
    if (!seated) {
      if (role === 'farmer' && handR) {
        const handle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, 1.95, 6),
          this.matWoodProp
        );
        handle.position.set(0, 0.25, 0.08);
        handle.rotation.x = Math.PI * 0.42;
        const headBar = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.08, 0.1),
          this.matWoodProp
        );
        headBar.position.set(0, 1.12, 0.3);
        handR.add(handle, headBar);
      } else if (role === 'fisherman' && handR) {
        const rod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.048, 2.35, 6),
          this.matWoodProp
        );
        rod.position.set(0, 0.4, 0.65);
        rod.rotation.x = Math.PI * 0.36;
        handR.add(rod);
      } else if (role === 'townswoman' && handL) {
        const basket = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26, 0.19, 0.3, 10),
          this.matBasket
        );
        basket.position.set(0, -0.18, 0.14);
        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(0.24, 0.035, 6, 12),
          this.matWoodProp
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.set(0, -0.04, 0.14);
        handL.add(basket, rim);
      } else if (role === 'traveler' && handR) {
        const staff = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 2.15, 6),
          this.matWoodProp
        );
        staff.position.set(0, 0.15, 0.1);
        staff.rotation.x = Math.PI * 0.45;
        handR.add(staff);
      }
    } else if (role === 'fisherman' && handR) {
      // Seated boat fisherman holds a compact fishing pole!
      const boatRod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.04, 1.9, 6),
        this.matWoodProp
      );
      boatRod.position.set(0, 0.35, 0.55);
      boatRod.rotation.x = Math.PI * 0.32;
      handR.add(boatRod);
    }

    // Wrap in root group scaled to charming miniature fairytale world proportions
    const root = new THREE.Group();
    const scale = seated ? 0.25 : 0.37;
    cloned.scale.setScalar(scale);
    root.add(cloned);

    // Build AnimationMixer & bind varied KayKit clips
    const mixer = new THREE.AnimationMixer(cloned);
    const walkNames = ['Walking_A', 'Walking_B', 'Walking_C'];
    const idleNames = ['Idle_A', 'Idle_B'];

    const bindClip = (name: string): THREE.AnimationAction | null => {
      const clip = this.clips.get(name);
      if (!clip) return null;
      const action = mixer.clipAction(clip);
      action.loop = THREE.LoopRepeat;
      return action;
    };

    const actions = {
      walk: bindClip(walkNames[colorIndex % walkNames.length]),
      idle: bindClip(idleNames[colorIndex % idleNames.length]),
      wave: bindClip('Waving'),
      cheer: bindClip('Cheering'),
      interact: bindClip('Interact'),
      sit: bindClip('Sit_Chair_Idle'),
    };

    const rig: AnimatedVillagerRig = {
      root,
      mixer,
      actions,
      currentAction: null,
      playState(state, fade = 0.24) {
        const next = actions[state] ?? actions.idle;
        if (!next || next === rig.currentAction) return;
        next.reset();
        next.setEffectiveTimeScale(state === 'walk' ? 0.92 : 1.0);
        next.setEffectiveWeight(1.0);
        next.play();
        if (rig.currentAction) {
          rig.currentAction.crossFadeTo(next, fade, false);
        }
        rig.currentAction = next;
      },
    };

    if (seated) {
      rig.playState('sit', 0.01);
      mixer.update(Math.random() * 2.0);
    } else {
      rig.playState('idle', 0.01);
      mixer.update(Math.random() * 2.0);
    }

    return rig;
  }

  public dispose(): void {
    this.atlasTextures.forEach((t) => t.dispose());
    this.bodyPartMats.forEach((m) => {
      m.head.dispose();
      m.body.dispose();
      m.sleeve.dispose();
      m.trouser.dispose();
    });
    this.matStrawHat.dispose();
    this.matLinen.dispose();
    this.matHairBrown.dispose();
    this.matWoodProp.dispose();
    this.matBasket.dispose();
    this.matCapBlue.dispose();
    this.matBootsDark.dispose();
  }
}
