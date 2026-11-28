// 建图脚本的像素级处理：裁剪、边缘杂色清理、主色提取。
import type { Point } from './contour.ts'

export interface CropResult {
  rgba: Uint8Array
  mask: Uint8Array
  width: number
  height: number
}

/** 按包围盒裁剪单通道图（掩膜等） */
export function cropChannel(channel: Uint8Array, width: number, x: number, y: number, w: number, h: number): Uint8Array {
  const cropped = new Uint8Array(w * h)
  for (let row = 0; row < h; row++) {
    const from = (y + row) * width + x
    cropped.set(channel.subarray(from, from + w), row * w)
  }
  return cropped
}

/** 按包围盒裁剪 RGBA 像素 */
export function cropPixels(rgba: Uint8Array, width: number, x: number, y: number, w: number, h: number): Uint8Array {
  const cropped = new Uint8Array(w * h * 4)
  for (let row = 0; row < h; row++) {
    const from = (y + row) * width + x
    cropped.set(rgba.subarray(from * 4, (from + w) * 4), row * w * 4)
  }
  return cropped
}

/**
 * 清理边缘颜色：
 * 1. 抠图边缘的半透明像素颜色混有背景色，用附近不透明像素的颜色替换
 *    （restore 找回的像素除外：它们的颜色就是原图的，半透明也照用，比如被抠图丢掉的白胡子）
 * 2. 需要修补的像素（被钥匙圈等盖住的部分）同样用周围可信像素的颜色补上
 * 3. 把主体颜色向外“晕染”几像素，避免贴图缩小后边缘发黑
 * 最后把透明通道设为掩膜（主体 255，其余 0）。
 */
export function cleanEdges(
  rgba: Uint8Array,
  mask: Uint8Array,
  width: number,
  height: number,
  /** 抠图原始的透明通道：小于 250 且大于 0 的是半透明边缘像素 */
  alpha: Uint8Array,
  /** 颜色不可信、需要用周围颜色补上的像素 */
  inpaint: Uint8Array | undefined,
  /** 颜色直接取原图的像素（restore 找回的） */
  trusted: Uint8Array | undefined = undefined,
  bleed = 6,
): void {
  const total = width * height
  // 颜色可信的像素：在主体内、不需要修补，而且是完全不透明、从原图找回的（透明度为 0）、或 restore 找回的
  const isSolid = (index: number): boolean =>
    mask[index] === 1 && inpaint?.[index] !== 1 && (trusted?.[index] === 1 || alpha[index * 4 + 3]! >= 250 || alpha[index * 4 + 3]! === 0)

  const colors = new Uint8Array(total * 3)
  const filled = new Uint8Array(total)
  for (let index = 0; index < total; index++) {
    if (!isSolid(index)) continue
    filled[index] = 1
    colors[index * 3] = rgba[index * 4]!
    colors[index * 3 + 1] = rgba[index * 4 + 1]!
    colors[index * 3 + 2] = rgba[index * 4 + 2]!
  }

  // 主体内颜色不可信的像素：每轮只填紧挨着已填区域的像素（取附近 5×5 内已填像素的平均色），
  // 一层层向外推进，直到全部填满
  let pending: number[] = []
  for (let index = 0; index < total; index++) {
    if (mask[index] === 1 && !filled[index]) pending.push(index)
  }
  while (pending.length > 0) {
    const previous = Uint8Array.from(filled)
    const waiting: number[] = []
    let filledNow = 0
    for (const index of pending) {
      const cx = index % width
      const cy = (index - cx) / width
      let r = 0
      let g = 0
      let b = 0
      let count = 0
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = cx + dx
          const y = cy + dy
          if (x < 0 || y < 0 || x >= width || y >= height) continue
          const around = y * width + x
          if (!previous[around]) continue
          r += colors[around * 3]!
          g += colors[around * 3 + 1]!
          b += colors[around * 3 + 2]!
          count++
        }
      }
      if (count === 0) {
        waiting.push(index)
        continue
      }
      colors[index * 3] = Math.round(r / count)
      colors[index * 3 + 1] = Math.round(g / count)
      colors[index * 3 + 2] = Math.round(b / count)
      filled[index] = 1
      filledNow++
    }
    // 一轮下来一个都没填上，说明剩下的像素周围没有可信颜色，放弃
    if (filledNow === 0) break
    pending = waiting
  }

  // 向外晕染
  for (let pass = 0; pass < bleed; pass++) {
    const previous = Uint8Array.from(filled)
    for (let index = 0; index < total; index++) {
      if (previous[index]) continue
      const x = index % width
      const y = (index - x) / width
      const neighbours = [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, y > 0 ? index - width : -1, y < height - 1 ? index + width : -1]
      for (const next of neighbours) {
        if (next < 0 || !previous[next]) continue
        colors[index * 3] = colors[next * 3]!
        colors[index * 3 + 1] = colors[next * 3 + 1]!
        colors[index * 3 + 2] = colors[next * 3 + 2]!
        filled[index] = 1
        break
      }
    }
  }

  for (let index = 0; index < total; index++) {
    rgba[index * 4] = colors[index * 3]!
    rgba[index * 4 + 1] = colors[index * 3 + 1]!
    rgba[index * 4 + 2] = colors[index * 3 + 2]!
    rgba[index * 4 + 3] = mask[index] ? 255 : 0
  }
}

/**
 * 主体的主色（#rrggb）。
 * 把颜色量化成桶，票数最高的那一桶取平均色。数票时把相邻的 26 个桶一起算：
 * 皮革有颗粒纹理，像素分散在很多桶里，只看单个桶的话会被一小块纯色（全落在一个桶里，如白胡子）压过。
 */
export function dominantColor(rgba: Uint8Array, mask: Uint8Array): string {
  const BUCKETS = 32
  const SHIFT = 3 // 5 位量化
  /** 每个桶四项：像素数、r 总和、g 总和、b 总和 */
  const STRIDE = 4
  const buckets = new Int32Array(BUCKETS ** 3 * STRIDE)
  for (let index = 0; index < mask.length; index++) {
    if (!mask[index] || rgba[index * 4 + 3]! < 250) continue
    const r = rgba[index * 4]!
    const g = rgba[index * 4 + 1]!
    const b = rgba[index * 4 + 2]!
    const at = (((r >> SHIFT) * BUCKETS + (g >> SHIFT)) * BUCKETS + (b >> SHIFT)) * STRIDE
    buckets[at]! += 1
    buckets[at + 1]! += r
    buckets[at + 2]! += g
    buckets[at + 3]! += b
  }
  /** 这个桶和它相邻的桶一共有多少像素 */
  const votes = (key: number): number => {
    const r = Math.floor(key / (BUCKETS * BUCKETS))
    const g = Math.floor(key / BUCKETS) % BUCKETS
    const b = key % BUCKETS
    let total = 0
    for (let nr = r - 1; nr <= r + 1; nr++) {
      for (let ng = g - 1; ng <= g + 1; ng++) {
        for (let nb = b - 1; nb <= b + 1; nb++) {
          if (nr < 0 || ng < 0 || nb < 0 || nr >= BUCKETS || ng >= BUCKETS || nb >= BUCKETS) continue
          total += buckets[((nr * BUCKETS + ng) * BUCKETS + nb) * STRIDE]!
        }
      }
    }
    return total
  }
  let best = -1
  let bestVotes = 0
  for (let key = 0; key < buckets.length / STRIDE; key++) {
    if (buckets[key * STRIDE] === 0) continue
    const count = votes(key)
    if (count > bestVotes) {
      bestVotes = count
      best = key
    }
  }
  if (best < 0) return '#808080'
  const count = buckets[best * STRIDE]!
  const hex = (sum: number): string => Math.round(sum / count).toString(16).padStart(2, '0')
  return `#${hex(buckets[best * STRIDE + 1]!)}${hex(buckets[best * STRIDE + 2]!)}${hex(buckets[best * STRIDE + 3]!)}`
}

/** 把点列表转为 JSON 友好的形式（保留 1 位小数） */
export function roundPoints(points: Point[]): Point[] {
  return points.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])
}
