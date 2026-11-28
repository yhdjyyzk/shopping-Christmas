import { describe, expect, it } from 'vitest'
import {
  buildBodyMask,
  maskBoundingBox,
  matchesColorRule,
  pointInPolygon,
  regionContains,
} from '../maskOps.ts'

const RED: [number, number, number] = [220, 40, 50]
const GREEN: [number, number, number] = [10, 110, 70]
const CREAM: [number, number, number] = [250, 230, 210]

function makeImage(
  width: number,
  height: number,
  paint: (x: number, y: number) => { rgb: [number, number, number]; alpha: number },
) {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const { rgb, alpha } = paint(x, y)
      rgba.set([...rgb, alpha], (y * width + x) * 4)
    }
  }
  return rgba
}

const opaque =
  (rgb: [number, number, number] = CREAM) =>
  () => ({ rgb, alpha: 255 })

const square = (x: number, y: number, size: number): [number, number][] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
]

describe('pointInPolygon', () => {
  it('判断点是否在多边形内（含边界附近的常规情况）', () => {
    const polygon = square(0, 0, 4)
    expect(pointInPolygon(2, 2, polygon)).toBe(true)
    expect(pointInPolygon(5, 2, polygon)).toBe(false)
    expect(pointInPolygon(-1, -1, polygon)).toBe(false)
  })
})

describe('regionContains', () => {
  const ring = { cx: 5, cy: 5, outer: 4, inner: 2 }

  it('圆环只包含内外半径之间的像素', () => {
    expect(regionContains({ ring }, 5, 5)).toBe(false)
    expect(regionContains({ ring }, 8, 5)).toBe(true)
    expect(regionContains({ ring }, 2, 5)).toBe(true)
    expect(regionContains({ ring }, 10, 5)).toBe(false)
  })
})

describe('matchesColorRule', () => {
  it('red 只匹配红色', () => {
    expect(matchesColorRule(...RED, 'red')).toBe(true)
    expect(matchesColorRule(...GREEN, 'red')).toBe(false)
    expect(matchesColorRule(...CREAM, 'red')).toBe(false)
  })

  it('green 只匹配绿色', () => {
    expect(matchesColorRule(...GREEN, 'green')).toBe(true)
    expect(matchesColorRule(...RED, 'green')).toBe(false)
    expect(matchesColorRule(...CREAM, 'green')).toBe(false)
  })

  it('dark 匹配黑色金属，不匹配棕色鹿角和高光', () => {
    expect(matchesColorRule(10, 10, 14, 'dark')).toBe(true)
    expect(matchesColorRule(70, 52, 40, 'dark')).toBe(false)
    expect(matchesColorRule(200, 200, 200, 'dark')).toBe(false)
  })
})

describe('buildBodyMask', () => {
  it('以抠图的透明通道作为初始掩膜', () => {
    const width = 6
    const height = 4
    const rgba = makeImage(width, height, (x) => ({ rgb: GREEN, alpha: x < 3 ? 255 : 0 }))
    const { mask } = buildBodyMask({ width, height, rgba })
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 3, height: 4 })
  })

  it('keep 多边形只保留多边形内的部分', () => {
    const width = 8
    const height = 6
    const { mask } = buildBodyMask({ width, height, rgba: makeImage(width, height, opaque()), keep: square(0, 0, 4) })
    // 多边形只覆盖上半部分，所以高度变为 4
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 4, height: 4 })
  })

  it('exclude 区域不填颜色时整块排除', () => {
    const width = 6
    const height = 4
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, opaque()),
      exclude: [{ region: { polygon: [[0, 0], [3, 0], [3, 4], [0, 4]] } }],
    })
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 3, y: 0, width: 3, height: 4 })
  })

  it('exclude 区域填写颜色时只排除该颜色', () => {
    const width = 8
    const height = 4
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, (x) => opaque(x < 4 ? RED : GREEN)()),
      exclude: [{ region: { polygon: square(0, 0, 8) }, color: 'green' }],
    })
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 4, height: 4 })
  })

  it('exclude 区域填写 thin 时，抹掉按颜色排除后残留的细线，保留粗的部分', () => {
    const width = 12
    const height = 8
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, (x, y) => {
        const block = x < 5 && y < 5
        const line = y === 2 && x >= 5
        return opaque(block || line ? RED : GREEN)()
      }),
      exclude: [{ region: { polygon: [[0, 0], [12, 0], [12, 8], [0, 8]] }, color: 'green', thin: 2 }],
    })
    // 5×5 的红色块完好保留
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) expect(mask[y * width + x]).toBe(1)
    }
    // 1 像素宽的红线被抹掉（紧贴红块处允许留下不超过 2 像素的残根）
    for (let x = 8; x < width; x++) expect(mask[2 * width + x]).toBe(0)
  })

  it('排除先于找回：整块排除后再按颜色找回，等于区域内只保留该颜色', () => {
    const width = 8
    const height = 6
    // 左半红、右半绿，全部不透明
    const band = { polygon: square(2, 0, 6) }
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, (x) => opaque(x < 4 ? RED : GREEN)()),
      exclude: [{ region: band }],
      restore: [{ region: band, color: 'red' }],
    })
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 4, height: 6 })
  })

  it('找回的部分即使与主体不相连也不会被当成碎片删掉', () => {
    const width = 8
    const height = 8
    // 左上 4×4 的主体，右下角一块被整块排除后按颜色找回的小块（中间隔着一圈透明）
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, (x, y) => {
        const body = x < 4 && y < 4
        const part = x >= 5 && y >= 5
        return opaque(body || part ? RED : CREAM)(part || body ? 255 : 0)
      }),
      exclude: [{ region: { polygon: square(5, 5, 3) } }],
      restore: [{ region: { polygon: square(5, 5, 3) }, color: 'red' }],
    })
    expect(mask[6 * width + 6]).toBe(1)
    expect(mask[1 * width + 1]).toBe(1)
  })

  it('{ not } 规则取反：除该颜色以外都算匹配', () => {
    expect(matchesColorRule(220, 40, 50, { not: 'green' })).toBe(true)
    expect(matchesColorRule(10, 110, 70, { not: 'green' })).toBe(false)
  })

  it('skin 匹配米色背景和阴影，不匹配红色、深色描边和绿色', () => {
    expect(matchesColorRule(246, 210, 201, 'skin')).toBe(true)
    expect(matchesColorRule(197, 150, 115, 'skin')).toBe(true)
    expect(matchesColorRule(120, 85, 65, 'skin')).toBe(true)
    expect(matchesColorRule(230, 150, 150, 'skin')).toBe(true)
    expect(matchesColorRule(235, 31, 23, 'skin')).toBe(false)
    expect(matchesColorRule(110, 8, 4, 'skin')).toBe(false)
    expect(matchesColorRule(30, 25, 22, 'skin')).toBe(false)
    expect(matchesColorRule(9, 69, 45, 'skin')).toBe(false)
  })

  it('brown 匹配棕色皮革及其描边，不匹配黑色钥匙圈、白色和米色背景', () => {
    expect(matchesColorRule(80, 50, 35, 'brown')).toBe(true)
    expect(matchesColorRule(50, 35, 25, 'brown')).toBe(true)
    expect(matchesColorRule(20, 20, 20, 'brown')).toBe(false)
    expect(matchesColorRule(250, 250, 250, 'brown')).toBe(false)
    expect(matchesColorRule(246, 210, 201, 'brown')).toBe(false)
  })

  it('light 匹配白色毛绒和它发灰的毛边，不匹配棕色包身、包的阴影和红色', () => {
    expect(matchesColorRule(243, 238, 230, 'light')).toBe(true)
    expect(matchesColorRule(162, 150, 146, 'light')).toBe(true)
    expect(matchesColorRule(80, 50, 35, 'light')).toBe(false)
    expect(matchesColorRule(120, 100, 90, 'light')).toBe(false)
    expect(matchesColorRule(220, 40, 50, 'light')).toBe(false)
  })

  it('pink 匹配冷粉色的针织挂绳，不匹配绳子发暗的边、玫瑰金五金和米色背景', () => {
    expect(matchesColorRule(214, 140, 142, 'pink')).toBe(true)
    expect(matchesColorRule(190, 120, 121, 'pink')).toBe(true)
    expect(matchesColorRule(140, 60, 62, 'pink')).toBe(false)
    expect(matchesColorRule(200, 150, 135, 'pink')).toBe(false)
    expect(matchesColorRule(237, 215, 196, 'pink')).toBe(false)
  })

  it('restore 带颜色规则的 inpaint：只给符合规则的像素标记补色', () => {
    const width = 6
    const height = 4
    // 中间一列白色（模拟钥匙圈），其余红色；中间一列的透明度为 0（抠图没算进去）
    const rgba = makeImage(width, height, (x) => {
      const ring = x === 3
      return opaque(ring ? [250, 250, 250] : RED)(ring ? 0 : 255)
    })
    const { mask, inpaint } = buildBodyMask({
      width,
      height,
      rgba,
      restore: [{ region: { polygon: square(2, 0, 2) }, inpaint: { not: 'red' } }],
    })
    expect(mask[1 * width + 3]).toBe(1)
    expect(inpaint?.[1 * width + 3]).toBe(1)
    // 红色像素被找回但不补色
    expect(mask[1 * width + 2]).toBe(1)
    expect(inpaint?.[1 * width + 2] ?? 0).toBe(0)
  })

  it('restore 按颜色找回透明度为 0 的像素', () => {
    const width = 6
    const height = 4
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, (x) => ({ rgb: RED, alpha: x < 3 ? 255 : 0 })),
      restore: [{ region: { polygon: square(3, 0, 3) }, color: 'red' }],
    })
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 6, height: 4 })
  })

  it('restore 不会找回颜色不符的像素', () => {
    const width = 6
    const height = 4
    const rgba = makeImage(width, height, (x) => ({ rgb: RED, alpha: x < 3 ? 255 : 0 }))
    const { mask } = buildBodyMask({
      width,
      height,
      rgba,
      restore: [{ region: { polygon: square(3, 0, 3) }, color: 'green' }],
    })
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 3, height: 4 })
  })

  it('restore 标出找回的像素，没找回任何像素时不出这份标记', () => {
    const width = 6
    const height = 4
    // 左半不透明、右半透明度为 0（抠图丢掉的白胡子）
    const rgba = makeImage(width, height, (x) => ({ rgb: RED, alpha: x < 3 ? 255 : 0 }))
    const { mask, restored } = buildBodyMask({
      width,
      height,
      rgba,
      restore: [{ region: { polygon: square(3, 0, 3) } }],
    })
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 6, height: 4 })
    // 区域覆盖第 3–5 列、第 0–2 行
    expect(Array.from(restored ?? []).join('')).toBe('000111000111000111000000')
    expect(buildBodyMask({ width, height, rgba }).restored).toBeUndefined()
  })

  it('去掉与主体不相连的小碎片', () => {
    const width = 12
    const height = 8
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, (x, y) => ({
        rgb: GREEN,
        alpha: (x < 5 && y < 5) || (x === 11 && y === 7) ? 255 : 0,
      })),
    })
    // 大块 5×5 保留，右下角孤立的一个像素被去掉
    expect(mask[7 * width + 11]).toBe(0)
    expect(maskBoundingBox(mask, width, height)).toEqual({ x: 0, y: 0, width: 5, height: 5 })
  })

  it('填掉主体内部的小洞，但不填碰到边缘的缺口', () => {
    const width = 8
    const height = 6
    const { mask } = buildBodyMask({
      width,
      height,
      rgba: makeImage(width, height, (x, y) => {
        const hole = x === 4 && y === 3
        const notch = x === 0 && y === 3
        return { rgb: GREEN, alpha: hole || notch ? 0 : 255 }
      }),
    })
    expect(mask[3 * width + 4]).toBe(1)
    expect(mask[3 * width + 0]).toBe(0)
  })
})
