// Pack a bank of recordings for the app. The scripts next to this one write a
// JSON file with 16-bit samples as base64. This keeps its structure and replaces
// the samples with the text that src/pcm.ts reads. No sample changes.
//   node tools/pack.mjs upright.json src/assets/upright.json
import { readFileSync, writeFileSync } from 'node:fs'
import { unpacker } from '../src/pcm.ts'

const order = 8
const group = 64
const one = 1 << 12
const text = { shifts: '', high: '', low: '' }
const originals = []
const character = (value) => String.fromCharCode(35 + value)

// The best weights for the previous samples, by Levinson's recursion.
function predict(data) {
  const smooth = Float64Array.from(data, (x, i) => x * Math.sin((Math.PI * (i + 0.5)) / data.length))
  const correlation = Array.from({ length: order + 1 }, (_, lag) =>
    smooth.reduce((sum, x, i) => (i < lag ? 0 : sum + x * smooth[i - lag]), 0),
  )
  let weights = []
  let error = correlation[0] * (1 + 1e-9)
  for (let i = 0; i < order; i++) {
    const rest = weights.reduce((sum, w, j) => sum - w * correlation[i - j], correlation[i + 1])
    const k = rest / error
    weights = [...weights.map((w, j) => w - k * weights[i - 1 - j]), k]
    error *= 1 - k * k
  }
  return weights.map((w) => Math.round(w * one))
}

function pack(pcm) {
  const bytes = Uint8Array.from(Buffer.from(pcm, 'base64'))
  const data = new Int16Array(bytes.buffer)
  const predictor = predict(data)
  const differences = Array.from(data, (x, i) => {
    const sum = predictor.reduce((total, w, j) => total + w * (data[i - 1 - j] ?? 0), 0)
    if (Math.abs(sum) >= 2 ** 31) throw Error('The prediction does not fit in 32 bits')
    return x - (sum >> 12)
  })
  let spare = 0
  let bits = 0
  for (let i = 0; i < data.length; i += group) {
    const part = differences.slice(i, i + group)
    let shift = 0
    while (part.some((x) => x >> shift > 28 || x >> shift < -28)) shift++
    text.shifts += character(shift)
    for (const x of part) {
      text.high += character((x >> shift) + 28)
      spare = (spare << shift) | (x & ((1 << shift) - 1))
      bits += shift
      while (bits >= 5) {
        bits -= 5
        text.low += character(spare >> bits)
        spare &= (1 << bits) - 1
      }
    }
  }
  if (bits) text.low += character(spare << (5 - bits))
  originals.push(data)
  return { length: data.length, predictor }
}

const [from, to] = process.argv.slice(2)
const takes = JSON.parse(readFileSync(from, 'utf8'), (_, value) => {
  if (!value?.pcm) return value
  const { pcm, ...rest } = value
  return { ...rest, ...pack(pcm) }
})
// Read everything back in the same order before replacing a file.
const unpack = unpacker(text)
JSON.stringify(takes, (_, value) => {
  if (value?.predictor && Buffer.compare(Buffer.from(unpack(value).buffer), Buffer.from(originals.shift().buffer)))
    throw Error('A recording changed')
  return value
})
if (originals.length) throw Error('A recording is missing')
writeFileSync(to, JSON.stringify({ takes, ...text }, null, 2) + '\n')
