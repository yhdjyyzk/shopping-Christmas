# 踩过的坑（按类别）

每条是「现象 → 处理」，后面注明来自哪个项目，方便对照。具体命令、版本号属于那个项目，换项目时按类别套用，不要照抄数值。

## 一、依赖与进程

| 现象 | 处理 | 来源 |
| --- | --- | --- |
| 默认 npm 源很慢，装依赖卡住 | 换镜像源：`--registry=https://registry.npmmirror.com` | shopping-Christmas |
| 包管理器进程被误杀，锁文件坏掉 | 别动别的包管理器进程；锁文件被改坏就重新 `pnpm install` | shopping-Christmas |
| lint 打印「找不到某个 lint 配置文件」 | 先确认该文件是否本来就不在仓库里；是的话属无害警告，**不要为此新建** | shopping-Christmas（`.oxlintrc.json`） |

## 二、浏览器自动化

| 现象 | 处理 | 来源 |
| --- | --- | --- |
| Playwright 浏览器从没下载过 | 脚本用本机 Chrome：`channel: 'chrome'`，留一个环境变量（如 `PLAYWRIGHT_CHANNEL`）可覆盖；`test:e2e` 要先下载浏览器才能跑 | shopping-Christmas |
| Playwright 没有响应体的 `sizes()` | 用 `content-length` 头，或 `response.body()` 的长度 | shopping-Christmas |
| `vite preview` 不压缩 | 传输字节数是未压缩的；gzip 后的数要另算（构建日志里有） | shopping-Christmas |
| 依赖开发环境钩子（`window.__xxx`）的脚本对着正式版跑报 undefined | 钩子只在 dev 有；脚本只对 `pnpm dev` 的端口跑，正式版另行验证 | shopping-Christmas |

## 三、测试写法

| 现象 | 处理 | 来源 |
| --- | --- | --- |
| 懒加载（动态 import）的组件挂载后没有内容 | 动态加载 `.vue` 要真实的异步转换，`flushPromises` 不够；用 `vi.waitFor` 等到目标元素出现 | shopping-Christmas |
| ESLint 禁止在循环或条件里写 `expect` | 用辅助函数喂入多个数据，在外面断言 | shopping-Christmas |
| `oxlint --fix` 把 `[...x.slice()]` 改写成 `x.slice()` | 测试里需要副本时用 `Array.from` | shopping-Christmas |
| 本机 Chrome 是软件渲染，fps 数字很低 | 正常现象，不是代码问题；按 `performance.md` 看客观指标 | shopping-Christmas |

## 四、脚本运行

| 现象 | 处理 | 来源 |
| --- | --- | --- |
| Node 直接执行 `.ts` 脚本，import 报错 | 导入要写 `.ts` 后缀；非 async 回调里不能写 `await` | shopping-Christmas |
| 同一个临时路径读图返回缓存的旧图 | 换一个文件名 | shopping-Christmas |
| 调试命令的四联图被等比缩小过 | 只能用来核对，不能从图上反算坐标；坐标用临时脚本打印像素来定 | shopping-Christmas |

## 五、依赖版本

| 现象 | 处理 | 来源 |
| --- | --- | --- |
| 用了某个 three.js API 报不存在 | 版本固定时小版本也会删 API（如 r187 移除 `PCFSoftShadowMap`，只能用 `PCFShadowMap`）；用 API 前查当前版本文档（ctx7） | shopping-Christmas |

## 六、验证思路

| 现象 | 处理 | 来源 |
| --- | --- | --- |
| 想用「操作前后画布截图是否一致」判断有没有误触 | 行不通：场景里有持续动画（摆动、镜头飞行）；改为统计操作期间传到画布的指针事件数 | shopping-Christmas |
| 开发模式下 Vue devtools 按钮挡住页面元素 | 只在开发环境出现，正式版没有；截图核对时避开或用正式构建 | shopping-Christmas |

## 七、抠图相关

见 `cutout-pipeline.md` 的「调抠图」一节。最常犯的三个：

1. 「排除」区域切进主体，轮廓被削掉一块。
2. 「找回」多边形没贴紧主体，边缘发虚。
3. 「补色」区域里有暗像素，暗色被带进补色区。
