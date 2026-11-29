# 3D 橱窗 · shopping-Christmas

面向手机端的圣诞商品 3D 橱窗：商品只有一张实物照片，没有 3D 文件，所以走「照片抠图 → 轮廓 + 贴图 → 挤出成带厚度的 3D 挂件」的流水线，挂程序化建模的挂绳、钥匙圈、皮带扣，摆在一个程序化建模的展台上。不支持 WebGL2 的环境自动降级为图片网格。

单指拖动旋转、双指缩放，轻点商品聚焦并弹出底部信息卡（实物图轮播 + 价格 + 购买链接）。

## online
<https://yhdjyyzk.github.io/shopping-Christmas/>

## 技术栈

| 类别 | 选型 |
| --- | --- |
| 框架 | Vue 3 + TypeScript + Vite |
| 路由 / 状态 | Vue Router、Pinia |
| 3D | three.js（r187，WebGL2） |
| 轮播 | Swiper（按需加载，不进首屏） |
| 测试 | Vitest（单元）、Playwright（端到端 / 截图 / 性能） |
| 代码质量 | ESLint + oxlint + oxfmt、vue-tsc 类型检查 |

## 快速开始

要求 Node `^22.18.0 || >=24.12.0`，包管理器为 pnpm。

```sh
pnpm install   # npm 源慢时加 --registry=https://registry.npmmirror.com
pnpm dev       # 开发服务器
```

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 开发服务器（热更新） |
| `pnpm build` | 类型检查 + 生产构建 |
| `pnpm build-only` | 只构建，不检查类型 |
| `pnpm type-check` | vue-tsc 类型检查 |
| `pnpm lint` | ESLint + oxlint 检查并修复 |
| `pnpm format` | oxfmt 格式化 `src/` |
| `pnpm test:unit` | Vitest 单元测试 |
| `pnpm test:e2e` | Playwright 端到端测试 |
| `pnpm models:build` | 抠图结果 → `public/models/` 的轮廓 JSON 与贴图 webp |
| `pnpm models:preview` | 预览所有商品贴图拼图 |
| `pnpm models:segment` | 调 macOS Vision 抠图（仅 macOS 14+） |
| `pnpm models:debug` / `models:zoom` | 调试抠图掩膜、量坐标 |
| `node scripts/shot.ts <目录>` | Playwright 截图 + 交互检查（对 `pnpm dev` 的端口跑） |
| `node scripts/perf.ts <端口> <输出.json>` | 量加载耗时、绘制次数、三角形数等（见下） |

## 项目结构

| 路径 | 作用 |
| --- | --- |
| `src/data/products.ts` | **唯一数据源**：商品信息 + 抠图参数，页面和建图脚本都读它 |
| `src/three/` | 3D 核心：轮廓 → 几何体（`charmGeometry/charmModel`）、五金件实例化（`hardware`）、挂架布局（`railLayout`）、材质（`materials`）、自适应分辨率（`adaptive`）、场景与手势（`useShowcase`） |
| `src/views/ShowcaseView.vue` | 展示页 |
| `src/components/` | 底部信息卡（`ProductSheet`）、照片轮播（`ProductGallery`）、降级图片网格（`ProductGrid`） |
| `assets-src/products/<系列>/` | 商品原图与 Vision 抠图结果（`seg/`） |
| `scripts/` | 建模流水线与调试脚本（`segment.swift`、`build-models.ts`、`lib/`、`shot.ts`、`perf.ts` 等） |
| `public/models/`、`public/photos/` | 构建产物：3D 轮廓 + 贴图、信息卡实物图 |
| `docs/开发流程.md` | **详细工作流程**：新增商品、调抠图、改效果、量性能、踩坑记录 |
| `e2e/` | Playwright 端到端测试 |

## 常见任务

### 新增一款商品

1. 原图放入 `assets-src/products/<系列>/`；
2. `pnpm models:segment <原图> <seg目录>` 抠图；
3. 在 `src/data/products.ts` 登记商品（`widthCm` 必填，决定 3D 大小与挂架位置；`hang` 为悬挂点像素坐标）；
4. `pnpm models:build` 重新生成模型，`pnpm models:preview` 检查贴图；
5. `node scripts/shot.ts <目录>` 截图核对。

抠图不干净、坐标怎么定，见 `docs/开发流程.md` 的「调抠图」一节。

### 改页面或 3D 效果

改完后三项检查必须全过：

```sh
pnpm type-check
pnpm lint
pnpm test:unit --run
```

再用 `node scripts/shot.ts <目录>` 做交互检查（信息卡开合、拖动、轮播事件隔离），并亲眼看截图。

### 量性能

本机 Chrome 是软件渲染，帧率数字不代表手机；可信的是绘制次数、三角形数、贴图数、加载耗时、传输字节（用 `node scripts/perf.ts` 对比改动前后的 JSON）。真机帧率看 `#debug` 浮层。

## 调试入口

| 网址后缀 | 作用 |
| --- | --- |
| `#debug` | 显示性能浮层（fps、掉帧、分辨率档位），正式构建也可用 |
| `#fixed` | 关闭自适应分辨率和火光跳动，截图对比用 |
| `#lighting=<档位>` | 指定灯光档位：`fireplace`（壁炉，默认）、`lights`（彩灯）、`moonlit`（月光）、`morning-snow`（晨雪）；不带时用上次在页面上选的 |

灯光档位的数值在 `src/three/lighting.ts`，页面背景配色在 `src/assets/main.css` 的 `[data-lighting]`，改哪个档就改这两处。

## 性能约定

首次加载 ≤ 2 MB、单款模型 ≤ 100 KB / ≤ 3000 三角形、像素比上限 2；皮革颗粒贴图全局共用，五金件用 `InstancedMesh`（合计只画 5 次），着色器提前编译，帧率持续偏低时自适应降分辨率。已做过的优化清单见 `docs/开发流程.md` 第六节，**不要改回去**。

## 更多文档

- [docs/开发流程.md](docs/开发流程.md)：从一张商品截图到手机端 3D 橱窗的完整流程，含新增商品步骤、抠图调参手册、性能测量方法与踩坑记录。
- [Vite 配置参考](https://vite.dev/config/)
