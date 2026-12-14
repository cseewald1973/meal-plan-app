// Draws the app icons (a plate with clock hands) without any image library.
import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const GREEN = [11, 93, 59]
const PLATE = [246, 247, 244]

function pixel(x, y) {
  const dx = x - 0.5
  const dy = y - 0.5
  const r = Math.hypot(dx, dy)
  if (r > 0.34) return GREEN
  if (r > 0.27 && r < 0.29) return GREEN
  if (Math.abs(dx) < 0.022 && dy < 0.022 && dy > -0.2) return GREEN
  if (Math.abs(dy) < 0.022 && dx > -0.022 && dx < 0.14) return GREEN
  return PLATE
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

function png(size) {
  const raw = Buffer.alloc(size * (size * 3 + 1))
  const N = 3
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0]
      for (let i = 0; i < N * N; i++) {
        const c = pixel((x + ((i % N) + 0.5) / N) / size, (y + (Math.floor(i / N) + 0.5) / N) / size)
        for (let k = 0; k < 3; k++) sum[k] += c[k]
      }
      for (let k = 0; k < 3; k++) raw[y * (size * 3 + 1) + 1 + x * 3 + k] = Math.round(sum[k] / (N * N))
    }
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size, 0)
  head.writeUInt32BE(size, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

writeFileSync('public/icon-192.png', png(192))
writeFileSync('public/icon-512.png', png(512))
writeFileSync('public/apple-touch-icon.png', png(180))
