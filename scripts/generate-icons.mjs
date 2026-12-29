import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const publicDir = join(root, 'public')
mkdirSync(publicDir, { recursive: true })

function crc32(buf) {
  let crc = 0xffffffff
  for (const byte of buf) {
    crc ^= byte
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type)
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])))
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

function encodePng(size, paint) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = paint(x, y, size)
      const i = row + 1 + x * 4
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
      raw[i + 3] = a
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function inCircle(x, y, cx, cy, r) {
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r
}

function paintIcon(x, y, size) {
  const nx = x / size
  const ny = y / size
  const bg = [31, 61, 50, 255]
  const cream = [244, 239, 230, 255]
  const clay = [196, 107, 58, 255]

  const pad = 0.08
  const radius = 0.22
  const left = pad
  const right = 1 - pad
  const top = pad
  const bottom = 1 - pad
  const inRounded =
    nx >= left &&
    nx <= right &&
    ny >= top &&
    ny <= bottom &&
    (nx >= left + radius || ny >= top + radius || inCircle(nx, ny, left + radius, top + radius, radius)) &&
    (nx <= right - radius || ny >= top + radius || inCircle(nx, ny, right - radius, top + radius, radius)) &&
    (nx >= left + radius || ny <= bottom - radius || inCircle(nx, ny, left + radius, bottom - radius, radius)) &&
    (nx <= right - radius || ny <= bottom - radius || inCircle(nx, ny, right - radius, bottom - radius, radius))

  if (!inRounded) return [0, 0, 0, 0]

  const toes = [
    [0.34, 0.36, 0.075],
    [0.5, 0.3, 0.08],
    [0.66, 0.36, 0.075],
    [0.28, 0.5, 0.07],
    [0.72, 0.5, 0.07],
  ]
  const onToe = toes.some(([cx, cy, r]) => inCircle(nx, ny, cx, cy, r))
  const onPad = inCircle(nx, ny, 0.5, 0.62, 0.16) || inCircle(nx, ny, 0.5, 0.7, 0.12)
  if (onToe || onPad) return cream
  if (inCircle(nx, ny, 0.78, 0.78, 0.045)) return clay
  return bg
}

for (const size of [180, 192, 512]) {
  const name = size === 180 ? 'apple-touch-icon.png' : `pwa-${size}.png`
  writeFileSync(join(publicDir, name), encodePng(size, paintIcon))
}

writeFileSync(
  join(publicDir, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="16" fill="#1F3D32"/>
  <g fill="#F4EFE6">
    <circle cx="22" cy="24" r="5"/>
    <circle cx="32" cy="20" r="5.2"/>
    <circle cx="42" cy="24" r="5"/>
    <circle cx="18" cy="33" r="4.5"/>
    <circle cx="46" cy="33" r="4.5"/>
    <ellipse cx="32" cy="40" rx="11" ry="10"/>
  </g>
</svg>
`,
)
