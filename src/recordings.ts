// The piano, cello and guitar. Only the page has the files (instruments.ts), so
// that the app carries them once. The audio thread and the export worker get
// the ones a song plays along with that song. Until then an instrument is silent.
export interface Key {
  root: number
  period: number
  data: Int16Array
}
export interface Stroke {
  period: number
  data: Int16Array
  loop: number
}
export interface Strings {
  root: number
  period: number
  takes: { data: Int16Array; loop: number }[]
}
export interface Recordings {
  piano: Key[]
  cello: { zones: { root: number; bow: Stroke; bite: Stroke }[]; arco: Stroke; short: Stroke }
  guitar: Strings[]
}

const take = { root: 60, period: 1, data: new Int16Array(2), loop: 1 }
const silence: Recordings = {
  piano: [take],
  cello: { zones: [{ root: 60, bow: take, bite: take }], arco: take, short: take },
  guitar: [{ root: 60, period: 1, takes: [take] }],
}
const ready: Partial<Recordings> = {}
let files: { [K in keyof Recordings]?: () => Recordings[K] } = {}
export function provideFiles(source: typeof files) {
  files = source
}
export function addRecordings(sent: Partial<Recordings>) {
  Object.assign(ready, sent)
}
// Unpacking takes longer than an audio block lasts, so it happens on the page
// the first time something there needs the instrument.
export function recording<K extends keyof Recordings>(name: K): Recordings[K] {
  return (ready[name] ??= files[name]?.()) ?? silence[name]
}
