import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync } from 'node:fs'
const { version } = JSON.parse(readFileSync('node_modules/electron/package.json'))
const { version: appVersion } = JSON.parse(readFileSync('package.json'))
const out = 'release/' + appVersion
const paths = await packager({
  dir: '.',
  name: 'Rift',
  out,
  overwrite: true,
  electronVersion: version,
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
      const zip = out + '/Rift-Apple-Silicon.zip'
      execFileSync('ditto', ['-c', '-k', '--keepParent', app, zip])
      console.log(zip)
    }
  }
}
console.log(paths.join('\n'))
