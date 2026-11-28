// 建图脚本：商品原图抠图 → 主体掩膜 → 轮廓 + 贴图 → public/models/<id>.json / .webp
//
// 用法: pnpm models:build
// 前置: 先用 scripts/segment.swift 生成分割结果
//   swift scripts/segment.swift assets-src/products/<系列>/<原图>.png assets-src/products/<系列>/seg
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { photoFileName, type CharmModel } from '../src/three/charmModel.ts'
import { products } from '../src/data/products.ts'
import { traceContours } from './lib/contour.ts'
import { cleanEdges, cropChannel, cropPixels, dominantColor, roundPoints } from './lib/image.ts'
import { buildBodyMask, maskBoundingBox } from './lib/maskOps.ts'

const OUT_DIR = 'public/models'
const PHOTO_DIR = 'public/photos'
/** 轮廓外留白（像素） */
const PADDING = 4
/** 商品照片在主体外留的边（像素） */
const PHOTO_MARGIN = 40
/** 其余角度的照片输出宽度（像素）：信息卡里约 150 CSS 像素宽，3 倍屏下够用；再大也看不出差别 */
const PHOTO_WIDTH = 540
/** 其余角度的照片质量：背景是虚化的圣诞树，压不容易，78 在卡片尺寸下看不出损失 */
const PHOTO_QUALITY = 78
/** 轮廓简化容差（厘米）：按实物尺寸算，照片分辨率高的商品容差相应多几个像素，各款一样圆滑 */
const SIMPLIFY_TOLERANCE_CM = 0.02

interface BuildResult {
  id: string
  /** 在原图中的裁切起点 */
  origin: string
  size: string
  points: number
  polygons: number
  jsonBytes: number
  webpBytes: number
  /** 全部商品照片的大小（第一张 + 其余角度） */
  photoBytes: number
}

async function buildProduct(product: (typeof products)[number]): Promise<BuildResult> {
  const { id, source } = product
  const sourceDir = path.dirname(source.image)
  const cutoutPath = path.join(sourceDir, 'seg', `cutout-${source.instance}.png`)

  const { data, info } = await sharp(cutoutPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const original = await sharp(source.image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (original.info.width !== info.width || original.info.height !== info.height) {
    throw new Error(`[${id}] 抠图与原图尺寸不一致`)
  }
  // 抠图丢掉的像素是透明黑色，颜色不可用：这些位置改用原图的颜色
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3]! < 250) {
      data[index] = original.data[index]!
      data[index + 1] = original.data[index + 1]!
      data[index + 2] = original.data[index + 2]!
    }
  }
  // cleanEdges 会改写透明通道，这里先留一份原始的
  const alpha = Uint8Array.from(data)

  const { mask, inpaint, restored } = buildBodyMask({
    width: info.width,
    height: info.height,
    rgba: data,
    keep: source.keep,
    exclude: source.exclude,
    restore: source.restore,
  })

  const box = maskBoundingBox(mask, info.width, info.height)
  if (!box) throw new Error(`[${id}] 没有找到主体，请检查抠图序号与裁切配置`)

  const x = Math.max(0, box.x - PADDING)
  const y = Math.max(0, box.y - PADDING)
  const width = Math.min(info.width, box.x + box.width + PADDING) - x
  const height = Math.min(info.height, box.y + box.height + PADDING) - y

  const rgba = cropPixels(data, info.width, x, y, width, height)
  const croppedMask = cropChannel(mask, info.width, x, y, width, height)
  const croppedAlpha = cropPixels(alpha, info.width, x, y, width, height)
  const croppedInpaint = inpaint && cropChannel(inpaint, info.width, x, y, width, height)
  const croppedRestored = restored && cropChannel(restored, info.width, x, y, width, height)
  cleanEdges(rgba, croppedMask, width, height, croppedAlpha, croppedInpaint, croppedRestored)

  const scale = source.widthCm / box.width
  const traced = traceContours(croppedMask, width, height, SIMPLIFY_TOLERANCE_CM / scale)
  const model: CharmModel = {
    width,
    height,
    scale,
    thicknessCm: source.thicknessCm ?? 1,
    color: dominantColor(rgba, croppedMask),
    hang: [source.hang[0] - x, source.hang[1] - y],
    polygons: traced.map((polygon) => [polygon.outer, ...polygon.holes].map(roundPoints)),
  }

  // 原始商品照片：主体包围盒外扩一圈，给页面底部的信息卡用
  const photo = await sharp(source.image)
    .extract({
      left: Math.max(0, box.x - PHOTO_MARGIN),
      top: Math.max(0, box.y - PHOTO_MARGIN),
      width: Math.min(info.width, box.x + box.width + PHOTO_MARGIN) - Math.max(0, box.x - PHOTO_MARGIN),
      height: Math.min(info.height, box.y + box.height + PHOTO_MARGIN) - Math.max(0, box.y - PHOTO_MARGIN),
    })
    .webp({ quality: 85 })
    .toBuffer()
  await mkdir(PHOTO_DIR, { recursive: true })
  await writeFile(path.join(PHOTO_DIR, photoFileName(id)), photo)

  // 其余角度的照片：按登记的范围裁切，缩到信息卡够用的宽度
  let photoBytes = photo.length
  for (const [index, extra] of (source.moreImages ?? []).entries()) {
    const [left, top, photoWidth, photoHeight] = extra.crop
    const file = await sharp(extra.image)
      .extract({ left, top, width: photoWidth, height: photoHeight })
      .resize({ width: PHOTO_WIDTH })
      .webp({ quality: PHOTO_QUALITY })
      .toBuffer({ resolveWithObject: true })
    await writeFile(path.join(PHOTO_DIR, photoFileName(id, index + 1)), file.data)
    photoBytes += file.info.size
  }

  const baseUrl = path.join(OUT_DIR, id)
  const webp = await sharp(Buffer.from(rgba.buffer), { raw: { width, height, channels: 4 } })
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toBuffer()
  const json = JSON.stringify(model)

  await writeFile(`${baseUrl}.webp`, webp)
  await writeFile(`${baseUrl}.json`, json)

  return {
    id,
    origin: `(${x}, ${y})`,
    size: `${width}×${height}`,
    points: model.polygons.flat().reduce((sum, ring) => sum + ring.length, 0),
    polygons: model.polygons.length,
    jsonBytes: json.length,
    webpBytes: webp.length,
    photoBytes,
  }
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true })
  console.table(await Promise.all(products.map(buildProduct)))
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
