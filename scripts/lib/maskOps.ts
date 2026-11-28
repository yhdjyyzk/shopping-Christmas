// 建图脚本用的掩膜处理：把抠图结果修整成“商品主体”的轮廓。
// 纯函数，不依赖 sharp / three，方便单测。
import type { ColorName, ColorRule, ExcludeArea, Region, RestoreArea } from '../../src/data/products.ts'

/** 很小的碎片一律去掉、很小的洞一律填上（像素） */
const TINY_AREA = 64
/** 与主体不相连的部分，面积不到最大主体的这个比例时视为碎片 */
const MIN_PART_RATIO = 0.1

export interface MaskInput {
  width: number
  height: number
  /** 抠图的 RGBA 像素，行优先 */
  rgba: Uint8Array
  keep?: [number, number][]
  exclude?: ExcludeArea[]
  restore?: RestoreArea[]
}

export interface BoundingBox {
  x: number
  y: number
  width: number
  height: number
}

/** 射线法：判断点是否在多边形内（奇偶规则） */
export function pointInPolygon(x: number, y: number, polygon: readonly [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]![0]
    const yi = polygon[i]![1]
    const xj = polygon[j]![0]
    const yj = polygon[j]![1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** 像素 (x, y) 的中心是否落在区域内 */
export function regionContains(region: Region, x: number, y: number): boolean {
  const cx = x + 0.5
  const cy = y + 0.5
  if ('polygon' in region) return pointInPolygon(cx, cy, region.polygon)
  const dx = cx - region.ring.cx
  const dy = cy - region.ring.cy
  const distanceSq = dx * dx + dy * dy
  return distanceSq <= region.ring.outer ** 2 && distanceSq >= region.ring.inner ** 2
}

function matchesColorName(r: number, g: number, b: number, name: ColorName): boolean {
  switch (name) {
    case 'red':
      return r > 120 && r - g > 60 && r - b > 50
    case 'green':
      return g > 40 && g > r * 1.35 && g > b * 1.05
    case 'dark':
      return Math.max(r, g, b) < 85 && Math.max(r, g, b) - Math.min(r, g, b) < 18
    case 'white':
      return Math.min(r, g, b) > 200
    case 'skin':
      // 米色背景、皮具在背景上的投影；红色（r - g > 95）和深色描边（r - g < 15）不算
      return r > 100 && r - g > 15 && r - g < 95 && g - b > -5
    case 'brown':
      // 棕色皮革（鹿角）及其深色描边；黑色钥匙圈（r - b < 15）和白色不算
      return r > 35 && r < 200 && r - b > 15 && r >= g && g >= b - 4
    case 'light':
      // 浅色像素：白色毛绒（含边缘发灰的部分）算，透出来的棕色包身、包的阴影和红色不算
      return Math.min(r, g, b) > 140
    case 'pink':
      // 冷粉（针织挂绳）：蓝色不低于绿色。玫瑰金五金（g - b ≥ 9）、米色背景及其混色不算
      return g - b < 4 && r - g > 20 && r > 150
  }
}

export function matchesColorRule(r: number, g: number, b: number, rule: ColorRule): boolean {
  if (typeof rule !== 'string') return !matchesColorName(r, g, b, rule.not)
  return matchesColorName(r, g, b, rule)
}

/**
 * 遍历 mask 中值为 target 的连通区域（四连通）。
 * callback 返回 false 表示该区域应被翻转（1 → 0 或 0 → 1）。
 */
function eachComponent(
  mask: Uint8Array,
  width: number,
  height: number,
  target: 0 | 1,
  shouldFlip: (area: number, touchesBorder: boolean) => boolean,
): void {
  const visited = new Uint8Array(mask.length)
  const stack: number[] = []

  for (let start = 0; start < mask.length; start++) {
    if (visited[start] || mask[start] !== target) continue

    const pixels: number[] = []
    let touchesBorder = false
    stack.push(start)
    visited[start] = 1

    while (stack.length > 0) {
      const index = stack.pop()!
      pixels.push(index)
      const x = index % width
      const y = (index - x) / width
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesBorder = true

      const neighbours = [index - 1, index + 1, index - width, index + width]
      if (x === 0) neighbours[0] = -1
      if (x === width - 1) neighbours[1] = -1
      for (const next of neighbours) {
        if (next < 0 || next >= mask.length || visited[next] || mask[next] !== target) continue
        visited[next] = 1
        stack.push(next)
      }
    }

    if (shouldFlip(pixels.length, touchesBorder)) {
      const flipped = target === 1 ? 0 : 1
      for (const index of pixels) mask[index] = flipped
    }
  }
}

/** 最大主体连通区域的面积 */
function largestComponentArea(mask: Uint8Array, width: number, height: number): number {
  let largest = 0
  eachComponent(mask, width, height, 1, (area) => {
    largest = Math.max(largest, area)
    return false
  })
  return largest
}

/** 区域的包围盒（像素范围），用于缩小遍历范围 */
function regionBounds(region: Region, width: number, height: number): [number, number, number, number] {
  if ('polygon' in region) return [0, 0, width - 1, height - 1]
  const { ring } = region
  const minX = Math.max(0, Math.floor(ring.cx - ring.outer))
  const minY = Math.max(0, Math.floor(ring.cy - ring.outer))
  const maxX = Math.min(width - 1, Math.ceil(ring.cx + ring.outer))
  const maxY = Math.min(height - 1, Math.ceil(ring.cy + ring.outer))
  return [minX, minY, maxX, maxY]
}

function mapNeighbours(mask: Uint8Array, width: number, height: number, keepIfAny: boolean): Uint8Array {
  const result = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const centre = mask[index] === 1
      let any = false
      let all = true
      // 八邻域（方形结构元）：越界方向视为 0，所以腐蚀时边缘像素保不住，膨胀时能扩展到边缘
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = x + dx
          const ny = y + dy
          const filled = nx >= 0 && ny >= 0 && nx < width && ny < height && mask[ny * width + nx] === 1
          any = any || filled
          all = all && filled
        }
      }
      // 腐蚀：邻居全是 1 才保留；膨胀：任一邻居是 1 就扩展过来
      result[index] = keepIfAny ? (centre || any ? 1 : 0) : centre && all ? 1 : 0
    }
  }
  return result
}

/**
 * 形态学“开运算”：先腐蚀再膨胀。比 2 × radius 细的线条会消失，粗的形状基本不变。
 */
export function removeThinStructures(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  let current = Uint8Array.from(mask)
  for (let pass = 0; pass < radius; pass++) current = mapNeighbours(current, width, height, false)
  for (let pass = 0; pass < radius; pass++) current = mapNeighbours(current, width, height, true)
  return current
}

export interface MaskOutput {
  mask: Uint8Array
  /** 需要用周围颜色补的像素（1 = 需要补），没有则为 undefined */
  inpaint?: Uint8Array
  /** restore 找回的像素（1 = 找回的），没有则为 undefined；这些像素的颜色直接取原图 */
  restored?: Uint8Array
  width: number
  height: number
}

export function buildBodyMask(input: MaskInput): MaskOutput {
  const { width, height, rgba } = input
  const mask = new Uint8Array(width * height)
  let inpaint: Uint8Array | undefined
  let restored: Uint8Array | undefined

  // 1. 以抠图的透明通道作为初始掩膜
  for (let i = 0; i < mask.length; i++) {
    mask[i] = rgba[i * 4 + 3] > 127 ? 1 : 0
  }

  const paint = (areas: RestoreArea[] | ExcludeArea[] | undefined, value: 0 | 1) => {
    for (const area of areas ?? []) {
      const { region } = area
      const [minX, minY, maxX, maxY] = regionBounds(region, width, height)
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (!regionContains(region, x, y)) continue
          const i = (y * width + x) * 4
          const r = rgba[i]!
          const g = rgba[i + 1]!
          const b = rgba[i + 2]!
          if (area.color && !matchesColorRule(r, g, b, area.color)) continue
          mask[y * width + x] = value
          if (value === 1) {
            restored ??= new Uint8Array(mask.length)
            restored[y * width + x] = 1
          }
          if (value === 1 && 'inpaint' in area && area.inpaint) {
            const fill = area.inpaint === true || matchesColorRule(r, g, b, area.inpaint)
            if (fill) {
              inpaint ??= new Uint8Array(mask.length)
              inpaint[y * width + x] = 1
            }
          }
        }
      }
    }
  }

  // 2. 排除钥匙圈、挂绳、阴影等
  paint(input.exclude, 0)

  // 2b. 清掉排除区域内残留的细线
  for (const area of input.exclude ?? []) {
    if (!area.thin) continue
    const { region } = area
    const opened = removeThinStructures(mask, width, height, area.thin)
    const [minX, minY, maxX, maxY] = regionBounds(region, width, height)
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (mask[y * width + x] && !opened[y * width + x] && regionContains(region, x, y)) {
          mask[y * width + x] = 0
        }
      }
    }
  }

  // 3. 只保留 keep 多边形内的部分
  if (input.keep) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (mask[y * width + x] && !pointInPolygon(x + 0.5, y + 0.5, input.keep)) {
          mask[y * width + x] = 0
        }
      }
    }
  }

  // 4. 去掉与主体不相连的碎片（最大的一块永远保留）
  const largest = largestComponentArea(mask, width, height)
  if (largest > 0) {
    // 抠图常把被挂绳、标注线围起来的背景也算成主体，它们切掉挂绳后会变成独立的碎块
    eachComponent(mask, width, height, 1, (area) => area < largest && (area < TINY_AREA || area < largest * MIN_PART_RATIO))
    // 填掉主体内部的小洞（碰到边缘的缺口不算洞）
    eachComponent(mask, width, height, 0, (area, touchesBorder) => !touchesBorder && (area < 32 || area < largest * 0.005))
  }

  // 5. 找回被丢掉的部分。放在排除和碎片清理之后，所以：
  //    - “先整块排除、再按颜色找回”等于“区域内只保留该颜色”
  //    - 找回的部分即使和主体不相连（如被阴影隔开的脚）也不会被当成碎片删掉
  paint(input.restore, 1)
  // 找回后只清掉极小的碎点、填上极小的针孔
  eachComponent(mask, width, height, 1, (area) => area < TINY_AREA && area < largest)
  eachComponent(mask, width, height, 0, (area, touchesBorder) => !touchesBorder && area < 16)

  return { mask, inpaint, restored, width, height }
}

export function maskBoundingBox(mask: Uint8Array, width: number, height: number): BoundingBox | null {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return null
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}
