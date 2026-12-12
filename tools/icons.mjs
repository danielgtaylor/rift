// Regenerate the checked-in app icons on macOS with librsvg and iconutil.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const synth = readFileSync('tools/icon.svg', 'utf8')
const small = readFileSync('public/rift.svg', 'utf8')
function render(svg, size, path) {
  execFileSync('rsvg-convert', ['-w', String(size), '-o', path], { input: svg })
}

// Keep square, opaque artwork for launchers that apply their own mask.
render(synth, 1024, 'tablet/AppIcon.xcassets/AppIcon.appiconset/rift.png')
render(synth, 512, 'tablet/icon.png')
render(synth, 192, 'tablet/icon-192.png')
render(synth, 180, 'tablet/apple-touch-icon.png')
render(small, 32, 'tablet/favicon.png')

// Finder and the Dock need transparent margins, a rounded silhouette and a shadow.
const mac = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <path id="tile" d="M512 100H652C852 100 924 172 924 372V652C924 852 852 924 652 924H372C172 924 100 852 100 652V372C100 172 172 100 372 100Z"/>
    <clipPath id="mask"><use href="#tile"/></clipPath>
    <filter id="shadow" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="17"/></filter>
    <linearGradient id="edge" x2="0" y2="1">
      <stop stop-color="white" stop-opacity=".65"/>
      <stop offset=".3" stop-color="#b3cfff" stop-opacity=".22"/>
      <stop offset="1" stop-color="#090936" stop-opacity=".6"/>
    </linearGradient>
  </defs>
  <use href="#tile" y="20" opacity=".27" filter="url(#shadow)"/>
  <g clip-path="url(#mask)">
    <g transform="translate(100 100) scale(1.609375)">${synth}</g>
    <use href="#tile" fill="none" stroke="url(#edge)" stroke-width="12"/>
  </g>
</svg>`

const dir = mkdtempSync(join(tmpdir(), 'rift-icons-'))
try {
  const set = join(dir, 'Rift.iconset')
  mkdirSync(set)
  for (const points of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const pixels = points * scale
      const name = `icon_${points}x${points}${scale === 2 ? '@2x' : ''}.png`
      render(pixels <= 32 ? small : mac, pixels, join(set, name))
    }
  }
  execFileSync('iconutil', ['-c', 'icns', '-o', 'desktop/rift.icns', set])
} finally {
  rmSync(dir, { recursive: true, force: true })
}
