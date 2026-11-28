// 带坐标网格的局部放大图：用于确定裁切多边形的坐标。
//
// 用法: pnpm models:zoom <图片> <x> <y> <宽> <高> [放大倍数=4] [输出路径]
// 网格每 10 像素一条细线，每 50 像素一条粗线并标注原图坐标。
import path from 'node:path'
import sharp from 'sharp'

function gridSvg(x0: number, y0: number, width: number, height: number, scale: number): Buffer {
  const parts: string[] = []
  for (let x = Math.ceil(x0 / 10) * 10; x <= x0 + width; x += 10) {
    const px = (x - x0) * scale
    const major = x % 50 === 0
    parts.push(
      `<line x1="${px}" y1="0" x2="${px}" y2="${height * scale}" stroke="${major ? '#ff3030' : '#ffffff'}" stroke-opacity="${major ? 0.9 : 0.45}" stroke-width="1"/>`,
    )
    if (major) parts.push(`<text x="${px + 3}" y="14" font-size="14" fill="#ff3030" font-family="Helvetica, Arial, sans-serif">${x}</text>`)
  }
  for (let y = Math.ceil(y0 / 10) * 10; y <= y0 + height; y += 10) {
    const py = (y - y0) * scale
    const major = y % 50 === 0
    parts.push(
      `<line x1="0" y1="${py}" x2="${width * scale}" y2="${py}" stroke="${major ? '#30a0ff' : '#ffffff'}" stroke-opacity="${major ? 0.9 : 0.45}" stroke-width="1"/>`,
    )
    if (major) parts.push(`<text x="3" y="${py - 3}" font-size="14" fill="#30a0ff" font-family="Helvetica, Arial, sans-serif">${y}</text>`)
  }
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}">${parts.join('')}</svg>`,
  )
}

async function main(): Promise<void> {
  const [file, xs, ys, ws, hs, scaleArg, outputArg] = process.argv.slice(2)
  const x = Number(xs)
  const y = Number(ys)
  const width = Number(ws)
  const height = Number(hs)
  const scale = Number(scaleArg) || 4
  if (!file || ![x, y, width, height].every(Number.isInteger)) {
    console.error('用法: pnpm models:zoom <图片> <x> <y> <宽> <高> [放大倍数=4] [输出路径]')
    process.exitCode = 1
    return
  }

  const output = outputArg ?? path.join('node_modules/.tmp', `zoom-${path.basename(file, path.extname(file))}-${x}-${y}.jpg`)
  const meta = await sharp(file).metadata()
  const hasAlpha = Boolean(meta.hasAlpha)

  let image = sharp(file).extract({ left: x, top: y, width, height }).resize({ kernel: 'lanczos3', width: width * scale })
  if (hasAlpha) image = image.flatten({ background: '#c9c9c9' })
  const base = await image.png().toBuffer()

  await sharp(base).composite([{ input: gridSvg(x, y, width, height, scale) }]).jpeg({ quality: 92 }).toFile(output)
  console.log(`放大图: ${output}`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
