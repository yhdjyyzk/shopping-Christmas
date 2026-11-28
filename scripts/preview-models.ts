// 把已生成的商品贴图拼成一张预览图，方便建图后检查抠图和裁切效果。
//
// 用法: pnpm models:preview [输出路径]
// 默认输出到 node_modules/.tmp/models-preview.jpg
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { products } from '../src/data/products.ts'

const OUT_DIR = 'public/models'
const TILE = 600

async function main(): Promise<void> {
  const output = process.argv[2] ?? 'node_modules/.tmp/models-preview.jpg'
  const tiles = await Promise.all(
    products.map(({ id }) =>
      sharp(path.join(OUT_DIR, `${id}.webp`))
        .resize({ width: TILE - 40, height: TILE - 40, fit: 'inside', kernel: 'lanczos3' })
        .flatten({ background: '#c9c9c9' })
        .png()
        .toBuffer(),
    ),
  )

  const columns = Math.min(tiles.length, 3)
  const rows = Math.ceil(tiles.length / columns)
  await mkdir(path.dirname(output), { recursive: true })
  await sharp({ create: { width: columns * TILE, height: rows * TILE, channels: 3, background: '#333333' } })
    .composite(tiles.map((input, index) => ({ input, left: (index % columns) * TILE + 20, top: Math.floor(index / columns) * TILE + 20 })))
    .jpeg({ quality: 92 })
    .toFile(output)
  console.log(`预览图: ${output}`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
