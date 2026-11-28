import { describe, expect, it } from 'vitest'
import { cleanEdges, cropChannel, cropPixels, dominantColor } from '../image.ts'

const RED: [number, number, number] = [220, 40, 50]
const BLUE: [number, number, number] = [40, 60, 220]

function makeImage(width: number, height: number, paint: (x: number, y: number) => [number, number, number] | null) {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = paint(x, y)
      rgba.set(rgb ? [...rgb, 255] : [0, 0, 0, 0], (y * width + x) * 4)
    }
  }
  return rgba
}

const pixel = (rgba: Uint8Array, width: number, x: number, y: number): number[] =>
  Array.from(rgba.slice((y * width + x) * 4, (y * width + x) * 4 + 4))

const opaque = (width: number, height: number) => new Uint8Array(width * height).fill(1)

describe('cropPixels / cropChannel', () => {
  it('按包围盒裁剪，保留原始像素', () => {
    const rgba = makeImage(4, 3, (x, y) => (x + y) % 2 ? RED : BLUE)
    const cropped = cropPixels(rgba, 4, 1, 0, 2, 2)
    expect(cropped).toHaveLength(16)
    // (1, 0)：1 + 0 为奇数 → 红色
    expect(Array.from(cropped.slice(0, 4))).toEqual([...RED, 255])
  })

  it('cropChannel 裁剪单通道数据', () => {
    const channel = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect([...cropChannel(channel, 3, 1, 1, 2, 1)]).toEqual([5, 6])
  })
})

describe('cleanEdges', () => {
  it('半透明边缘像素改用附近不透明像素的颜色', () => {
    const width = 8
    const height = 8
    // 左半红、右半蓝，中间一列是混了背景色的半透明绿色像素
    const rgba = makeImage(width, height, (x) => (x === 4 ? [60, 200, 60] : x < 4 ? RED : BLUE))
    const mask = opaque(width, height)
    const alpha = Uint8Array.from(rgba)
    for (let y = 0; y < height; y++) alpha[(y * width + 4) * 4 + 3] = 128
    cleanEdges(rgba, mask, width, height, alpha, undefined, undefined, 0)
    const [r, g, b] = pixel(rgba, width, 4, 4)
    // 红蓝各半，平均后不含绿色
    expect(g).toBeLessThan(80)
    expect(r).toBeGreaterThan(100)
    expect(b).toBeGreaterThan(100)
  })

  it('inpaint 标记的像素用周围可信像素的颜色补上，自己的颜色被丢弃', () => {
    const width = 9
    const height = 5
    // 全红，中间一列是白色（模拟压在上面的钥匙圈）
    const rgba = makeImage(width, height, (x) => (x === 4 ? [255, 255, 255] : RED))
    const mask = opaque(width, height)
    const alpha = Uint8Array.from(rgba)
    const inpaint = new Uint8Array(width * height)
    for (let y = 0; y < height; y++) inpaint[y * width + 4] = 1
    cleanEdges(rgba, mask, width, height, alpha, inpaint, undefined, 0)
    expect(pixel(rgba, width, 4, 2)).toEqual([...RED, 255])
  })

  it('trusted 标记的半透明像素保留原图的颜色（找回的胡子不拿周围颜色去补）', () => {
    const width = 8
    const height = 8
    // 左半红、右半蓝，中间一列是找回的绿色像素，抠图给它的透明度只有一半
    const rgba = makeImage(width, height, (x) => (x === 4 ? [60, 200, 60] : x < 4 ? RED : BLUE))
    const mask = opaque(width, height)
    const alpha = Uint8Array.from(rgba)
    const trusted = new Uint8Array(width * height)
    for (let y = 0; y < height; y++) {
      alpha[(y * width + 4) * 4 + 3] = 128
      trusted[y * width + 4] = 1
    }
    cleanEdges(rgba, mask, width, height, alpha, undefined, trusted, 0)
    expect(pixel(rgba, width, 4, 4)).toEqual([60, 200, 60, 255])
  })

  it('主体外的像素晕染上主体的颜色，透明通道跟随掩膜', () => {
    const width = 6
    const height = 4
    const rgba = makeImage(width, height, (x) => (x < 3 ? RED : null))
    const mask = new Uint8Array(width * height)
    for (let y = 0; y < height; y++) for (let x = 0; x < 3; x++) mask[y * width + x] = 1
    const alpha = Uint8Array.from(rgba)
    cleanEdges(rgba, mask, width, height, alpha, undefined, undefined, 6)
    // 右侧主体外的像素：透明，但颜色是红色（贴图缩小后边缘不发黑）
    expect(pixel(rgba, width, 5, 2)).toEqual([...RED, 0])
    expect(pixel(rgba, width, 0, 2)).toEqual([...RED, 255])
  })
})

describe('dominantColor', () => {
  it('返回主体中占比最大的颜色', () => {
    const width = 10
    const height = 1
    const rgba = makeImage(width, height, (x) => (x < 7 ? RED : BLUE))
    expect(dominantColor(rgba, opaque(width, height))).toBe('#dc2832')
  })

  it('没有主体像素时返回灰色', () => {
    const rgba = makeImage(2, 1, () => RED)
    expect(dominantColor(rgba, new Uint8Array(2))).toBe('#808080')
  })

  it('带纹理的颜色不会被一小块纯色压过：相邻的颜色档合并计票', () => {
    const width = 60
    const height = 1
    // 前 40 个像素是带颗粒的绿色（红色通道来回变化，落在很多颜色档里），后 20 个是纯白的胡子
    const rgba = makeImage(width, height, (x) => (x < 40 ? [20 + (x % 5) * 10, 110 + (x % 3) * 8, 70] : [250, 250, 250]))
    const color = dominantColor(rgba, opaque(width, height))
    const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16))
    expect(g).toBeGreaterThan(r + 30)
    expect(g).toBeGreaterThan(b + 20)
  })
})
