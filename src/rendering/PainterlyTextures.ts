import * as THREE from 'three';

export interface PainterlyTextureLibrary {
  gouacheNoise: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  stoneMasonry: THREE.CanvasTexture;
  roofSlate: THREE.CanvasTexture;
  roofBurgundy: THREE.CanvasTexture;
  roofTerracotta: THREE.CanvasTexture;
  roofMossy: THREE.CanvasTexture;
  woodPlanks: THREE.CanvasTexture;
  cobbleTexture: THREE.CanvasTexture;
  particleSoft: THREE.CanvasTexture;
  // Hand-painted alpha leaf clusters & ivy curtains for illustrated storybook foliage
  leafCluster: THREE.CanvasTexture;
  pineBough: THREE.CanvasTexture;
  ivyCurtain: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
  clampEdge = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(anisotropy, 8);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function drawBrushDabs(
  ctx: CanvasRenderingContext2D,
  size: number,
  count: number,
  colors: string[],
  rand: () => number,
  minW = 10,
  maxW = 34,
  minH = 4,
  maxH = 14,
  alpha = 0.22
): void {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = minW + rand() * (maxW - minW);
    const h = minH + rand() * (maxH - minH);
    const angle = (rand() - 0.5) * 0.45;
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.globalAlpha = alpha * (0.65 + rand() * 0.7);
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        if (x + ox < -maxW || x + ox > size + maxW || y + oy < -maxH || y + oy > size + maxH) {
          continue;
        }
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

function createGouacheNoise(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(101);
  ctx.fillStyle = '#e5e7df';
  ctx.fillRect(0, 0, size, size);
  drawBrushDabs(
    ctx,
    size,
    260,
    ['#f2f3eb', '#dce0d3', '#d0d7ca', '#ebece2', '#c8d1c2'],
    rand,
    14,
    46,
    6,
    18,
    0.28
  );
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 1100; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#5e6c5e';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return configureTexture(canvas, aniso, 1, 1, true);
}

function createPlasterWall(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(202);
  ctx.fillStyle = '#E5DFD0';
  ctx.fillRect(0, 0, size, size);
  drawBrushDabs(
    ctx,
    size,
    200,
    ['#EDE7D8', '#DAD2C0', '#CEC5B1', '#E7E1D2'],
    rand,
    16,
    42,
    8,
    22,
    0.3
  );
  // Ground-contact weathering patina along bottom edge
  const grad = ctx.createLinearGradient(0, size * 0.65, 0, size);
  grad.addColorStop(0, 'rgba(110, 98, 78, 0)');
  grad.addColorStop(1, 'rgba(98, 86, 68, 0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, size * 0.65, size, size * 0.35);
  return configureTexture(canvas, aniso, 1, 1, true);
}

function createStoneMasonry(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(303);
  ctx.fillStyle = '#8F897E';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const tones = ['#CFC6B6', '#C6BDAE', '#BFB5A5', '#D6CEBF', '#B6AC9C', '#C4BAA9'];

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 4 + (r % 2);
    const offset = (r % 2) * (size / (cols * 2));
    const colW = size / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
      const pad = 2.6;
      ctx.beginPath();
      ctx.roundRect(x + pad, y + pad, colW - pad * 2, rowH - pad * 2, 4);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 248, 236, 0.22)';
      ctx.fillRect(x + pad + 2, y + pad + 1, colW - pad * 2 - 4, 2.5);
      ctx.fillStyle = 'rgba(56, 52, 48, 0.22)';
      ctx.fillRect(x + pad + 2, y + rowH - pad - 3, colW - pad * 2 - 4, 2.5);
    }
  }

  // Subtle moss speckles & gouache patina
  drawBrushDabs(ctx, size, 90, ['#DDD5C6', '#888176', '#5F8245'], rand, 10, 26, 5, 12, 0.14);
  return configureTexture(canvas, aniso, 1, 1, true);
}

function createRoofTiles(
  aniso: number,
  base: string,
  palette: string[],
  seed: number
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const rows = 10;
  const rowH = size / rows;
  const cols = 10;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, colW - 2, rowH - 2, [2, 2, 7, 7]);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 248, 238, 0.12)';
      ctx.fillRect(x + 3, y + 2, colW - 6, 2);
      ctx.fillStyle = 'rgba(20, 28, 38, 0.28)';
      ctx.fillRect(x + 2, y + rowH - 3.5, colW - 4, 2.5);
    }
  }
  drawBrushDabs(ctx, size, 80, palette, rand, 12, 26, 6, 12, 0.16);
  return configureTexture(canvas, aniso, 2, 2, true);
}

function createWoodPlanks(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(606);
  ctx.fillStyle = '#7E593F';
  ctx.fillRect(0, 0, size, size);

  const planks = 7;
  const plankH = size / planks;
  const tones = ['#7E593F', '#8D664A', '#6E4C35', '#966E50', '#64442E'];
  for (let i = 0; i < planks; i++) {
    const y = i * plankH;
    ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
    ctx.fillRect(0, y + 1.5, size, plankH - 3);
    ctx.fillStyle = 'rgba(36, 22, 14, 0.48)';
    ctx.fillRect(0, y, size, 2.2);
    ctx.fillStyle = 'rgba(48, 30, 18, 0.16)';
    for (let g = 0; g < 6; g++) {
      ctx.fillRect(rand() * size * 0.4, y + 5 + rand() * (plankH - 10), 40 + rand() * 140, 2);
    }
  }
  return configureTexture(canvas, aniso, 1, 1, true);
}

function createCobbleTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(707);
  ctx.fillStyle = '#6D7076';
  ctx.fillRect(0, 0, size, size);
  const tones = ['#94979D', '#85888E', '#9FA2A7', '#7A7D84', '#A5A7AC'];
  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 7;
    const colW = size / cols;
    const off = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
      ctx.beginPath();
      ctx.roundRect(c * colW + off + 2, r * rowH + 2, colW - 4, rowH - 4, 6);
      ctx.fill();
    }
  }
  return configureTexture(canvas, aniso, 1, 1, true);
}

function createSoftParticle(aniso: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.82)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(aniso, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Hand-painted gouache deciduous & cherry blossom leaf-cluster alpha sprite!
// White-to-cool-gray luminance values so material.color cleanly tints into oaks OR sakura blossoms.
function createLeafClusterTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(808);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Paint ~70 individual overlapping rounded leaf brushstrokes forming a ruffled organic foliage cloud
  for (let i = 0; i < 72; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * (size * 0.34);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const rx = 14 + rand() * 20;
    const ry = 10 + rand() * 14;
    const rot = rand() * Math.PI;

    // Darker depth at bottom of cluster, brighter sunlit dabs toward top-left
    const shade = Math.max(0.62, Math.min(1.0, 0.88 - (y - cy) / (size * 0.9) + (rand() - 0.5) * 0.16));
    const v = Math.round(shade * 255);
    ctx.fillStyle = `rgb(${v},${v},${Math.min(255, v + 4)})`;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return configureTexture(canvas, aniso, 1, 1, true, true);
}

// Hand-painted feathery conifer pine bough spray for organic drooping evergreen silhouettes
function createPineBoughTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(909);
  ctx.clearRect(0, 0, size, size);

  // Draw drooping layered spruce needle sprays fanning from top-center downward
  const cx = size * 0.5;
  for (let i = 0; i < 64; i++) {
    const t = i / 64; // 0 = top spire, 1 = wide bottom skirt
    const spread = 18 + t * (size * 0.38);
    const x = cx + (rand() - 0.5) * 2 * spread;
    const y = 24 + t * (size * 0.78) + (rand() - 0.5) * 16;
    const len = 18 + (1 - t * 0.2) * 26;
    const w = 9 + rand() * 11;
    const droop = ((x - cx) / (size * 0.5)) * 0.75 + (rand() - 0.5) * 0.3;

    const lum = Math.round((0.72 + (1 - t) * 0.24 + (rand() - 0.5) * 0.1) * 255);
    ctx.fillStyle = `rgb(${lum},${Math.min(255, lum + 5)},${Math.min(255, lum + 3)})`;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(droop);
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.5, len * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return configureTexture(canvas, aniso, 1, 1, true, true);
}

// Hand-painted trailing emerald ivy curtain for stone castle viaducts and watchtowers
function createIvyCurtainTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(1010);
  ctx.clearRect(0, 0, size, size);

  // 7 hanging organic vine strands cascading from top edge with varied drop lengths
  for (let strand = 0; strand < 7; strand++) {
    const baseX = 24 + (strand / 6) * (size - 48) + (rand() - 0.5) * 18;
    const maxLen = size * (0.48 + rand() * 0.46);
    for (let y = 10; y < maxLen; y += 11) {
      const sway = Math.sin(y * 0.04 + strand * 1.7) * 12;
      const x = baseX + sway + (rand() - 0.5) * 14;
      const r = 7 + (1 - y / size) * 7 + rand() * 4;
      const v = Math.round((0.7 + rand() * 0.28) * 255);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.1, r * 0.85, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return configureTexture(canvas, aniso, 1, 1, true, true);
}

export function createPainterlyTextures(maxAnisotropy: number): PainterlyTextureLibrary {
  const gouacheNoise = createGouacheNoise(maxAnisotropy);
  const plasterWall = createPlasterWall(maxAnisotropy);
  const stoneMasonry = createStoneMasonry(maxAnisotropy);
  const roofSlate = createRoofTiles(
    maxAnisotropy,
    '#435569',
    ['#435569', '#50647B', '#3A4A5D', '#5A6E86', '#495C72'],
    401
  );
  const roofBurgundy = createRoofTiles(
    maxAnisotropy,
    '#824943',
    ['#824943', '#92544D', '#733F3A', '#9A5C54', '#874D47'],
    402
  );
  const roofTerracotta = createRoofTiles(
    maxAnisotropy,
    '#A8675F',
    ['#A8675F', '#B6736A', '#975A53', '#BF7C73', '#A1625A'],
    403
  );
  const roofMossy = createRoofTiles(
    maxAnisotropy,
    '#4B5E55',
    ['#465850', '#54685E', '#3E4F48', '#5D7362', '#4E5F52'],
    404
  );
  const woodPlanks = createWoodPlanks(maxAnisotropy);
  const cobbleTexture = createCobbleTexture(maxAnisotropy);
  const particleSoft = createSoftParticle(maxAnisotropy);
  const leafCluster = createLeafClusterTexture(maxAnisotropy);
  const pineBough = createPineBoughTexture(maxAnisotropy);
  const ivyCurtain = createIvyCurtainTexture(maxAnisotropy);

  return {
    gouacheNoise,
    plasterWall,
    stoneMasonry,
    roofSlate,
    roofBurgundy,
    roofTerracotta,
    roofMossy,
    woodPlanks,
    cobbleTexture,
    particleSoft,
    leafCluster,
    pineBough,
    ivyCurtain,
    dispose: () => {
      gouacheNoise.dispose();
      plasterWall.dispose();
      stoneMasonry.dispose();
      roofSlate.dispose();
      roofBurgundy.dispose();
      roofTerracotta.dispose();
      roofMossy.dispose();
      woodPlanks.dispose();
      cobbleTexture.dispose();
      particleSoft.dispose();
      leafCluster.dispose();
      pineBough.dispose();
      ivyCurtain.dispose();
    },
  };
}
