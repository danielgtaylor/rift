import { AudioLines, Grid2X2, SlidersHorizontal, Spline, Maximize2, Minimize2, Undo2 } from 'lucide-react'
import { state as s, activePattern, notify, finishWriting, undo, canUndo } from './store.ts'
import { colors, patterns } from './model.ts'
import { Grid } from './Grid.tsx'
import { Source, Modulators, Effects, SampleTrim } from './Panels.tsx'
import { ArpControls } from './Arp.tsx'
import { Keyboard, WriteMode, InstrumentPicker, OctaveControls } from './Keyboard.tsx'

export function switchPage(page: typeof s.page) {
  // Hiding the grid to play a two-octave chord is still step entry.
  if (page !== 'Sequencer') s.writer = null
  s.fullKeys = false
  s.focus = false
  s.page = page
  notify()
}

export function PatternMonitor() {
  const pattern = activePattern()
  return (
    <button className="mini-grid" aria-label="Show playing pattern" onClick={() => switchPage('Sequencer')}>
      {s.notice && <strong role="status">{s.notice}</strong>}
      <b>{patterns[pattern]}</b>
      <span>
        {s.song.patterns[pattern].map((lane, t) =>
          lane.map((step, i) => (
            <i
              key={t * 16 + i}
              style={{ background: s.step === i ? '#fff' : step ? colors[t] : undefined }}
            />
          )),
        )}
      </span>
    </button>
  )
}

const pages = [
  ['Sound', 'Sound', AudioLines],
  ['Shape', 'Shape', Spline],
  ['Sequencer', 'Steps', Grid2X2],
  ['Effects', 'Effects', SlidersHorizontal],
] as const

export function PhoneStudio({ wide }: { wide: boolean }) {
  const full = wide && s.fullKeys
  return (
    <>
      <nav className="phone-nav" aria-label="Instrument views">
        {pages.map(([page, name, Icon]) => (
          <button key={page} aria-pressed={!full && s.page === page} onClick={() => switchPage(page)}>
            <Icon />
            {page === 'Shape' && s.sampleSelected ? 'Trim' : name}
          </button>
        ))}
        <button disabled={!canUndo()} onClick={() => undo()}>
          <Undo2 /> Undo
        </button>
      </nav>
      <div className={'phone-studio' + (full ? ' full-keys' : '')}>
        {!full && (
          <div className="phone-module">
            {s.page === 'Sound' && <Source phone />}
            {s.page === 'Shape' && (s.sampleSelected ? <SampleTrim /> : <Modulators />)}
            {s.page === 'Effects' && <Effects />}
            {s.page === 'Sequencer' && <Grid phone />}
          </div>
        )}
        <Keyboard
          octaves={full ? 2 : 1}
          controls={
            <div className="phone-strip">
              <InstrumentPicker />
              <ArpControls key={s.sampleSelected ? s.slot : s.part} />
              {s.writer ? <WriteMode /> : <PatternMonitor />}
              {full && s.writer && (
                <button className="wide-done" onClick={finishWriting}>
                  Done
                </button>
              )}
              <div className="phone-octave">
                <OctaveControls />
              </div>
              {wide && (
                <button
                  aria-label={full ? 'Restore editor' : 'Expand keyboard'}
                  onClick={() => {
                    s.fullKeys = !full
                    notify()
                  }}
                >
                  {full ? <Minimize2 /> : <Maximize2 />}
                </button>
              )}
            </div>
          }
        />
      </div>
    </>
  )
}
