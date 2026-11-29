// 3D 橱窗场景：圆形展台 + 旋转挂架，挂件从挂架上垂下。
// 负责渲染循环、触摸交互（拖动旋转 / 双指缩放 / 轻点聚焦）和资源加载。单位：厘米。
import { onBeforeUnmount, ref, shallowRef, watch, type Ref } from "vue";
import {
  ACESFilmicToneMapping,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Raycaster,
  Scene,
  ShadowMaterial,
  Shape,
  SRGBColorSpace,
  TextureLoader,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from "three";
import { products, shop, type Product } from "@/data/products";
import { createQualityState, nextQuality, type QualityState } from "./adaptive";
import { buildCharmGeometry } from "./charmGeometry";
import { type CharmModel, modelJsonUrl, modelTextureUrl, productPhotoUrls } from "./charmModel";
import {
  flickerScale,
  initialLightingId,
  lightingById,
  lerpPreset,
  saveLighting,
  type LightingId,
  type LightingPreset,
  type LightingValues,
} from "./lighting";
import { layoutRail } from "./railLayout";
import {
  createHardwareSet,
  createSwing,
  type HardwareMaterials,
  type HardwareSet,
} from "./hardware";
import {
  createBackMaterial,
  createEnvironmentTexture,
  createFrontMaterial,
  createGoldMaterial,
  createSideMaterial,
  createSnowMaterial,
  createStrapMaterial,
  createTabMaterials,
  createVelvetMaterial,
  ENVIRONMENT_ROOMS,
} from "./materials";
import { createStarfield } from "./starfield";

/** 每个挂件挂在挂架上的角度：按各自宽度分配，商品顺序即排列顺序 */
const RAIL = layoutRail(products.map((product) => product.source.widthCm));

/** 展台、挂架的尺寸 */
const STAGE = {
  radius: RAIL.radius + 2.7,
  height: 1.2,
  /** 挂架（圆环）的高度和半径 */
  railY: 14.5,
  railRadius: RAIL.radius,
  poleTop: 17.2,
  /** 默认视角要装进画面的范围（宽 × 高） */
  fitWidth: 27,
  fitHeight: 24,
  /** 聚焦时要装进画面的范围：一个完整挂件（挂绳 + 钥匙圈 + 主体） */
  focusWidth: 11.5,
  focusHeight: 14,
  /** 挂件的视觉中心离挂架悬挂点的距离 */
  pendantCentre: 7,
} as const;

const FOV = 32;
const TAN_HALF_FOV = Math.tan((FOV * Math.PI) / 360);
/** 让指定范围落在画面里所需的相机距离：竖屏受宽度限制，横屏受高度限制 */
const fitRadius = (aspect: number, width: number, height: number): number =>
  Math.max(height / 2 / TAN_HALF_FOV, width / 2 / (TAN_HALF_FOV * aspect));

const DEFAULT_THETA = 0;
const DEFAULT_PHI = 1.2;
const DEFAULT_TARGET = new Vector3(0, 8.6, 0);
/** 最近只能拉到挂架外面：俯角越平，离挂架同样远需要的距离越短 */
const minRadius = (phi: number): number => (STAGE.railRadius + 2.5) / Math.sin(phi);
const MAX_RADIUS = 120;
const MIN_PHI = 0.55;
const MAX_PHI = 1.5;
/** 展台自动旋转速度（弧度 / 秒） */
const SPIN_SPEED = 0.22;
/** 聚焦时的俯角 */
const FOCUS_PHI = 1.32;
/** 聚焦时把挂件往上抬，给底部的信息卡让出位置（画面高度的比例） */
const FOCUS_LIFT = 0.14;
/** 手指移动超过这个距离就不算轻点 */
const TAP_SLOP = 8;
const TAP_TIME = 400;
/** 切换灯光档位时的过渡时长（毫秒），和页面背景的 CSS 过渡一致 */
const LIGHTING_TRANSITION_MS = 600;

interface Orbit {
  theta: number;
  phi: number;
  radius: number;
  target: Vector3;
}

interface Pendant {
  /** 在商品列表里的序号，也是五金件的实例序号 */
  index: number;
  /** 挂架上的悬挂位置（静止） */
  group: Group;
  /** 绕悬挂点摆动的部分 */
  swing: Group;
  mesh: Mesh;
  product: Product;
  phase: number;
}

interface Gesture {
  time: number;
  moved: number;
  /** 中途出现过第二根手指 */
  multi: boolean;
}

/** 性能统计，`#debug` 浮层和 scripts/perf.ts 读取 */
export interface ShowcaseStats {
  /** 最近 2 秒的平均帧率 */
  fps: number;
  /** 最近 2 秒里超过 25 毫秒的帧（掉帧）占比 */
  jank: number;
  /** 最近 2 秒平均每帧花在渲染调用上的时间（毫秒） */
  renderMs: number;
  /** 从页面开始加载到所有挂件就绪并画出第一帧的时间（毫秒） */
  loadMs: number | null;
  /** 其中：所有轮廓和贴图下载并建好几何体的时刻（毫秒，从页面开始加载算起） */
  assetsMs: number | null;
  /** 其中：着色器预编译花的时间（毫秒） */
  compileMs: number | null;
  /** 其中：初始化渲染器、环境光照和展台的同步代码耗时（毫秒） */
  setupMs: number | null;
  /** 其中：根据轮廓挤出几何体、生成贴图的耗时（毫秒，所有挂件合计） */
  buildMs: number | null;
  calls: number;
  triangles: number;
  programs: number;
  textures: number;
  pixelRatio: number;
  /** 自适应分辨率是否已锁定（升过一档又被打回，之后只降不升） */
  qualityLocked: boolean;
  /** 画布的像素尺寸 */
  width: number;
  height: number;
}

/** 统计窗口：只看最近的帧 */
const STAT_WINDOW = 120;
/** 自适应分辨率的窗口长度（帧）；刚启动的一个窗口在编译着色器、上传贴图，不参与判断 */
const QUALITY_WINDOW = 30;
const QUALITY_WARMUP_WINDOWS = 1;
/** 帧间隔超过它说明中间页面去过后台或被别的事卡住，不算显卡的账 */
const MAX_FRAME_MS = 200;

const easeInOut = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** 角度沿最短方向过渡 */
const shortestAngle = (from: number, to: number): number => {
  const delta = ((((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return from + delta;
};

/** 五角星（挂架顶部的装饰） */
function createStar(
  outer: number,
  inner: number,
  depth: number,
  material: Material,
  y: number,
): Mesh {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (i * Math.PI) / 5 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const starY = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, starY);
    else shape.lineTo(x, starY);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  const mesh = new Mesh(geometry, material);
  mesh.position.y = y;
  mesh.castShadow = true;
  return mesh;
}

export interface ShowcaseOptions {
  /**
   * 帧率持续偏低时自动降低渲染分辨率。默认开启；
   * 截图对比等需要画面稳定的场合可以关掉。
   */
  adaptive?: boolean;
  /**
   * 火光、彩灯的明暗跳动。默认开启；
   * 截图等需要画面稳定的场合可以关掉（系统设置了"减弱动态效果"时也会自动关掉）。
   */
  flicker?: boolean;
}

/** 读存储；某些隐私设置下连 window.localStorage 本身都会抛错 */
function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useShowcase(container: Ref<HTMLElement | null>, options: ShowcaseOptions = {}) {
  /** 浏览器是否支持 WebGL2；不支持时页面降级为图片网格 */
  const supported = ref(true);
  /** 加载进度 0–1 */
  const progress = ref(0);
  const error = ref("");
  const focused = shallowRef<Product | null>(null);
  /** 当前的灯光档位：网址 → 上次的选择 → 默认档 */
  const lightingId = shallowRef<LightingId>(initialLightingId(window.location.hash, safeStorage()));

  let cleanup: (() => void) | null = null;
  let unfocus: () => void = () => {};
  let focusById: (id: string) => void = () => {};
  let screenPoint: (id: string) => { x: number; y: number } | null = () => null;
  let applyLightingId: (id: LightingId) => void = () => {};
  let readStats: () => ShowcaseStats = () => ({
    fps: 0,
    jank: 0,
    renderMs: 0,
    loadMs: null,
    assetsMs: null,
    compileMs: null,
    setupMs: null,
    buildMs: null,
    qualityLocked: false,
    calls: 0,
    triangles: 0,
    programs: 0,
    textures: 0,
    pixelRatio: 1,
    width: 0,
    height: 0,
  });

  watch(
    container,
    (element) => {
      cleanup?.();
      cleanup = null;
      if (element) cleanup = mount(element);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => cleanup?.());

  /** 切换灯光档位：记住这次的选择，场景里的灯在 600 毫秒内过渡过去 */
  const setLighting = (id: LightingId): void => {
    if (id === lightingId.value) return;
    lightingId.value = id;
    saveLighting(id, safeStorage());
    applyLightingId(id);
  };

  function mount(element: HTMLElement): (() => void) | null {
    if (!document.createElement("canvas").getContext("webgl2")) {
      supported.value = false;
      return null;
    }
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const setupStart = performance.now();
    const adaptive = options.adaptive ?? true;
    const maxRatio = Math.min(window.devicePixelRatio, 2);
    let quality: QualityState = createQualityState(maxRatio);

    // ---------- 渲染器与场景 ----------
    const renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(quality.ratio);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const canvas = renderer.domElement;
    canvas.style.touchAction = "none";
    element.appendChild(canvas);

    const scene = new Scene();
    const camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
    const raycaster = new Raycaster();

    // ---------- 环境反射与灯光 ----------
    // 两张环境贴图（暖 / 冷）初始化时都生成好，切换档位只是换引用，运行时不再有生成开销
    const pmrem = new PMREMGenerator(renderer);
    const environments = {
      warm: createEnvironmentTexture(pmrem, ENVIRONMENT_ROOMS.warm),
      cool: createEnvironmentTexture(pmrem, ENVIRONMENT_ROOMS.cool),
    };
    pmrem.dispose();

    // 所有档位会用的灯一开始就全部建好，用不到的强度设为 0。
    // 着色器程序按"各类灯有几盏"缓存：运行时再加灯或改灯的类型，所有材质都要重新编译，手机上会卡一下。
    // 所以这里改灯的数量的同时，要同步改 lighting.ts 里预设的 points 数量。
    const key = new DirectionalLight(0xffffff, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    // 壁炉档的主光位置很低，阴影相机要装下整个展台（包括星星）从那个角度看过去的范围
    key.shadow.camera.left = -STAGE.radius - 4;
    key.shadow.camera.right = STAGE.radius + 4;
    key.shadow.camera.top = STAGE.poleTop + 5;
    key.shadow.camera.bottom = -STAGE.radius - 2;
    key.shadow.camera.near = 4;
    key.shadow.camera.far = 80;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    const hemi = new HemisphereLight(0xffffff, 0x000000, 0);
    const rim = new DirectionalLight(0xffffff, 0);
    const points = [0, 1, 2].map(() => new PointLight(0xffffff, 0, 0, 2));
    scene.add(hemi, key, rim, ...points);

    // 地面只接收阴影，背景交给页面的 CSS 渐变
    const ground = new Mesh(new PlaneGeometry(120, 120), new ShadowMaterial({ opacity: 0.22 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // 背景星空：铺在包住相机的球面上，加进 scene 而不是会自转的 carousel；
    // 着色器由下面的 compile(scene) 一起预编译，亮度随灯光档位变（见 lighting.ts 的 stars）
    const starfield = createStarfield(quality.ratio);
    scene.add(starfield.object);

    // ---------- 灯光档位 ----------
    /** 目标档位 */
    let preset: LightingPreset = lightingById(lightingId.value);
    /** 画面上此刻的数值：切换时从这里出发过渡 */
    let shown: LightingValues = lerpPreset(preset, preset, 0);
    let transition: { from: LightingValues; start: number } | null = null;
    /** 系统设置了"减弱动态效果"时，火光也不跳动 */
    const flicker = (options.flicker ?? true) && !reduceMotion;
    let environment: Texture | null = null;

    /** 把一组数值写进灯里（不含跳动；跳动由 stepLighting 每帧叠加） */
    const applyLighting = (values: LightingValues): void => {
      shown = values;
      const setLight = (
        light: DirectionalLight | PointLight,
        target: LightingValues["key"],
      ): void => {
        light.color.set(target.color);
        light.position.set(...target.position);
        light.intensity = target.intensity;
      };
      setLight(key, values.key);
      setLight(rim, values.rim);
      points.forEach((light, index) => setLight(light, values.points[index]!));
      hemi.color.set(values.hemi.sky);
      hemi.groundColor.set(values.hemi.ground);
      hemi.intensity = values.hemi.intensity;
      if (environments[values.environment] !== environment) {
        environment = environments[values.environment];
        scene.environment = environment;
      }
      scene.environmentIntensity = values.environmentIntensity;
      ground.material.opacity = values.shadowOpacity;
      renderer.toneMappingExposure = values.exposure;
      starfield.setAppearance(values.stars.opacity, values.stars.tint);
    };
    applyLighting(shown);

    /** 画面上此刻每盏灯的真实强度（含跳动），切换时从这里出发 */
    const snapshot = (): LightingValues => {
      const [first, second, third] = shown.points;
      return {
        ...shown,
        key: { ...shown.key, intensity: key.intensity },
        rim: { ...shown.rim, intensity: rim.intensity },
        points: [
          { ...first!, intensity: points[0]!.intensity },
          { ...second!, intensity: points[1]!.intensity },
          { ...third!, intensity: points[2]!.intensity },
        ],
      };
    };

    /**
     * 每帧调用：有过渡就按进度插值；稳态时只更新带跳动的灯的强度
     * （月光、晨雪两档没有跳动，这里就是零开销；灯始终在场景里，不会触发着色器重编译）
     */
    const stepLighting = (time: number): void => {
      if (transition) {
        const k = easeInOut(Math.min(1, (time - transition.start) / LIGHTING_TRANSITION_MS));
        applyLighting(lerpPreset(transition.from, preset, k));
        if (k >= 1) transition = null;
        return;
      }
      if (!flicker) return;
      const seconds = time / 1000;
      const tick = (light: DirectionalLight | PointLight, target: LightingValues["key"]): void => {
        if (target.flicker)
          light.intensity = target.intensity * flickerScale(target.flicker, seconds);
      };
      tick(key, preset.key);
      tick(rim, preset.rim);
      points.forEach((light, index) => tick(light, preset.points[index]!));
    };
    applyLightingId = (id) => {
      const next = lightingById(id);
      if (next === preset) return;
      // 从此刻的真实强度出发：跳动到一半时切换，灯不会先弹回基准值再开始过渡
      transition = { from: snapshot(), start: performance.now() };
      preset = next;
    };

    // ---------- 展台 ----------
    const gold = createGoldMaterial();
    const base = new Mesh(
      new CylinderGeometry(STAGE.radius, STAGE.radius + 0.6, STAGE.height, 72),
      createVelvetMaterial("#7b1e2b"),
    );
    base.position.y = STAGE.height / 2;
    base.receiveShadow = true;
    base.castShadow = true;
    scene.add(base);
    const snow = new Mesh(
      new CylinderGeometry(STAGE.radius - 0.1, STAGE.radius - 0.1, 0.3, 72),
      createSnowMaterial(),
    );
    snow.position.y = STAGE.height + 0.15;
    snow.receiveShadow = true;
    scene.add(snow);
    const trim = new Mesh(new TorusGeometry(STAGE.radius + 0.05, 0.12, 10, 96), gold);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = STAGE.height;
    scene.add(trim);

    // 旋转部分：立柱、挂架、辐条、星星和所有挂件
    const carousel = new Group();
    const poleHeight = STAGE.poleTop - STAGE.height;
    const pole = new Mesh(new CylinderGeometry(0.28, 0.28, poleHeight, 20), gold);
    pole.position.y = STAGE.height + poleHeight / 2;
    pole.castShadow = true;
    carousel.add(pole);
    const rail = new Mesh(new TorusGeometry(STAGE.railRadius, 0.14, 10, 120), gold);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = STAGE.railY;
    rail.castShadow = true;
    carousel.add(rail);
    const hub = new Mesh(new CylinderGeometry(0.45, 0.45, 0.5, 20), gold);
    hub.position.y = STAGE.railY;
    carousel.add(hub);
    for (let i = 0; i < 4; i++) {
      const spoke = new Mesh(new CylinderGeometry(0.07, 0.07, STAGE.railRadius, 8), gold);
      const angle = (i * Math.PI) / 2;
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = angle;
      spoke.position.set(
        (Math.cos(angle) * STAGE.railRadius) / 2,
        STAGE.railY,
        (-Math.sin(angle) * STAGE.railRadius) / 2,
      );
      carousel.add(spoke);
    }
    carousel.add(createStar(1.1, 0.45, 0.3, gold, STAGE.poleTop + 1.1));
    scene.add(carousel);

    // ---------- 相机轨道 ----------
    const orbit: Orbit = {
      theta: DEFAULT_THETA,
      phi: DEFAULT_PHI,
      radius: fitRadius(1, STAGE.fitWidth, STAGE.fitHeight),
      target: DEFAULT_TARGET.clone(),
    };
    let flight: { from: Orbit; to: Orbit; start: number; duration: number } | null = null;
    /** 用户是否双指缩放过：缩放后旋转屏幕不再重置距离 */
    let zoomed = false;

    const applyOrbit = (): void => {
      const { theta, phi, radius, target } = orbit;
      camera.position.set(
        target.x + radius * Math.sin(phi) * Math.sin(theta),
        target.y + radius * Math.cos(phi),
        target.z + radius * Math.sin(phi) * Math.cos(theta),
      );
      camera.lookAt(target);
    };

    const flyTo = (patch: Partial<Orbit>, duration = 700): void => {
      const to: Orbit = { ...orbit, ...patch, target: (patch.target ?? orbit.target).clone() };
      to.theta = shortestAngle(orbit.theta, to.theta);
      flight = {
        from: { ...orbit, target: orbit.target.clone() },
        to,
        start: performance.now(),
        duration,
      };
    };

    // ---------- 挂件 ----------
    const pendants: Pendant[] = [];
    const meshes: Mesh[] = [];
    const hardware: HardwareMaterials = {
      metal: new MeshStandardMaterial({ color: "#e9e9ec", metalness: 1, roughness: 0.25 }),
      strap: createStrapMaterial("#9db59a", "#7f997c"),
      tab: createTabMaterials(shop.tabText),
    };
    // 挂绳、钥匙圈、皮带扣所有挂件共用一套实例，跟着各自的悬挂点摆动
    const hardwareSet: HardwareSet = createHardwareSet(products.length, hardware);
    for (const mesh of hardwareSet.meshes) carousel.add(mesh);
    const loader = new TextureLoader();
    let buildMs = 0;

    const buildPendant = (
      product: Product,
      model: CharmModel,
      texture: Texture,
      index: number,
    ): Pendant => {
      const buildStart = performance.now();
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const { geometry, hang } = buildCharmGeometry(model);
      const mesh = new Mesh(geometry, [
        createFrontMaterial(texture),
        createBackMaterial(model.color),
        createSideMaterial(model.color),
      ]);
      mesh.castShadow = true;
      const swing = createSwing(mesh, hang);
      const group = new Group();
      group.add(swing);
      // 前两个挂在正前方，其余按商品顺序往后绕一圈（角度按宽度分配，见 railLayout.ts）
      const theta = RAIL.angles[index]!;
      group.position.set(
        STAGE.railRadius * Math.sin(theta),
        STAGE.railY,
        STAGE.railRadius * Math.cos(theta),
      );
      group.rotation.y = theta;
      // 悬挂位置之后不再变，矩阵现在就算好，每帧只算摆动
      group.updateMatrix();
      const pendant: Pendant = { index, group, swing, mesh, product, phase: index * 1.7 };
      pendants.push(pendant);
      meshes.push(mesh);
      buildMs += performance.now() - buildStart;
      return pendant;
    };

    const setupMs = performance.now() - setupStart;

    let readyAt: number | null = null;
    let assetsAt: number | null = null;
    /** 花在着色器编译上的时间（毫秒，各次编译累加） */
    let compileMs = 0;
    const compile = async (object: Object3D, targetScene?: Scene): Promise<void> => {
      const start = performance.now();
      await renderer.compileAsync(object, camera, targetScene);
      compileMs += performance.now() - start;
    };
    // 展台一建好就开始编译它的着色器，和商品资源的下载并行
    const stageCompiled = compile(scene);
    /** 渲染循环在展台的着色器编译完成后启动（定义在文件后面） */
    let startLoop: () => void = () => {};

    // 加载进度：每款商品的轮廓、贴图、着色器各算一步，最后一步是展台的着色器
    const totalSteps = products.length * 3 + 1;
    let loaded = 0;
    const report = (): void => {
      loaded += 1;
      progress.value = loaded / totalSteps;
    };
    const loadProduct = async (product: Product, index: number): Promise<void> => {
      const [model, texture] = await Promise.all([
        fetch(modelJsonUrl(product.id)).then((response) => {
          if (!response.ok) throw new Error(`模型数据加载失败：${product.name}`);
          report();
          return response.json() as Promise<CharmModel>;
        }),
        loader.loadAsync(modelTextureUrl(product.id)).then((result) => {
          report();
          return result;
        }),
      ]);
      const pendant = buildPendant(product, model, texture, index);
      // 挂件还在场景外时先编译它的材质（用主场景的光照），放进画面时就不会卡那一帧
      await compile(pendant.group, scene);
      carousel.add(pendant.group);
      report();
    };
    void Promise.all([stageCompiled, ...products.map(loadProduct)])
      .then(() => {
        readyAt = performance.now();
        assetsAt = readyAt;
        report();
        // 画面稳定后空闲时预取信息卡里的实物图，打开时不用等
        prefetchPhotos();
      })
      .catch((cause: unknown) => {
        error.value = cause instanceof Error ? cause.message : "加载失败，请刷新重试";
      });

    const prefetchPhotos = (): void => {
      const run = (): void => {
        for (const product of products) {
          // 其余角度的照片排在实物图后面，逐张预取
          for (const src of productPhotoUrls(product)) {
            const image = new Image();
            image.src = src;
          }
        }
        // 信息卡里轮播组件的代码块也一起提前加载，点开时不用等
        void import("@/components/ProductGallery.vue");
      };
      // Safari 没有 requestIdleCallback，退回到定时器
      const requestIdle = (
        window as unknown as {
          requestIdleCallback?: (callback: () => void, options: { timeout: number }) => number;
        }
      ).requestIdleCallback;
      if (requestIdle) requestIdle(run, { timeout: 3000 });
      else window.setTimeout(run, 1500);
    };

    // ---------- 聚焦 ----------
    /** 某个挂件的视觉中心（世界坐标） */
    const pendantCentre = (pendant: Pendant): Vector3 =>
      pendant.group.getWorldPosition(new Vector3()).add(new Vector3(0, -STAGE.pendantCentre, 0));

    focusById = (id: string): void => {
      const pendant = pendants.find((item) => item.product.id === id);
      if (pendant) focusOn(pendant);
    };
    /** 某个挂件主体中心在页面上的坐标，自动化测试用它来轻点 */
    screenPoint = (id: string): { x: number; y: number } | null => {
      const pendant = pendants.find((item) => item.product.id === id);
      if (!pendant) return null;
      const projected = pendant.mesh.getWorldPosition(new Vector3()).project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + ((projected.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - projected.y) / 2) * rect.height,
      };
    };

    function focusOn(pendant: Pendant): void {
      const centre = pendantCentre(pendant);
      const radius = fitRadius(camera.aspect, STAGE.focusWidth, STAGE.focusHeight);
      // 把注视点下移，挂件就出现在画面偏上的位置
      centre.y -= radius * TAN_HALF_FOV * 2 * FOCUS_LIFT;
      flyTo({ theta: Math.atan2(centre.x, centre.z), phi: FOCUS_PHI, radius, target: centre });
      focused.value = pendant.product;
    }
    unfocus = () => {
      zoomed = false;
      flyTo({
        theta: DEFAULT_THETA,
        phi: DEFAULT_PHI,
        radius: fitRadius(camera.aspect, STAGE.fitWidth, STAGE.fitHeight),
        target: DEFAULT_TARGET,
      });
      focused.value = null;
    };

    // ---------- 触摸与鼠标 ----------
    const pointers = new Map<number, Vector2>();
    let gesture: Gesture | null = null;
    let pinchDistance = 0;
    const distance = (): number => {
      const [a, b] = [...pointers.values()];
      return a && b ? a.distanceTo(b) : 0;
    };

    const onPointerDown = (event: PointerEvent): void => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, new Vector2(event.clientX, event.clientY));
      if (pointers.size === 1) gesture = { time: performance.now(), moved: 0, multi: false };
      else if (gesture) gesture.multi = true;
      pinchDistance = distance();
    };
    const onPointerMove = (event: PointerEvent): void => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const current = new Vector2(event.clientX, event.clientY);
      pointers.set(event.pointerId, current);
      if (pointers.size === 1) {
        if (gesture) gesture.moved += current.distanceTo(previous);
        flight = null;
        orbit.theta -= (current.x - previous.x) * 0.006;
        orbit.phi = MathUtils.clamp(orbit.phi - (current.y - previous.y) * 0.006, MIN_PHI, MAX_PHI);
      } else if (pointers.size === 2) {
        const next = distance();
        if (pinchDistance > 0 && next > 0) {
          orbit.radius = MathUtils.clamp(
            (orbit.radius * pinchDistance) / next,
            minRadius(orbit.phi),
            MAX_RADIUS,
          );
          zoomed = true;
        }
        pinchDistance = next;
      }
    };
    const onPointerUp = (event: PointerEvent): void => {
      pointers.delete(event.pointerId);
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      const tap =
        gesture &&
        !gesture.multi &&
        gesture.moved < TAP_SLOP &&
        performance.now() - gesture.time < TAP_TIME;
      if (pointers.size === 0) gesture = null;
      if (!tap) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(meshes, false)[0];
      const pendant = hit && pendants.find((item) => item.mesh === hit.object);
      if (pendant) focusOn(pendant);
      else if (focused.value) unfocus();
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    // ---------- 尺寸 ----------
    const resize = (): void => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      // 竖屏视野窄，把相机拉远，保证整个展台都在画面里
      if (!zoomed && !focused.value)
        orbit.radius = fitRadius(camera.aspect, STAGE.fitWidth, STAGE.fitHeight);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    applyOrbit();

    // ---------- 渲染循环 ----------
    let last = 0;
    // 性能统计：每帧的间隔和渲染耗时，只保留最近 STAT_WINDOW 帧
    const frameGaps: number[] = [];
    const renderTimes: number[] = [];
    let lastFrameAt = 0;
    // 自适应分辨率：每 QUALITY_WINDOW 帧看一次平均帧间隔
    let qualityFrames = 0;
    let qualityGapSum = 0;
    let qualityWarmup = QUALITY_WARMUP_WINDOWS;
    /** 五金件的姿态 = 悬挂位置 × 摆动 */
    const pose = new Matrix4();
    readStats = (): ShowcaseStats => {
      const average = (values: number[]): number =>
        values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
      const frameMs = average(frameGaps);
      const info = renderer.info;
      return {
        fps: frameMs > 0 ? 1000 / frameMs : 0,
        jank: frameGaps.length ? frameGaps.filter((gap) => gap > 25).length / frameGaps.length : 0,
        renderMs: average(renderTimes),
        loadMs: readyAt,
        assetsMs: assetsAt,
        compileMs: readyAt === null ? null : compileMs,
        setupMs,
        buildMs,
        qualityLocked: quality.locked,
        calls: info.render.calls,
        triangles: info.render.triangles,
        programs: info.programs?.length ?? 0,
        textures: info.memory.textures,
        pixelRatio: renderer.getPixelRatio(),
        width: canvas.width,
        height: canvas.height,
      };
    };

    const tick = (time: number): void => {
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      const seconds = time / 1000;
      // 星星闪烁和火光跳动同一个开关：#fixed 和"减弱动态效果"下时间不走
      if (flicker) starfield.setTime(seconds);
      const frameStart = performance.now();

      if (flight) {
        const k = easeInOut(Math.min(1, (time - flight.start) / flight.duration));
        orbit.theta = MathUtils.lerp(flight.from.theta, flight.to.theta, k);
        orbit.phi = MathUtils.lerp(flight.from.phi, flight.to.phi, k);
        orbit.radius = MathUtils.lerp(flight.from.radius, flight.to.radius, k);
        orbit.target.lerpVectors(flight.from.target, flight.to.target, k);
        if (k >= 1) flight = null;
      }
      if (!reduceMotion && !focused.value && pointers.size === 0)
        carousel.rotation.y += SPIN_SPEED * dt;
      let swinging = false;
      for (const pendant of pendants) {
        if (!reduceMotion) {
          pendant.swing.rotation.z = Math.sin(seconds * 1.4 + pendant.phase) * 0.03;
          pendant.swing.rotation.x = Math.cos(seconds * 1.1 + pendant.phase) * 0.02;
          pendant.swing.updateMatrix();
          hardwareSet.setPose(
            pendant.index,
            pose.multiplyMatrices(pendant.group.matrix, pendant.swing.matrix),
          );
          swinging = true;
        }
      }
      if (swinging) hardwareSet.commit();
      applyOrbit();
      stepLighting(time);
      // 星空球跟着相机走，星星永远在同一个距离上（只有旋转视差）
      starfield.follow(camera.position);
      renderer.render(scene, camera);
      const frameEnd = performance.now();
      if (lastFrameAt > 0) {
        const gap = frameEnd - lastFrameAt;
        frameGaps.push(Math.min(gap, 250));
        // 页面去过后台、或者被别的事卡住的那一帧不算显卡的账
        if (adaptive && gap < MAX_FRAME_MS) {
          qualityFrames += 1;
          qualityGapSum += gap;
        }
      }
      lastFrameAt = frameEnd;
      renderTimes.push(frameEnd - frameStart);
      if (frameGaps.length > STAT_WINDOW) frameGaps.shift();
      if (renderTimes.length > STAT_WINDOW) renderTimes.shift();

      if (adaptive && qualityFrames >= QUALITY_WINDOW) {
        // 刚启动的一个窗口在编译着色器、上传贴图，不参与判断，状态也不推进
        if (qualityWarmup > 0) qualityWarmup -= 1;
        else {
          const next = nextQuality(quality, qualityGapSum / qualityFrames);
          // setPixelRatio 会按新的像素比重设画布大小；星星的大小是像素，要跟着换算
          if (next.ratio !== quality.ratio) {
            renderer.setPixelRatio(next.ratio);
            starfield.setPixelRatio(next.ratio);
          }
          quality = next;
        }
        qualityFrames = 0;
        qualityGapSum = 0;
      }
    };
    startLoop = (): void => renderer.setAnimationLoop(tick);
    stageCompiled.then(startLoop, startLoop);

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      scene.traverse((object) => {
        if (object instanceof InstancedMesh) object.dispose();
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        for (const material of Array.isArray(object.material)
          ? object.material
          : [object.material]) {
          for (const key of ["map", "normalMap", "roughnessMap"] as const) material[key]?.dispose();
          material.dispose();
        }
      });
      environments.warm.dispose();
      environments.cool.dispose();
      starfield.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }

  return {
    supported,
    progress,
    error,
    focused,
    unfocus: () => unfocus(),
    /** 聚焦到指定商品 */
    focus: (id: string) => focusById(id),
    screenPoint: (id: string) => screenPoint(id),
    stats: (): ShowcaseStats => readStats(),
    /** 当前的灯光档位 */
    lightingId,
    /** 切换灯光档位 */
    setLighting,
  };
}
