import { readFileSync } from 'node:fs'

// Include the license texts that go with the bundled code, icons and fonts.
const runtime = [
  'react',
  'react-dom',
  'scheduler',
  'fflate',
  'lucide-react',
  '@fontsource-variable/inter',
  '@fontsource-variable/space-grotesk',
]

export default {
  base: './',
  build: { target: 'es2022' },
  plugins: [
    {
      name: 'rift-licenses',
      apply: 'build',
      generateBundle() {
        const notices = runtime.map(
          (name) => name + '\n\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'),
        )
        const source = [readFileSync('LICENSE', 'utf8'), ...notices].join('\n\n')
        this.emitFile({ type: 'asset', fileName: 'licenses.txt', source })
      },
    },
  ],
}
