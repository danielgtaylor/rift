import { build } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync as read, writeFileSync as write, cpSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const { version } = JSON.parse(read('package.json'))
const root = 'release/' + version
const webOnly = process.argv.includes('--web-only')
const preview = process.env.VITE_RIFT_PREVIEW === '1'
const appName = preview ? 'Rift Preview' : 'Rift'
const web = webOnly ? 'dist-web' : root + '/Rift-Web'
const app = root + '/Rift-iPad'
mkdirSync(web, { recursive: true })

// Make one self-contained document. The installed app can load it with no
// server, and Safari only needs one cached file for the entire instrument.
const { output } = await build({
  mode: 'tablet',
  build: { write: false, assetsInlineLimit: 100000, modulePreload: false },
})
function get(name) {
  const asset = output.find((a) => a.fileName.startsWith('assets/' + name))
  if (!asset) throw Error('Missing asset ' + name)
  return asset.type === 'chunk' ? asset.code : String(asset.source)
}
const main = output.find((a) => a.type === 'chunk' && a.isEntry).code
const css = output.find((a) => a.fileName.endsWith('.css')).source
const licenses = output.find((a) => a.fileName === 'licenses.txt').source
const hash = (text) => createHash('sha256').update(text).digest('base64')
function document(installable) {
  const script = main.replaceAll(/<\/script/gi, '<\\/script')
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#161921">
<meta name="description" content="Play two synths, sample sounds and sequence beats with Rift. Save projects locally, add live effects and export WAVs and MIDI.">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash(script)}' blob:; worker-src 'self' blob:; style-src 'unsafe-inline'; font-src data:; img-src 'self' data:; media-src blob:; connect-src 'self' blob:; manifest-src 'self'; base-uri 'none'">
<title>${appName} · Synth, sampler and sequencer</title>
${preview ? '<meta name="apple-mobile-web-app-title" content="Rift Preview"><meta name="robots" content="noindex">' : ''}
${installable ? `<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="32x32" href="./favicon.png">
<link rel="icon" type="image/svg+xml" sizes="any" href="./rift.svg">` : ''}
<style>${css}</style></head>
<body><div id="root"></div>
${installable ? '' : '<script type="text/plain" id="licenses">' + licenses.replaceAll(/<\/script/gi, '<\\/script') + '</script>'}
<script type="text/plain" id="render-worker">${get('render-worker').replaceAll(/<\/script/gi, '<\\/script')}</script>
<script type="module">${script}</script></body></html>`
}
write(web + '/index.html', document(true))
write(web + '/licenses.txt', licenses)
const assets = ['manifest.webmanifest', 'icon.png', 'icon-192.png', 'apple-touch-icon.png', 'favicon.png']
for (const file of assets) cpSync('tablet/' + file, web + '/' + file)
if (preview) {
  const manifest = JSON.parse(read('tablet/manifest.webmanifest'))
  write(web + '/manifest.webmanifest', JSON.stringify({ ...manifest, name: appName, short_name: appName }))
}
cpSync('public/rift.svg', web + '/rift.svg')
cpSync('public/FreePats-CC0.txt', web + '/FreePats-CC0.txt')
cpSync('public/Cello-CC0.txt', web + '/Cello-CC0.txt')
const files = ['index.html', 'rift.svg', ...assets]
const revision = hash(Buffer.concat(files.map((file) => read(web + '/' + file))))
write(
  web + '/offline.js',
  read('tablet/offline.js', 'utf8').replace('BUILD_HASH', revision).replace('BUILD_FILES', JSON.stringify(files)),
)
console.log('Web folder: ' + web)

if (!webOnly) {
  mkdirSync(app, { recursive: true })
  write(app + '/index.html', document(false))
  cpSync('public/FreePats-CC0.txt', app + '/FreePats-CC0.txt')
  cpSync('public/Cello-CC0.txt', app + '/Cello-CC0.txt')
  // Keep the Personal Team selected in Xcode when refreshing the instrument.
  for (const file of ['Rift.swift', 'Rift.xcconfig', 'Rift.xcodeproj', 'AppIcon.xcassets']) {
    cpSync('tablet/' + file, app + '/' + file, { recursive: true, force: file !== 'Rift.xcodeproj' })
  }
  execFileSync('ditto', ['-c', '-k', web, root + '/Rift-Web.zip'])
  console.log('Xcode project: ' + app + '/Rift.xcodeproj')
}
