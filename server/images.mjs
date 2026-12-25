import sharp from 'sharp'
import { check } from './library.mjs'

export async function decodeCover(value) {
  // Omission keeps the current illustration, null restores the moon.
  if (value === undefined || value === null) return value
  check(typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(value), '封面仅支持 JPG、PNG 或 WebP')
  const bytes = Buffer.from(value.slice(value.indexOf(',') + 1), 'base64')
  check(bytes.length <= 10 * 1024 * 1024, '封面不能超过 10 MB', 413)
  const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  const png = bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a'
  const webp = bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP'
  check(jpg || png || webp, '请选择有效的 JPG、PNG 或 WebP 图片')
  try {
    const image = sharp(bytes, { limitInputPixels: 32_000_000, failOn: 'warning' })
    const info = await image.metadata()
    check(['png','jpeg','webp'].includes(info.format) && !(info.pages > 1), '请使用静态图片')
    return await image.rotate().resize(900,556,{ fit: 'cover' })
      .flatten({ background: '#fffcf6' }).webp({ quality: 88 }).toBuffer()
  } catch (error) {
    if (error.status) throw error
    check(false, '无法读取图片，请检查文件是否完整，且不超过 3200 万像素')
  }
}
