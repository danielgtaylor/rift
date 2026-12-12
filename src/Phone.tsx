import { useState } from 'react'
import { AudioLines, Grid2X2, SlidersHorizontal, Spline, Maximize2, Minimize2, Minus, Plus } from 'lucide-react'
import { state as s, activePattern, notify, changeOctave, keyOctave } from './store.ts'
import { colors, patterns } from './model.ts'
import { Grid } from './Grid.tsx'
import { Source, Modulators, Effects, SampleTrim } from './Panels.tsx'
import { Keyboard, InstrumentPicker } from './Keyboard.tsx'

function switchPage(page: typeof s.page) {
  s.focus = false
  s.page = page
  notify()
}

export function PatternMonitor({ onOpen }: { onOpen?: () => void }) {
  const pattern = activePattern()
  return (
    <button
      className="mini-grid"
      aria-label="Show playing pattern"
      onClick={() => {
        onOpen?.()
        switchPage('Sequencer')
      }}
    >
      <b>{patterns[pattern]}</b>
      <span>
        {s.song.patterns[pattern].map((lane, t) =>
          lane.map((step, i) => (
            <i key={t * 16 + i} style={{ background: s.step === i ? '#fff' : step ? colors[t] : undefined }} />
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
  const [expanded, setExpanded] = useState(false)
  const full = wide && expanded
  return (
    <>
      <nav className="phone-nav" aria-label="Instrument views">
        {pages.map(([page, name, Icon]) => (
          <button
            key={page}
            aria-pressed={!full && s.page === page}
            onClick={() => {
              setExpanded(false)
              switchPage(page)
            }}
          >
            <Icon />
            {page === 'Shape' && s.sampleSelected ? 'Trim' : name}
          </button>
        ))}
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
              <PatternMonitor onOpen={() => setExpanded(false)} />
              <div className="phone-octave">
                <button aria-label="Octave down" onClick={() => changeOctave(-1)}>
                  <Minus />
                </button>
                <b>Oct {keyOctave()}</b>
                <button aria-label="Octave up" onClick={() => changeOctave(1)}>
                  <Plus />
                </button>
              </div>
              {wide && (
                <button
                  aria-label={full ? 'Restore editor' : 'Expand keyboard'}
                  onClick={() => setExpanded(!full)}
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
