import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { existsSync } from 'node:fs'

if (process.platform === 'darwin') {
  const include = resolve(dirname(process.execPath), '../include/node')
  if (!existsSync(resolve(include, 'node_api.h'))) {
    console.warn('Node headers missing. Building Rift without native Force Touch.')
  } else {
    execFileSync(
      'xcrun',
      [
        'clang',
        '-arch',
        process.arch === 'x64' ? 'x86_64' : process.arch,
        '-mmacosx-version-min=12.0',
        '-O2',
        '-fobjc-arc',
        '-framework',
        'AppKit',
        '-bundle',
        '-undefined',
        'dynamic_lookup',
        '-I',
        include,
        'desktop/trackpad.m',
        '-o',
        'dist/trackpad.node',
      ],
      { stdio: 'inherit' },
    )
  }
}
