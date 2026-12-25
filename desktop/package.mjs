import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import identity from './identity.cjs'
const { version } = JSON.parse(readFileSync('node_modules/electron/package.json'))
const { version: appVersion } = JSON.parse(readFileSync('package.json'))
const macZip = process.platform === 'darwin' && process.arch === 'arm64'
const local = process.argv.includes('--local')
if (macZip && process.env.VITE_RIFT_PREVIEW === '1')
  throw Error('Use the regular project library when packaging Rift for Mac. Unset VITE_RIFT_PREVIEW.')
mkdirSync('release', { recursive: true })
const out = local ? mkdtempSync('release/Local-' + appVersion + '-') : 'release/' + appVersion
// Keep only the ZIP in release. A second launchable copy can appear in Spotlight.
const stage = macZip ? mkdtempSync(join(tmpdir(), 'rift-package-')) : out
if (process.platform === 'darwin' && !existsSync('dist/trackpad.node'))
  throw Error('Missing Force Touch module. Install the Node headers and rebuild before packaging Rift.')
const paths = await packager({
  dir: '.',
  name: 'Rift',
  out: stage,
  overwrite: true,
  electronVersion: version,
  electronZipDir: process.env.RIFT_ELECTRON_ZIP_DIR,
  appBundleId: 'studio.rift.instrument',
  icon: process.platform === 'darwin' ? 'desktop/rift.icns' : undefined,
  asar: { unpack: '**/*.node' },
  ignore: /^\/(?!(dist|desktop|package\.json)(\/|$))/,
  prune: false,
  extendInfo: { NSMicrophoneUsageDescription: 'Record a sound into a sampler pad.' },
  download: { cacheRoot: process.env.electron_config_cache },
})
if (process.platform === 'darwin') {
  for (const dir of paths) {
    const app = dir + '/Rift.app'
    const resources = app + '/Contents/Resources/'
    // Keep Electron and Chromium notices with the app when distributed on its own.
    copyFileSync(dir + '/LICENSE', resources + 'LICENSE.electron.txt')
    copyFileSync(dir + '/LICENSES.chromium.html', resources + 'LICENSES.chromium.html')
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app])
    execFileSync('codesign', ['--verify', '--deep', '--strict', app])
    if (dir.endsWith('-arm64')) {
      // Keep the asset name stable for GitHub's /releases/latest/download/ link.
      mkdirSync(out, { recursive: true })
      const zip = out + '/Rift-Apple-Silicon.zip'
      execFileSync('ditto', ['-c', '-k', '--keepParent', app, zip])
      execFileSync('unzip', ['-tq', zip])
      console.log('Rift', appVersion, identity.buildID(readFileSync(resources + 'app.asar')))
      console.log(zip)
    }
  }
}
if (macZip) rmSync(stage, { recursive: true })
else console.log(paths.join('\n'))
