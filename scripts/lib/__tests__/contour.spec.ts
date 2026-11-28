import { describe, expect, it } from 'vitest'
import { simplifyRing, traceContours, type Point } from '../contour.ts'

function fillRect(mask: Uint8Array, width: number, x0: number, y0: number, w: number, h: number, value = 1) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) mask[y * width + x] = value
  }
}

function polygonArea(ring: Point[]): number {
  let area = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1]
  }
  return area / 2
}

describe('simplifyRing', () => {
  it('去掉落在直线上的中间点，保留拐点', () => {
    const ring: Point[] = [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [3, 1],
      [3, 2],
      [2, 2],
      [1, 2],
      [0, 2],
      [0, 1],
    ]
    const simplified = simplifyRing(ring, 0.1)
    expect(simplified).toEqual([
      [0, 0],
      [3, 0],
      [3, 2],
      [0, 2],
      [0, 1],
    ])
  })

  it('容差很小时不改变曲线', () => {
    const ring: Point[] = [
      [0, 0],
      [1, 0],
      [1, 1],
    ]
    expect(simplifyRing(ring, 0.001)).toEqual(ring)
  })

  it('点数不超过 4 的环原样返回', () => {
    const ring: Point[] = [
      [0, 0],
      [1, 0],
      [1, 1],
    ]
    expect(simplifyRing(ring, 100)).toEqual(ring)
  })
})

describe('traceContours', () => {
  it('矩形掩膜得到一个外轮廓，面积接近矩形面积', () => {
    const width = 20
    const height = 20
    const mask = new Uint8Array(width * height)
    fillRect(mask, width, 4, 5, 10, 8)

    const polygons = traceContours(mask, width, height, 0.1)
    expect(polygons).toHaveLength(1)
    expect(polygons[0]!.holes).toEqual([])
    // 等值线经过像素中心，所以面积比 10 × 8 小一圈
    expect(Math.abs(polygonArea(polygons[0]!.outer))).toBeGreaterThan(60)
    expect(Math.abs(polygonArea(polygons[0]!.outer))).toBeLessThan(80)
  })

  it('掩膜内部的洞被识别为 hole', () => {
    const width = 20
    const height = 20
    const mask = new Uint8Array(width * height)
    fillRect(mask, width, 2, 2, 16, 16)
    fillRect(mask, width, 8, 8, 4, 4, 0)

    const polygons = traceContours(mask, width, height, 0.1)
    expect(polygons).toHaveLength(1)
    expect(polygons[0]!.holes).toHaveLength(1)
    expect(Math.abs(polygonArea(polygons[0]!.holes[0]!))).toBeGreaterThan(4)
  })

  it('两块互不相连的掩膜得到两个轮廓', () => {
    const width = 30
    const height = 20
    const mask = new Uint8Array(width * height)
    fillRect(mask, width, 2, 2, 8, 8)
    fillRect(mask, width, 18, 8, 8, 8)

    expect(traceContours(mask, width, height, 0.1)).toHaveLength(2)
  })

  it('空掩膜没有轮廓', () => {
    expect(traceContours(new Uint8Array(100), 10, 10)).toEqual([])
  })
})
