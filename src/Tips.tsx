import { useLayoutEffect, useRef, useState } from 'react'
import { CircleHelp, Pause, Play, Square, X } from 'lucide-react'
import { sampleWav } from './clip.ts'
import { useDialogFocus } from './dialog-focus.ts'
import {
  exampleAudio,
  ExamplePlayer,
  exampleRate,
  examples,
  type Side,
  type SoundTopic,
  type Topic,
} from './examples.ts'
import { notify, play, state as s } from './store.ts'

const topics: Topic[] = ['Cutoff', 'Resonance', 'Attack', 'FX mix', 'Chain']

const recording = () => !!(s.capture || s.recording || s.countdown || s.take)

export function TipsButton({ topic }: { topic: Topic }) {
  const busy = recording()
  const label = topic + ' tips'
  return (
    <button
      type="button"
      className="tips-button"
      title={busy ? 'Finish recording to open tips' : label + ' · What does this do?'}
      aria-label={label}
      aria-haspopup="dialog"
      disabled={busy}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === ' ') e.stopPropagation()
        if (e.key === 'Enter' && e.repeat) e.preventDefault()
      }}
      onClick={(e) => {
        e.currentTarget.focus({ preventScroll: true })
        s.tip = topic
        notify()
      }}
    >
      <CircleHelp aria-hidden="true" />
      <span>Tips</span>
    </button>
  )
}

// Illustrate the filter response, volume envelope or delay taps. The
// outlines stay visible with sound off and don't use project settings.
function Diagram({ topic, side }: { topic: SoundTopic; side: Side }) {
  const shapes = {
    Cutoff: ['M0 14 H30 C50 14 49 49 80 49 H160', 'M0 14 H109 C134 14 130 49 160 49'],
    Resonance: ['M0 24 H70 C98 24 102 49 143 49 H160', 'M0 24 H57 C76 24 74 5 85 5 S93 49 139 49 H160'],
    Attack: ['M0 50 L5 8 L30 15 H116 Q130 50 160 50', 'M0 50 L84 8 L105 15 H116 Q130 50 160 50'],
    'FX mix': [
      'M0 50 L6 6 Q12 50 43 50 H160',
      'M0 50 L6 6 Q12 50 43 50 H54 L60 17 Q66 50 97 50 H108 L114 33 Q120 50 151 50 H160',
    ],
  }
  const curve = shapes[topic][side]
  return (
    <svg className="tips-graph" viewBox="0 0 160 54" aria-hidden="true">
      <path d={curve + ' V54 H0 Z'} fill="currentColor" opacity=".13" />
      <path d={curve} fill="none" stroke="currentColor" strokeWidth="2.4" />
    </svg>
  )
}

function SoundExample({ topic }: { topic: SoundTopic }) {
  const { description, labels, settings } = examples[topic]
  const [active, setActive] = useState<Side | null>(null)
  const [error, setError] = useState(false)
  const [player] = useState(() => new ExamplePlayer())
  const first = useRef<HTMLButtonElement>(null)
  const focusAfterPause = useRef(false)
  const reason = recording()
    ? 'Finish recording to compare sounds.'
    : !s.song.volume
      ? 'Rift is muted. Raise the volume to compare sounds.'
      : ''
  const playingSong = s.playing
  function pause() {
    if (!s.playing || recording()) return
    focusAfterPause.current = true
    play()
  }
  useLayoutEffect(() => {
    if (focusAfterPause.current) first.current?.focus()
    focusAfterPause.current = false
  }, [playingSong])
  function stop() {
    player.stop()
    setActive(null)
  }
  useLayoutEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('blur', stop)
    window.addEventListener('pagehide', stop)
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      window.removeEventListener('blur', stop)
      window.removeEventListener('pagehide', stop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [reason, playingSong, s.song, s.song.volume])

  function toggle(side: Side) {
    stop()
    if (active === side || reason || s.playing || document.hidden) return
    setError(false)
    const data = exampleAudio(topic, side, s.song.volume)
    setActive(side)
    player.play(sampleWav(data, exampleRate), (failed) => {
      setError(failed)
      setActive(null)
    })
  }
  return (
    <>
      <p>{description}</p>
      <div className="tips-pair">
        {([0, 1] as const).map((side) => {
          const playing = active === side
          const name = side ? 'B' : 'A'
          return (
            <button
              key={side}
              ref={side === 0 ? first : undefined}
              className="tips-sound"
              disabled={!!reason || playingSong}
              data-playing={playing}
              aria-label={
                (playing ? 'Stop ' : 'Play ') + name + ' · ' + labels[side] + ' · ' + settings[side]
              }
              onClick={() => toggle(side)}
            >
              <b>{labels[side]}</b>
              <small>{settings[side]}</small>
              <Diagram topic={topic} side={side} />
              <span>
                {playing ? <Square /> : <Play />}
                {playing ? 'Stop' : 'Play'} {name}
              </span>
            </button>
          )
        })}
      </div>
      {reason ? (
        <small role="status">{reason}</small>
      ) : playingSong ? (
        <button className="soft tips-pause" onClick={pause}>
          <Pause /> Pause playback to compare sounds
        </button>
      ) : error ? (
        <small role="status">Could not play the example. Try again.</small>
      ) : (
        <small>
          {active !== null
            ? 'Playing ' + (active ? 'B' : 'A') + ' · ' + labels[active]
            : 'Same cello recording in both examples. Your project stays unchanged.'}
        </small>
      )}
    </>
  )
}

function ChainExample() {
  const [mode, setMode] = useState('Edit B')
  const [bar, setBar] = useState(0)
  const loop = mode === 'Loop B'
  const order = loop ? ['B'] : ['A', 'A', 'B']
  const editing = mode === 'Follow' ? order[bar] : 'B'
  return (
    <>
      <p>Try a silent example. Advance the playhead one bar at a time.</p>
      <div className="tips-chain">
        <div className="tips-bars" aria-hidden="true">
          {order.map((pattern, i) => (
            <b key={i} data-current={bar === i}>
              {pattern}
            </b>
          ))}
        </div>
        <div role="status">
          <b>Editing {editing}</b>
          <span>
            Playhead {order[bar]} · {bar + 1}/{order.length}
          </span>
          <span>Export · {order.join(' → ')}</span>
        </div>
      </div>
      <div className="tips-modes" role="group" aria-label="Example grid mode">
        {['Edit B', 'Follow', 'Loop B'].map((name) => (
          <button
            key={name}
            className="soft"
            aria-pressed={mode === name}
            onClick={() => {
              if (name === 'Loop B') setBar(0)
              setMode(name)
            }}
          >
            {name}
          </button>
        ))}
        <button className="soft" disabled={loop} onClick={() => setBar((bar + 1) % order.length)}>
          Next bar
        </button>
      </div>
      <small>
        {loop
          ? 'Loop B plays and exports just B. Turn Chain back on to restore the order.'
          : mode === 'Follow'
            ? 'Follow moves the grid with the playhead. Export still includes all three bars.'
            : 'The grid stays on B while the chain plays. Export still includes all three bars.'}
      </small>
    </>
  )
}

export function closeTips() {
  s.tip = null
  notify()
}

export function Tips() {
  const panel = useDialogFocus()
  const topic = s.tip!
  return (
    <div
      className="backdrop tips-backdrop"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeTips()
      }}
    >
      <div
        className="dialog tips-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tips-title"
        ref={panel}
      >
        <header>
          <h2 id="tips-title">
            <CircleHelp />
            What does this do?
          </h2>
          <div className="spacer" />
          <button aria-label="Close tips" title="Close tips (Esc)" onClick={closeTips}>
            <X />
          </button>
        </header>
        <div className="tips-topics" role="group" aria-label="Example control">
          {topics.map((name) => (
            <button
              key={name}
              aria-pressed={name === topic}
              onClick={() => {
                s.tip = name
                notify()
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {topic === 'Chain' ? <ChainExample /> : <SoundExample key={topic} topic={topic} />}
      </div>
    </div>
  )
}
