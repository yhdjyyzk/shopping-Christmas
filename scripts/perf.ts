// 用 Playwright 模拟手机，量 3D 橱窗的加载和帧率，优化前后各跑一次做对比。
// 用法: node scripts/perf.ts [端口=4180] [输出 json]
// 需要先 `pnpm build-only` 再 `pnpm preview --host --port 4180`（量的是正式构建）。
// 注意：本机 Chrome 用软件渲染（SwiftShader），帧率只反映 CPU 侧的开销，真机数字以 #debug 浮层为准。
import { chromium, devices, type BrowserContext, type Page } from '@playwright/test'

const [port = '4180', outFile] = process.argv.slice(2)

interface ShowcaseStats {
  fps: number
  jank: number
  renderMs: number
  loadMs: number | null
  assetsMs: number | null
  compileMs: number | null
  setupMs: number | null
  buildMs: number | null
  calls: number
  triangles: number
  programs: number
  textures: number
  pixelRatio: number
  width: number
  height: number
}

interface Result {
  name: string
  /** 页面所有请求的传输字节数 */
  transferBytes: number
  /** 按资源类型分的传输字节数 */
  byType: Record<string, number>
  loadMs: number | null
  /** 挂件出现后稳定 3 秒再取统计 */
  stats: ShowcaseStats
  /** 聚焦到圣诞树后的统计 */
  focusStats: ShowcaseStats
  /** 自适应分辨率：从开始到降档用了几秒，降到多少；没触发为 null */
  adapted: { seconds: number; ratio: number } | null
}

/** 一档模拟环境：CPU 倍速 + 下载速度 (bps) + 往返延迟 (ms) */
const profiles: { name: string; cpu: number; down: number; latency: number }[] = [
  { name: '不限速', cpu: 1, down: -1, latency: 0 },
  { name: '中端手机 4G', cpu: 4, down: 1.6 * 1024 * 1024, latency: 150 },
]

const readStats = (page: Page): Promise<ShowcaseStats> =>
  page.evaluate(() => (window as unknown as { __showcase: { stats(): ShowcaseStats } }).__showcase.stats())

/** 等统计窗口填满（STAT_WINDOW 帧），再取稳定值 */
async function settled(page: Page): Promise<ShowcaseStats> {
  // 连续两次读数一致说明窗口已经稳定
  let previous = await readStats(page)
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500)
    const next = await readStats(page)
    if (next.fps > 0 && Math.abs(next.fps - previous.fps) < 0.3) return next
    previous = next
  }
  return previous
}

async function run(context: BrowserContext, profile: { name: string; cpu: number; down: number; latency: number }): Promise<Result> {
  const page = await context.newPage()
  // 网络和 CPU 限速都挂在页面的 CDP 会话上
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  if (profile.down > 0) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      downloadThroughput: profile.down,
      uploadThroughput: 750 * 1024,
      latency: profile.latency,
    })
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu })
  const transferBytes: Record<string, number> = {}
  // 传输体积：优先用响应头里的 content-length（压缩后的大小），没有就取正文长度
  page.on('response', async (response) => {
    const header = await response.headerValue('content-length')
    const size = header ? Number(header) : (await response.body().catch(() => null))?.length ?? 0
    const type = response.request().resourceType()
    transferBytes[type] = (transferBytes[type] ?? 0) + size
  })
  await page.goto(`http://localhost:${port}/#debug`, { wait: 'commit' })
  await page.getByText('布展中').waitFor({ state: 'detached', timeout: 120000 })
  await page.waitForTimeout(2500)
  const stats = await settled(page)
  await page.evaluate(() => (window as unknown as { __showcase: { focus(id: string): void } }).__showcase.focus('christmas-tree'))
  await page.waitForTimeout(2500)
  const focusStats = await settled(page)
  // 本机是软件渲染，帧率远低于阈值，正好用来验证自适应分辨率会降档
  const started = Date.now()
  let adapted: Result['adapted'] = null
  for (let i = 0; i < 120 && !adapted; i++) {
    await page.waitForTimeout(500)
    const ratio = (await readStats(page)).pixelRatio
    if (ratio < stats.pixelRatio) adapted = { seconds: (Date.now() - started) / 1000, ratio }
  }
  const total = Object.values(transferBytes).reduce((sum, value) => sum + value, 0)
  await page.close()
  return { name: profile.name, transferBytes: total, byType: transferBytes, loadMs: stats.loadMs, stats, focusStats, adapted }
}

const browser = await chromium.launch({
  channel: (process.env.PLAYWRIGHT_CHANNEL ?? 'chrome') as 'chrome' | undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

const results: Result[] = []
for (const profile of profiles) {
  const context = await browser.newContext({ ...devices['iPhone 14'], hasTouch: true })
  results.push(await run(context, profile))
  await context.close()
}

console.log(JSON.stringify(results, null, 2))
if (outFile) {
  const fs = await import('node:fs/promises')
  await fs.writeFile(outFile, JSON.stringify(results, null, 2))
}
await browser.close()
