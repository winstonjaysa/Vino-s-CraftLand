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
  // Hand-painted alpha-cutout gouache leaf-dab cards & ivy curtains
  leafCluster: THREE.CanvasTexture;
  pineBough: THREE.CanvasTexture;
  ivyCurtain: THREE.CanvasTexture;
  // Cold-press watercolor paper grain for painterly post-process unification
  paperGrain: THREE.CanvasTexture;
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
  alpha = 0.24
): void {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = minW + rand() * (maxW - minW);
    const h = minH + rand() * (maxH - minH);
    const angle = (rand() - 0.5) * 0.65;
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
  ctx.fillStyle = '#eceee7';
  ctx.fillRect(0, 0, size, size);
  drawBrushDabs(
    ctx,
    size,
    280,
    ['#f6f7f1', '#e4e7dc', '#dadfd3', '#eff0e6', '#d4ddd0'],
    rand,
    14,
    46,
    6,
    18,
    0.26
  );
  return configureTexture(canvas, aniso, 1, 1, true);
}

// Warm sun-bleached hand-painted cream plaster with broad organic gouache washes
function createPlasterWall(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(202);
  ctx.fillStyle = '#EFE6D2';
  ctx.fillRect(0, 0, size, size);
  // Broad warm ochre & cool pale-stone watercolor washes
  drawBrushDabs(
    ctx,
    size,
    180,
    ['#F7EFE0', '#E5D9C2', '#DCD0B9', '#ECE4D5', '#DFDBD1'],
    rand,
    20,
    58,
    14,
    38,
    0.34
  );
  // Subtle mossy-earth weathering along bottom rim
  const grad = ctx.createLinearGradient(0, size * 0.72, 0, size);
  grad.addColorStop(0, 'rgba(116, 128, 94, 0)');
  grad.addColorStop(1, 'rgba(116, 128, 94, 0.24)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);
  return configureTexture(canvas, aniso, 1, 1, true);
}

// Hand-painted irregular gouache stone mixing warm ochre stones and cool blue-grey stones (zero rigid tiled bricks!)
function createStoneMasonry(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(303);
  ctx.fillStyle = '#B8B2A4';
  ctx.fillRect(0, 0, size, size);

  // Broad irregular painted pigment patches mixing warm ochre-limestone & cool blue-slate stones
  drawBrushDabs(
    ctx,
    size,
    110,
    ['#DDD2BC', '#C9BFA9', '#B9C0C8', '#D4C5AA', '#C4C6C8', '#E2D9C7'],
    rand,
    24,
    64,
    16,
    42,
    0.45
  );

  // Loose hand-painted ashlar stone blocks with irregular edges and soft warm/cool variation
  const rows = 7;
  const rowH = size / rows;
  const stonePalette = [
    '#DED5C3', // warm cream limestone
    '#D5C6AA', // warm ochre stone
    '#C4C8CE', // cool blue-grey stone
    '#CFC8B8', // sunlit sand-limestone
    '#BDC4CB', // cool lavender-slate stone
    '#E3DAC7', // bright sunlit face
  ];

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 3 + (r % 2);
    const offset = (r % 2) * (size / (cols * 2)) + (rand() - 0.5) * 10;
    const colW = size / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const bw = colW - 4 + (rand() - 0.5) * 5;
      const bh = rowH - 4 + (rand() - 0.5) * 3;
      ctx.fillStyle = stonePalette[Math.floor(rand() * stonePalette.length)];
      ctx.globalAlpha = 0.86;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, bw, bh, 6);
      ctx.fill();

      // Sunlit painted top highlight stroke
      ctx.fillStyle = 'rgba(255, 250, 238, 0.28)';
      ctx.fillRect(x + 5, y + 3, bw - 10, 3);
      // Soft cool lavender-grey mortar underside (never dark black!)
      ctx.fillStyle = 'rgba(116, 126, 148, 0.28)';
      ctx.fillRect(x + 4, y + bh - 1, bw - 8, 2.5);
    }
  }
  ctx.globalAlpha = 1.0;

  // Painterly moss & pigment dabs breaking up uniform courses
  drawBrushDabs(ctx, size, 85, ['#E5DCC9', '#9CA9B8', '#83A368', '#CBB99B'], rand, 12, 32, 8, 18, 0.22);
  return configureTexture(canvas, aniso, 1, 1, true);
}

// Crisp weathered gouache roof shingles with visible horizontal shingle rows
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

  drawBrushDabs(ctx, size, 70, palette, rand, 22, 54, 14, 30, 0.35);

  const rows = 10;
  const rowH = size / rows;
  const cols = 10;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = (r % 2) * (colW * 0.5);
    // Crisp dark weathered horizontal shingle row overlap line!
    ctx.fillStyle = 'rgba(26, 34, 46, 0.38)';
    ctx.fillRect(0, y + rowH - 3.2, size, 3.2);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.globalAlpha = 0.90;
      ctx.beginPath();
      ctx.roundRect(x + 1.4, y + 1.2, colW - 2.8, rowH - 3.6, [2, 2, 5, 5]);
      ctx.fill();

      // Sunlit top edge highlight + distinct underside overlap shadow
      ctx.fillStyle = 'rgba(255, 250, 236, 0.16)';
      ctx.fillRect(x + 2.5, y + 1.8, colW - 5, 2.2);
      ctx.fillStyle = 'rgba(28, 36, 48, 0.34)';
      ctx.fillRect(x + 2.0, y + rowH - 4.2, colW - 4, 2.4);
    }
  }
  ctx.globalAlpha = 1.0;
  drawBrushDabs(ctx, size, 55, palette, rand, 12, 26, 7, 14, 0.18);
  return configureTexture(canvas, aniso, 2, 2, true);
}

function createWoodPlanks(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(606);
  ctx.fillStyle = '#9B7D62';
  ctx.fillRect(0, 0, size, size);

  const planks = 7;
  const plankH = size / planks;
  const tones = ['#A38569', '#B19376', '#8E7158', '#B89B7E', '#977A60'];
  for (let i = 0; i < planks; i++) {
    const y = i * plankH;
    ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
    ctx.fillRect(0, y + 1.5, size, plankH - 3);
    ctx.fillStyle = 'rgba(72, 62, 58, 0.30)';
    ctx.fillRect(0, y, size, 2);
    ctx.fillStyle = 'rgba(86, 70, 58, 0.14)';
    for (let g = 0; g < 6; g++) {
      ctx.fillRect(rand() * size * 0.4, y + 5 + rand() * (plankH - 10), 40 + rand() * 140, 2.2);
    }
  }
  return configureTexture(canvas, aniso, 1, 1, true);
}

function createCobbleTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(707);
  ctx.fillStyle = '#8F959E';
  ctx.fillRect(0, 0, size, size);
  const tones = ['#B4B7BC', '#A3A8B0', '#C1C2C4', '#989FA8', '#C6C3B8'];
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

// 256x256 procedural alpha-cutout scalloped gouache leaf cluster with crisp internal light-vs-shadow dabs!
function createLeafClusterTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(812);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Darker inner-underside leaf shadow dabs first
  const backDabs = [
    { x: cx - 32, y: cy + 32, rx: 40, ry: 28, rot: 0.32, lum: 118 },
    { x: cx + 34, y: cy + 30, rx: 38, ry: 26, rot: -0.28, lum: 112 },
    { x: cx, y: cy + 16, rx: 46, ry: 34, rot: 0.05, lum: 136 },
  ];
  for (const d of backDabs) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    ctx.fillStyle = `rgb(${d.lum},${d.lum},${d.lum})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Crisp scalloped outer painterly leaf petals with high top-to-bottom value separation
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + (rand() - 0.5) * 0.22;
    const rad = 46 + rand() * 44;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    const rx = 18 + rand() * 14;
    const ry = 12 + rand() * 10;
    const topFactor = Math.max(0, Math.min(1, 1 - y / size));
    const v = Math.round((0.46 + topFactor * 0.52) * 255);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + (rand() - 0.5) * 0.35);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sunlit crown brushstroke clumps in upper-left center
  const crownDabs = [
    { x: cx - 28, y: cy - 26, rx: 36, ry: 24, rot: -0.35, lum: 246 },
    { x: cx + 26, y: cy - 22, rx: 34, ry: 22, rot: 0.38, lum: 228 },
    { x: cx - 4, y: cy - 42, rx: 34, ry: 22, rot: 0.08, lum: 255 },
    { x: cx + 4, y: cy - 4, rx: 38, ry: 28, rot: -0.1, lum: 205 },
  ];
  for (const d of crownDabs) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    ctx.fillStyle = `rgb(${d.lum},${d.lum},${d.lum})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return configureTexture(canvas, aniso, 1, 1, true, true);
}

// 256x256 crisp jagged drooping spruce/pine needle frond spray (distinct branch silhouettes with sky gaps!)
function createPineBoughTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(919);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  // Jagged drooping spruce branch needle tufts fanning down & outward with clear silhouette gaps
  for (let i = 0; i < 34; i++) {
    const t = i / 34;
    const side = i % 2 === 0 ? 1 : -1;
    const spread = 10 + t * 88 + rand() * 14;
    const x = cx + side * (spread * (0.28 + rand() * 0.72));
    const y = 26 + t * 192 + (rand() - 0.5) * 10;
    const rx = 8 + rand() * 9;
    const ry = 22 + rand() * 18;
    const droop = side * (0.42 + t * 0.48) + (rand() - 0.5) * 0.22;

    // Strong dark-underneath to bright-tip value separation inside each spruce bough!
    const v = Math.round((0.42 + (1 - t) * 0.42 + rand() * 0.14) * 255);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(droop);
    ctx.beginPath();
    // Pointed jagged spruce needle clump silhouette
    ctx.moveTo(0, -ry);
    ctx.quadraticCurveTo(rx * 1.2, -ry * 0.1, rx * 0.6, ry * 0.9);
    ctx.lineTo(0, ry * 0.55);
    ctx.lineTo(-rx * 0.6, ry * 0.9);
    ctx.quadraticCurveTo(-rx * 1.2, -ry * 0.1, 0, -ry);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Slender central spruce spine dabs
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const v = Math.round((0.52 + (1 - t) * 0.44) * 255);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.ellipse(cx + (rand() - 0.5) * 12, 34 + t * 168, 16, 26, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, aniso, 1, 1, true, true);
}

// Thick vertical cascading curtains of hanging dark-green ivy draping down stone walls & arches!
function createIvyCurtainTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(1010);
  ctx.clearRect(0, 0, size, size);

  // Dense lush upper crown cap of ivy spilling over the parapet ledge
  for (let i = 0; i < 36; i++) {
    const x = 10 + rand() * (size - 20);
    const y = 8 + rand() * 58;
    const r = 10 + rand() * 11;
    const v = Math.round((0.52 + (1 - y / 90) * 0.44) * 255);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.2, r * 0.9, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // 11 thick trailing vertical ivy vines hanging down at varied lengths
  for (let strand = 0; strand < 11; strand++) {
    const baseX = 14 + (strand / 10) * (size - 28) + (rand() - 0.5) * 12;
    const maxLen = size * (0.48 + rand() * 0.48);
    for (let y = 10; y < maxLen; y += 8.5) {
      const sway = Math.sin(y * 0.05 + strand * 1.9) * 10;
      const x = baseX + sway + (rand() - 0.5) * 12;
      const taper = 1 - (y / maxLen) * 0.42;
      const r = (7 + rand() * 7) * taper;
      const v = Math.round((0.40 + (1 - y / size) * 0.46 + rand() * 0.14) * 255);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.15, r * 0.85, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return configureTexture(canvas, aniso, 1, 1, true, true);
}

// Cold-press watercolor paper tooth texture (tileable grayscale centered around 0.5)
function createColdPressPaperTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seededRand(1414);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal & vertical cellulose fiber weave + paper dimples
  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? 'rgba(255,252,244,0.16)' : 'rgba(60,68,82,0.16)';
    const w = 2 + rand() * 7;
    const h = 1 + rand() * 3;
    ctx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(50,58,72,0.12)';
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + rand() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, aniso, 1, 1, false, false);
}

export function createPainterlyTextures(maxAnisotropy: number): PainterlyTextureLibrary {
  const gouacheNoise = createGouacheNoise(maxAnisotropy);
  const plasterWall = createPlasterWall(maxAnisotropy);
  const stoneMasonry = createStoneMasonry(maxAnisotropy);
  // Muted weathered European shingle roof tones (ZERO bright crayon red or harsh dark purple!)
  const roofSlate = createRoofTiles(
    maxAnisotropy,
    '#5E6E7D', // weathered slate-blue
    ['#5E6E7D', '#6B7B8A', '#51606E', '#748492', '#647483'],
    401
  );
  const roofBurgundy = createRoofTiles(
    maxAnisotropy,
    '#A86559', // dusty weathered terracotta
    ['#A86559', '#B67265', '#96584D', '#BE7D70', '#AC6B5E'],
    402
  );
  const roofTerracotta = createRoofTiles(
    maxAnisotropy,
    '#7C6B78', // weathered mauve-slate
    ['#7C6B78', '#8A7886', '#6D5D6A', '#948390', '#82717E'],
    403
  );
  const roofMossy = createRoofTiles(
    maxAnisotropy,
    '#4E665A', // mossy weathered cedar
    ['#4E665A', '#5C7668', '#42584D', '#67806F', '#566E61'],
    404
  );
  const woodPlanks = createWoodPlanks(maxAnisotropy);
  const cobbleTexture = createCobbleTexture(maxAnisotropy);
  const particleSoft = createSoftParticle(maxAnisotropy);
  const leafCluster = createLeafClusterTexture(maxAnisotropy);
  const pineBough = createPineBoughTexture(maxAnisotropy);
  const ivyCurtain = createIvyCurtainTexture(maxAnisotropy);
  const paperGrain = createColdPressPaperTexture(maxAnisotropy);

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
    paperGrain,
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
      paperGrain.dispose();
    },
  };
}
