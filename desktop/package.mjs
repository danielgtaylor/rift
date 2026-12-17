import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
const { version } = JSON.parse(readFileSync('node_modules/electron/package.json'))
const { version: appVersion } = JSON.parse(readFileSync('package.json'))
const paths = await packager({
  dir: '.',
  name: 'Rift',
  out: 'release/' + appVersion,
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
  for (const dir of paths) execFileSync('codesign', ['--force', '--deep', '--sign', '-', dir + '/Rift.app'])
}
console.log(paths.join('\n'))
