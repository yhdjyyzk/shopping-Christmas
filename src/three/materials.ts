// 材质：全部用 Canvas 程序化生成贴图，不依赖外部图片。
import {
  CanvasTexture,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from "three";

/** 可复现的伪随机数（固定种子，每次生成的纹理一致） */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function createCanvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法创建 Canvas 2D 上下文");
  return [canvas, context];
}

function toTexture(canvas: HTMLCanvasElement, repeat = 1): Texture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 4;
  return texture;
}

let grainTexture: Texture | null = null;

/**
 * 皮革颗粒：一张灰度贴图，所有商品共用（画一次要几千笔，几十款商品各画一张既慢又占显存）。
 * 颜色由材质的 color 乘上去，所以贴图是白底加深色颗粒。
 */
function sharedGrainTexture(): Texture {
  if (grainTexture) return grainTexture;
  const size = 256;
  const [canvas, context] = createCanvas(size, size);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  const random = seededRandom(7);
  for (let i = 0; i < 9000; i++) {
    const alpha = 0.03 + random() * 0.08;
    context.fillStyle = `rgba(0,0,0,${alpha})`;
    const x = random() * size;
    const y = random() * size;
    const r = 0.4 + random() * 1.2;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }
  // 不规则的浅色细纹，模拟皮革的纹路
  context.lineCap = "round";
  for (let i = 0; i < 70; i++) {
    context.strokeStyle = `rgba(0,0,0,${0.04 + random() * 0.05})`;
    context.lineWidth = 0.6 + random() * 1.2;
    const x = random() * size;
    const y = random() * size;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(
      x + (random() - 0.5) * 40,
      y + (random() - 0.5) * 40,
      x + (random() - 0.5) * 60,
      y + (random() - 0.5) * 60,
    );
    context.stroke();
  }
  grainTexture = toTexture(canvas, 3);
  return grainTexture;
}

/** 背面：主色略深，带皮革纹理 */
export function createBackMaterial(color: string): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    map: sharedGrainTexture(),
    roughness: 0.85,
    metalness: 0,
  });
  material.color.set(color).multiplyScalar(0.9);
  return material;
}

/** 侧面：比背面再深一点，看起来有厚度 */
export function createSideMaterial(color: string): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  material.color.set(color).multiplyScalar(0.55);
  return material;
}

/** 正面：贴商品照片 */
export function createFrontMaterial(texture: Texture): MeshStandardMaterial {
  return new MeshStandardMaterial({ map: texture, roughness: 0.75, metalness: 0 });
}

/** 钥匙圈：镀铬金属 */
export function createMetalMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: "#e8e8e8", metalness: 1, roughness: 0.28 });
}

/** 金色：展台的立柱、挂架、星星 */
export function createGoldMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: "#d9b24a", metalness: 1, roughness: 0.32 });
}

/** 绒布：展台底座 */
export function createVelvetMaterial(color: string): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness: 1, metalness: 0 });
}

/** 雪：展台台面 */
export function createSnowMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: "#f4f7fb", roughness: 0.95, metalness: 0 });
}

/** 编织挂绳：斜条纹沿管子周向重复，看起来像编织的绳子 */
export function createStrapMaterial(color: string, stripe: string): MeshStandardMaterial {
  const [canvas, context] = createCanvas(64, 64);
  context.fillStyle = color;
  context.fillRect(0, 0, 64, 64);
  context.strokeStyle = stripe;
  context.lineWidth = 5;
  for (let offset = -64; offset < 128; offset += 16) {
    context.beginPath();
    context.moveTo(offset, 0);
    context.lineTo(offset + 64, 64);
    context.stroke();
  }
  // TubeGeometry 的 u 沿长度方向：让斜条纹沿挂绳重复
  const texture = toTexture(canvas);
  texture.repeat.set(8, 1);
  return new MeshStandardMaterial({ map: texture, roughness: 0.95, metalness: 0 });
}

/** 皮带扣上印的品牌名：墨绿色皮标、白色字；织带是竖条，文字沿织带从上到下排列 */
export function createTabTexture(text: string): Texture {
  const [canvas, context] = createCanvas(96, 256);
  context.fillStyle = "#1f5f47";
  context.fillRect(0, 0, 96, 256);
  // 四周的白色缝线
  context.strokeStyle = "rgba(255,255,255,0.75)";
  context.lineWidth = 2;
  context.setLineDash([6, 5]);
  context.strokeRect(7, 7, 82, 242);
  // 画布转 90° 后字沿着织带方向书写
  context.save();
  context.translate(48, 128);
  context.rotate(Math.PI / 2);
  context.fillStyle = "#ffffff";
  context.font = "bold 40px Helvetica, Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 0, 0);
  context.restore();
  return toTexture(canvas);
}

/** 皮带扣的三个材质组：正面印字、背面和侧面是同色的皮革 */
export function createTabMaterials(
  text: string,
): [MeshStandardMaterial, MeshStandardMaterial, MeshStandardMaterial] {
  const plain = (): MeshStandardMaterial =>
    new MeshStandardMaterial({ color: "#1a523d", roughness: 0.85 });
  return [
    new MeshStandardMaterial({ map: createTabTexture(text), roughness: 0.8 }),
    plain(),
    plain(),
  ];
}
