// 调试某款商品的抠图：把原图、Vision 抠图、最终掩膜、输出贴图按同一范围并排输出。
//
// 用法: pnpm models:debug <商品 id> [x y 宽 高] [放大倍数=2] [输出路径]
// 不给范围时取最终主体的包围盒外扩 40 像素。
import path from 'node:path'
import sharp from 'sharp'
import { products } from '../src/data/products.ts'
import { buildBodyMask, maskBoundingBox } from './lib/maskOps.ts'

const PANEL_GAP = 12
const MARGIN = 40

/** 输出贴图按建图时的留白（4 像素）贴回原图坐标后，裁出与原图相同的范围 */
async function renderTexturePanel(
  file: string,
  box: { x: number; y: number },
  fullWidth: number,
  fullHeight: number,
  crop: { left: number; top: number; width: number; height: number },
): Promise<Buffer> {
  const left = Math.max(0, box.x - 4)
  const top = Math.max(0, box.y - 4)
  const { width, height } = await sharp(file).metadata()
  // sharp 固定先裁切再扩展，所以要先单独扩成原图大小，再裁
  const padded = await sharp(file)
    .extend({
      left,
      top,
      right: fullWidth - left - width!,
      bottom: fullHeight - top - height!,
      background: { r: 201, g: 201, b: 201, alpha: 0 },
    })
    .png()
    .toBuffer()
  return sharp(padded).extract(crop).flatten({ background: '#c9c9c9' }).png().toBuffer()
}

async function main(): Promise<void> {
  const [id, xs, ys, ws, hs, scaleArg, outputArg] = process.argv.slice(2)
  const product = products.find((item) => item.id === id)
  if (!product) {
    console.error(`找不到商品 ${id}，可用: ${products.map((item) => item.id).join(', ')}`)
    process.exitCode = 1
    return
  }
  const { source } = product
  const cutoutPath = path.join(path.dirname(source.image), 'seg', `cutout-${source.instance}.png`)

  const cutout = await sharp(cutoutPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const original = await sharp(source.image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = cutout.info
  const rgba = Uint8Array.from(cutout.data)
  for (let index = 0; index < rgba.length; index += 4) {
    if (rgba[index + 3]! < 250) {
      rgba[index] = original.data[index]!
      rgba[index + 1] = original.data[index + 1]!
      rgba[index + 2] = original.data[index + 2]!
    }
  }
  const alpha = Uint8Array.from(rgba)
  const { mask, inpaint } = buildBodyMask({ width, height, rgba, keep: source.keep, exclude: source.exclude, restore: source.restore })
  const box = maskBoundingBox(mask, width, height)
  if (!box) throw new Error('没有找到主体')

  const hasRegion = [xs, ys, ws, hs].every((value) => Number.isInteger(Number(value)))
  const region = hasRegion
    ? { x: Number(xs), y: Number(ys), width: Number(ws), height: Number(hs) }
    : { x: Math.max(0, box.x - MARGIN), y: Math.max(0, box.y - MARGIN), width: box.width + MARGIN * 2, height: box.height + MARGIN * 2 }
  const scale = Number(scaleArg) || 2
  const output = outputArg ?? path.join('node_modules/.tmp', `debug-${id}.jpg`)

  const crop = { left: region.x, top: region.y, width: region.width, height: region.height }
  const raw = (paint: (x: number, y: number) => [number, number, number]) => {
    const buffer = Buffer.alloc(region.width * region.height * 3)
    for (let y = 0; y < region.height; y++) {
      for (let x = 0; x < region.width; x++) {
        buffer.set(paint(region.x + x, region.y + y), (y * region.width + x) * 3)
      }
    }
    return sharp(buffer, { raw: { width: region.width, height: region.height, channels: 3 } })
  }

  const panels = [
    await sharp(source.image).extract(crop).png().toBuffer(),
    await sharp(cutoutPath).extract(crop).flatten({ background: '#c9c9c9' }).png().toBuffer(),
    await raw((x, y) => {
      const index = y * width + x
      if (mask[index]) return inpaint?.[index] ? [255, 200, 0] : [255, 255, 255]
      return alpha[index * 4 + 3]! > 127 ? [90, 90, 90] : [0, 0, 0]
    })
      .png()
      .toBuffer(),
    // 输出贴图只覆盖主体包围盒附近：先按原点贴回原图坐标，查看范围超出贴图也不会报错
    await renderTexturePanel(path.join('public/models', `${id}.webp`), box, width, height, crop),
  ]
  // 面板顺序：原图 | Vision 抠图 | 掩膜（白 = 主体，黄 = 待修补，灰 = 抠图有但被排除）| 输出贴图
  const tileWidth = Math.round(region.width * scale)
  const tileHeight = Math.round(region.height * scale)
  const tiles = await Promise.all(
    panels.map((input) => sharp(input).resize({ width: tileWidth, height: tileHeight, kernel: 'nearest' }).png().toBuffer()),
  )
  await sharp({ create: { width: tileWidth * 4 + PANEL_GAP * 3, height: tileHeight, channels: 3, background: '#333333' } })
    .composite(tiles.map((input, index) => ({ input, left: index * (tileWidth + PANEL_GAP), top: 0 })))
    .jpeg({ quality: 90 })
    .toFile(output)
  console.log(`调试图: ${output}（范围 x ${region.x}–${region.x + region.width}, y ${region.y}–${region.y + region.height}，放大 ${scale} 倍）`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
