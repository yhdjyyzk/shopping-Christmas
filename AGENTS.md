# AGENTS.md

手机端圣诞 3D 橱窗：Vue 3 + TypeScript + Vite + three.js（0.187.0，固定版本），包管理器 pnpm，Node `^22.18.0 || >=24.12.0`。商品没有 3D 文件，走「照片抠图 → 轮廓挤出」流水线。命令总表见 README；新增商品、调抠图、量性能的详细手册见 `docs/开发流程.md`。

## 改动后的固定检查

改完页面或 3D 效果，三项必须全过：

```sh
pnpm type-check   # vue-tsc --build
pnpm lint         # oxlint + eslint，都带 --fix
pnpm test:unit --run
```

再跑 `node scripts/shot.ts <输出目录> [端口=5179]` 做交互检查，并亲眼看截图。它**只能对着 `pnpm dev` 的开发服务器跑**：依赖开发环境才有的 `__showcase` 钩子，对正式版会报 undefined。

## 数据流与生成物（方向别搞反）

- `src/data/products.ts` 是**唯一数据源**：页面和 `scripts/build-models.ts` 都读它，改商品先改这里。
- `public/models/`、`public/photos/`、`dist/` 都是**生成物且提交在仓库里**：改了 `products.ts` 或 `assets-src/` 之后要 `pnpm models:build` 重新生成，不要手改产物。
- 抠图用 `pnpm models:segment`（swift 调 macOS Vision，仅 macOS 14+）。

## 部署

GitHub Actions（`.github/workflows/deploy.yml`）**不在 CI 里构建**，只把仓库中已提交的 `dist/` 发布到 GitHub Pages（push 到 main 且 `dist/**` 有变化时触发）。要上线必须本地 `pnpm build-only` 并提交 `dist/`。站点 base 是 `/shopping-Christmas/`。

## 性能红线（docs/开发流程.md 第六节，已做的优化别改回去）

- 首屏 ≤ 2 MB；单款模型 ≤ 100 KB、≤ 3000 三角形；像素比上限 2。
- 五金件（挂绳/钥匙圈/皮带扣）用 `InstancedMesh` 全局只画 5 次；皮革颗粒贴图全商品共用一张，颜色靠 `material.color` 叠加。
- `ProductGallery.vue`（Swiper 轮播）是动态 import 的独立代码块，不要改成静态 import。
- 着色器提前编译（`compileAsync`）；帧率持续低时 `src/three/adaptive.ts` 自动降分辨率（最多升回一次，再掉就锁定）。`#debug` 开性能浮层，`#fixed` 关自适应、火光跳动和星星闪烁（截图对比用），`#lighting=<id>` 指定灯光档位。
- 所有灯在 `mount()` 里一次建全（1 主光 + 1 半球光 + 1 轮廓光 + 3 点光），切换档位只改数值；运行时加减灯会重编译所有着色器。预设数值在 `src/three/lighting.ts`。
- 背景星空（`src/three/starfield.ts`）是一整组 `Points` + 自写着色器：只多 1 次绘制、1 个着色器、0 贴图。球心每帧跟着相机走（半径必须小于 far 200），不要改成固定在原点；亮度/色调跟着 `lighting.ts` 的 `stars` 走，晨雪档为 0 时整组不画。
- three r187 删除了 `PCFSoftShadowMap`，只能用 `PCFShadowMap`。

## 验证的坑

- 本机 Chrome 是 SwiftShader 软件渲染：fps 数字不代表手机。可信的是 `scripts/perf.ts` JSON 里的 calls、triangles、textures、loadMs、transferBytes，改动前后各量一次对比。量性能要用正式构建：`pnpm build-only` + `pnpm exec vite preview --host --port 4180 --strictPort`。
- Playwright 浏览器从未下载：脚本都用本机 Chrome（`channel: 'chrome'`，环境变量 `PLAYWRIGHT_CHANNEL` 可覆盖），`pnpm test:e2e` 需先下载浏览器才能跑。
- 单测（Vitest + jsdom）在 `src/**/__tests__/` 和 `scripts/lib/__tests__/`，`e2e/` 不在其中。测懒加载组件（轮播）要用 `vi.waitFor`，`flushPromises` 不够。
- ESLint 禁止在循环/条件里写 `expect`：用辅助函数喂多个数据，在外面断言。
- `oxlint --fix` 会把 `[...x.slice()]` 改写成 `x.slice()`；测试里要副本用 `Array.from`。
- `scripts/` 下的 .ts 由 Node 直接执行，import 必须写 `.ts` 后缀。
- eslint 会打印 `could not find oxlint config file: .oxlintrc.json`——该文件本来就不在仓库里，属无害警告，lint 照常通过，不要为此新建它。
- 别乱杀 pnpm 进程；锁文件被改坏就重新 `pnpm install`。
