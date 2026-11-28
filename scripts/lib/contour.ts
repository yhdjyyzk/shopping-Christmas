// 从二值掩膜提取轮廓：等值线追踪（d3-contour）+ 拉默-道格拉斯-普克简化。
import type { ContourMultiPolygon } from 'd3-contour'
import { contours } from 'd3-contour'

export type Point = [number, number]

export interface TracedPolygon {
  /** 外轮廓 */
  outer: Point[]
  /** 内部的洞 */
  holes: Point[][]
}

function ringArea(ring: Point[]): number {
  let area = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
  }
  return area / 2
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(point[0] - start[0], point[1] - start[1])
  const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSq))
  return Math.hypot(point[0] - (start[0] + t * dx), point[1] - (start[1] + t * dy))
}

/**
 * 拉默-道格拉斯-普克算法：去掉曲线上偏离折线小于 tolerance 的点。
 * 首尾两点始终保留。
 */
export function simplifyRing(ring: Point[], tolerance: number): Point[] {
  if (ring.length <= 4) return ring

  const keep = new Uint8Array(ring.length)
  keep[0] = 1
  keep[ring.length - 1] = 1

  const stack: [number, number][] = [[0, ring.length - 1]]
  while (stack.length > 0) {
    const [start, end] = stack.pop()!
    let maxDistance = 0
    let split = -1
    for (let i = start + 1; i < end; i++) {
      const distance = distanceToSegment(ring[i]!, ring[start]!, ring[end]!)
      if (distance > maxDistance) {
        maxDistance = distance
        split = i
      }
    }
    if (split >= 0 && maxDistance > tolerance) {
      keep[split] = 1
      stack.push([start, split], [split, end])
    }
  }

  return ring.filter((_, index) => keep[index])
}

function toRing(coordinates: number[][]): Point[] {
  const ring = coordinates.map(([x, y]) => [x!, y!] as Point)
  // d3-contour 的环是闭合的（首尾重复），去掉最后一个点
  const first = ring[0]
  const last = ring[ring.length - 1]
  if (ring.length > 1 && first![0] === last![0] && first![1] === last![1]) ring.pop()
  return ring
}

function fromMultiPolygon(multiPolygon: ContourMultiPolygon): TracedPolygon[] {
  return multiPolygon.coordinates.map((rings) => {
    // 不依赖库的环顺序约定：面积最大的是外轮廓，其余是洞
    let outer: Point[] = []
    let largest = 0
    const holes: Point[][] = []
    for (const ring of rings.map(toRing)) {
      const area = Math.abs(ringArea(ring))
      if (area > largest) {
        if (outer.length > 0) holes.push(outer)
        outer = ring
        largest = area
      } else {
        holes.push(ring)
      }
    }
    return { outer, holes }
  })
}

/** 提取掩膜中主体（值 ≥ threshold）的轮廓，坐标为裁剪图内的像素坐标 */
export function traceContours(mask: Uint8Array, width: number, height: number, tolerance = 1): TracedPolygon[] {
  const values = new Float64Array(mask)
  const [contour] = contours().size([width, height]).thresholds([0.5]).smooth(true)(values)
  if (!contour) return []

  return fromMultiPolygon(contour)
    .map((polygon) => ({
      outer: simplifyRing(polygon.outer, tolerance),
      holes: polygon.holes.map((hole) => simplifyRing(hole, tolerance)),
    }))
    .filter((polygon) => polygon.outer.length >= 3)
}
