// 星空背景：铺在球面上的点精灵，自定义着色器画出大小、闪烁和色调。
// 纯数据部分（generateStars）不碰 three 的场景对象，方便单测；createStarfield 负责建 Points。
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";
import { seededRandom } from "./materials";

/** 星星数量。视野只有 32°，同屏大约能看到 6%，所以要多放一些 */
export const STAR_COUNT = 1200;
/**
 * 星空球的半径，也就是星星到相机的距离：球心每帧跟着相机走（见 follow），星星永远在这个距离上。
 * 必须小于相机的远裁剪面（200）。竖屏时相机会退到离展台中心 80 多厘米处，如果球固定在原点，
 * 正对面那片离相机就是 80 + 150 = 230，整个视野里的星星都会被远裁剪面裁掉。
 */
export const STAR_RADIUS = 100;

export interface StarData {
  /** 位置（xyz 交错），都在半径 STAR_RADIUS 的球面上 */
  positions: Float32Array;
  /** 大小（CSS 像素，着色器里再乘像素比） */
  size: Float32Array;
  /** 基础亮度 0–1 */
  brightness: Float32Array;
  /** 闪烁幅度 0–0.5；0 表示不闪 */
  twinkle: Float32Array;
  /** 闪烁的相位（弧度），也用来错开各颗星的速度 */
  phase: Float32Array;
}

/**
 * 在整个球面上均匀撒星（不只是头顶：展台没有实体地板，默认视角看到的天空在几何地平线以下）。
 * 大多数是 1 像素出头的小星，少数几颗大而亮；约 60% 不闪，其余轻微闪烁。
 */
export const generateStars = (count: number, radius: number, seed: number): StarData => {
  const positions = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const brightness = new Float32Array(count);
  const twinkle = new Float32Array(count);
  const phase = new Float32Array(count);
  const random = seededRandom(seed);
  for (let i = 0; i < count; i++) {
    // 球面均匀分布：y 在 [-1, 1] 均匀，方位角均匀
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const ring = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(angle) * ring * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(angle) * ring * radius;
    // 立方分布：绝大多数小，极少数大（最小 1.2 像素：再小会被抗锯齿和 JPEG 压没）
    const starSize = 1.2 + Math.pow(random(), 3) * 2.2;
    size[i] = starSize;
    // 越大越亮，再加一点随机
    brightness[i] = Math.min(1, 0.25 + (starSize - 1.2) * 0.4 + random() * 0.25);
    twinkle[i] = random() < 0.4 ? 0.15 + random() * 0.3 : 0;
    phase[i] = random() * Math.PI * 2;
  }
  return { positions, size, brightness, twinkle, phase };
};

const VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aBrightness;
  attribute float aTwinkle;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  varying float vBrightness;
  varying float vAlpha;
  varying float vSize;

  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
    vSize = gl_PointSize;
    // 闪烁：两段不同频率的正弦叠加（和灯光跳动同一种波形）；相位同时决定快慢，各颗星错开
    float speed = 1.5 + fract(aPhase) * 2.0;
    float wave = sin(uTime * speed + aPhase) * 0.7 + sin(uTime * speed * 2.3 + aPhase * 1.7) * 0.3;
    float pulse = clamp(1.0 + aTwinkle * wave, 0.0, 1.0);
    // 越靠近正下方越淡：画面底部有展台的光晕和提示文字，不要星星在那里抢眼
    float nadir = smoothstep(-1.0, -0.1, normalize(position).y);
    vBrightness = aBrightness * pulse;
    vAlpha = uOpacity * (0.35 + 0.65 * nadir);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTint;
  varying float vBrightness;
  varying float vAlpha;
  varying float vSize;

  void main() {
    // 像素中心到点的中心的距离（设备像素）。边缘固定 1 像素宽、半径半个点：
    // 偶数大小的点没有落在正中心的像素，按比例算它们也大多是实的，最小的星星才不会被淡没。
    // smoothstep 的两个边界必须从小到大写：反序在 GLSL 里是未定义行为，软件渲染直接给 0
    float pixelDistance = length(gl_PointCoord - vec2(0.5)) * vSize;
    float halfSize = vSize * 0.5;
    float edge = 1.0 - smoothstep(halfSize - 0.5, halfSize + 0.5, pixelDistance);
    float alpha = vAlpha * vBrightness * edge;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uTint * (0.6 + vBrightness), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface Starfield {
  object: Points;
  /** 写入档位的亮度和色调；亮度为 0 时整组不画（晨雪档省掉这一次绘制） */
  setAppearance: (opacity: number, tint: string) => void;
  setTime: (seconds: number) => void;
  setPixelRatio: (ratio: number) => void;
  /** 每帧把球心挪到相机位置：星星只有旋转视差，没有平移视差，像在无限远 */
  follow: (cameraPosition: Vector3) => void;
  dispose: () => void;
}

/** 星空球每帧跟着相机走，加进 scene（不要加进会自转的 carousel） */
export function createStarfield(pixelRatio: number): Starfield {
  const data = generateStars(STAR_COUNT, STAR_RADIUS, 20261225);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(data.positions, 3));
  geometry.setAttribute("aSize", new BufferAttribute(data.size, 1));
  geometry.setAttribute("aBrightness", new BufferAttribute(data.brightness, 1));
  geometry.setAttribute("aTwinkle", new BufferAttribute(data.twinkle, 1));
  geometry.setAttribute("aPhase", new BufferAttribute(data.phase, 1));
  const material = new ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uOpacity: { value: 1 },
      uTint: { value: new Color("#ffffff") },
    },
    // 画布是透明的，下面是页面的 CSS 背景：普通混合 + 片元算出的 alpha，星星叠在夜空上
    blending: NormalBlending,
    transparent: true,
    // 先画、不写深度也不测深度：后面的展台和挂件都盖在星星上面
    depthWrite: false,
    depthTest: false,
  });
  const object = new Points(geometry, material);
  object.renderOrder = -1;
  object.frustumCulled = false;
  const uniforms = material.uniforms;
  return {
    object,
    setAppearance: (opacity, tint) => {
      uniforms.uOpacity!.value = opacity;
      (uniforms.uTint!.value as Color).set(tint);
      object.visible = opacity > 0.001;
    },
    setTime: (seconds) => {
      uniforms.uTime!.value = seconds;
    },
    setPixelRatio: (ratio) => {
      uniforms.uPixelRatio!.value = ratio;
    },
    follow: (cameraPosition) => {
      object.position.copy(cameraPosition);
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
