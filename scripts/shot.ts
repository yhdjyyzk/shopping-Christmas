// 用 Playwright 在手机视口下给 3D 橱窗截图，检查实际效果。
// 用法: node scripts/shot.ts <输出目录> [端口=5179]
import { chromium, devices, type Page } from '@playwright/test'
import path from 'node:path'

const [outputDir = 'node_modules/.tmp', port = '5179'] = process.argv.slice(2)
const out = (name: string): string => path.join(outputDir, `shot_${name}.jpg`)

// 开发环境下页面暴露的钩子（见 ShowcaseView.vue）；函数要在页面内部调用，不能序列化带出来
interface ShowcaseHook {
  focus(id: string): void
  screenPoint(id: string): { x: number; y: number } | null
}

// 其余三档灯光（默认的壁炉档在第一张截图里），见 src/three/lighting.ts
const LIGHTINGS = ['lights', 'moonlit', 'morning-snow'] as const

const focusBy = (page: Page, id: string): Promise<void> =>
  page.evaluate((id) => (window as unknown as { __showcase: ShowcaseHook }).__showcase.focus(id), id)
const screenPoint = (page: Page, id: string): Promise<{ x: number; y: number } | null> =>
  page.evaluate((id) => (window as unknown as { __showcase: ShowcaseHook }).__showcase.screenPoint(id), id)

const canvasOf = (page: Page) => page.locator('canvas').first()
// 记录画布收到的指针事件，用来确认点页面上的控件不会穿透到画布
const trackCanvasEvents = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const state: { canvasEvents: number[] } = { canvasEvents: [] }
    ;(window as unknown as typeof state).canvasEvents = state.canvasEvents
    const target = document.querySelector('canvas')!
    for (const type of ['pointerdown', 'pointermove', 'mousedown', 'mousemove', 'touchstart', 'touchmove']) {
      target.addEventListener(type, () => state.canvasEvents.push(1))
    }
  })
const canvasEventCount = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { canvasEvents: number[] }).canvasEvents.length)
const lightingOf = (page: Page): Promise<string | null> => page.locator('main').getAttribute('data-lighting')

const browser = await chromium.launch({
  channel: (process.env.PLAYWRIGHT_CHANNEL ?? 'chrome') as 'chrome' | undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const logs: string[] = []
const report: Record<string, unknown> = {}

// lighting：网址里用 #lighting= 直接指定灯光档位；不带就是默认的壁炉档
async function open(viewport: { width: number; height: number }, mobile: boolean, lighting?: string): Promise<Page> {
  const context = await browser.newContext(mobile ? { ...devices['iPhone 14'], hasTouch: true } : { viewport })
  const page = await context.newPage()
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') logs.push(`[${message.type()}] ${message.text()}`)
  })
  page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`))
  await page.goto(`http://localhost:${port}/#fixed${lighting ? `#lighting=${lighting}` : ''}`, { wait: 'networkidle' })
  await page.getByText('布展中').waitFor({ state: 'detached', timeout: 60000 }).catch(() => logs.push('[shot] 加载提示一直没消失'))
  await page.waitForTimeout(1200)
  return page
}

// ---------- 手机竖屏 ----------
const phone = await open({ width: 390, height: 664 }, true)
await phone.screenshot({ path: out('1_phone_default'), type: 'jpeg', quality: 80 })

// 真实的手指轻点：点在圣诞树挂件主体的中心
const point = await screenPoint(phone, 'christmas-tree')
report.treePoint = point
if (point) await phone.touchscreen.tap(point.x, point.y)
await phone.waitForTimeout(1600)
report.sheetAfterTap = await phone.locator('.sheet').count()
// 信息卡打开时，灯光切换按钮淡出让位
report.lightingHiddenWhenFocused = await phone.locator('.lighting--hidden').count()
await phone.screenshot({ path: out('2_phone_tap_tree'), type: 'jpeg', quality: 80 })

// 信息卡里的多图切换：在照片上向左滑，应该切到第二张，信息卡不会关，事件不会传到画布上
report.gallerySlides = await phone.locator('.sheet .swiper-slide').count()
if (report.gallerySlides > 1) {
  await trackCanvasEvents(phone)
  const box = await phone.locator('.sheet .swiper').boundingBox()
  const from = { x: box.x + box.width * 0.8, y: box.y + box.height / 2 }
  const to = { x: box.x + box.width * 0.2, y: from.y }
  await phone.mouse.move(from.x, from.y)
  await phone.mouse.down()
  await phone.mouse.move(to.x, to.y, { steps: 8 })
  await phone.mouse.up()
  await phone.waitForTimeout(800)
  report.galleryActiveAfterSwipe = await phone
    .locator('.sheet .swiper-slide-active img')
    .getAttribute('src')
  report.sheetAfterSwipe = await phone.locator('.sheet').count()
  report.canvasEventsDuringSwipe = await canvasEventCount(phone)
  await phone.screenshot({ path: out('2b_phone_gallery_second'), type: 'jpeg', quality: 80 })
}

// 轻点驯鹿
await focusBy(phone, 'christmas-reindeer')
await phone.waitForTimeout(1600)
await phone.screenshot({ path: out('3_phone_focus_reindeer'), type: 'jpeg', quality: 80 })

// 点信息卡的关闭按钮回到全景
await phone.locator('.sheet__close').click()
await phone.waitForTimeout(1600)
report.sheetAfterClose = await phone.locator('.sheet').count()
await phone.screenshot({ path: out('4_phone_unfocus'), type: 'jpeg', quality: 80 })

// 拖动：按下 → 移动 → 松开，视角应该变化
const canvas = canvasOf(phone)
const before = await canvas.screenshot()
await phone.dispatchEvent('canvas', 'pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 195, clientY: 400 })
for (let step = 1; step <= 10; step++) {
  await phone.dispatchEvent('canvas', 'pointermove', { pointerId: 1, pointerType: 'touch', clientX: 195 - step * 20, clientY: 400 })
}
await phone.dispatchEvent('canvas', 'pointerup', { pointerId: 1, pointerType: 'touch', clientX: -5, clientY: 400 })
await phone.waitForTimeout(600)
const after = await canvas.screenshot()
report.dragChangedView = !before.equals(after)
report.sheetAfterDrag = await phone.locator('.sheet').count()
await phone.screenshot({ path: out('5_phone_drag'), type: 'jpeg', quality: 80 })

// ---------- 灯光档位 ----------
// 真实地点一下"彩灯"按钮：档位切换、等过渡走完，点击不会穿透到画布，也不会误开信息卡
await trackCanvasEvents(phone)
const lightingBefore = await lightingOf(phone)
await phone.getByRole('radio', { name: '彩灯' }).tap()
await phone.waitForTimeout(1000)
report.lighting = {
  before: lightingBefore,
  afterTap: await lightingOf(phone),
  activeOptions: await phone.locator('.lighting__option--active').allTextContents(),
  canvasEventsDuringTap: await canvasEventCount(phone),
  sheetAfterTap: await phone.locator('.sheet').count(),
}
await phone.screenshot({ path: out('5b_phone_lighting_tap'), type: 'jpeg', quality: 80 })

// 其余档位用网址直接打开，各截一张（壁炉档就是上面的 1_phone_default）
report.lightingPages = {}
for (const id of LIGHTINGS) {
  const page = await open({ width: 390, height: 664 }, true, id)
  report.lightingPages[id] = await lightingOf(page)
  await page.screenshot({ path: out(`7_phone_lighting_${id}`), type: 'jpeg', quality: 80 })
  await page.context().close()
}

// ---------- 桌面横屏 ----------
const desktop = await open({ width: 1280, height: 800 }, false)
await desktop.screenshot({ path: out('6_desktop_default'), type: 'jpeg', quality: 80 })
report.desktopFallback = await desktop.locator('.grid').count()

console.log(JSON.stringify({ ...report, logs: [...new Set(logs)] }, null, 2))
await browser.close()
