import { useEffect, useReducer } from 'react'
import { Smartphone } from 'lucide-react'
import { tilt } from './motion.ts'
import { MenuSelect } from './controls.tsx'
import { notify } from './store.ts'

const ranges = [0, 2, 7, 12]
export function TiltSettings() {
  // Only this small meter re-renders for each sensor reading.
  const [, refresh] = useReducer((n) => n + 1, 0)
  useEffect(() => {
    tilt.onChange = refresh
    return () => {
      tilt.onChange = undefined
    }
  }, [])
  const state = tilt.status
  // The keyboard marks the tilt once it is on.
  useEffect(notify, [state])
  const enabled = state === 'on' || state === 'waiting'
  return (
    <section className="tilt-settings">
      <div>
        <Smartphone size={17} />
        <strong>Tilt</strong>
        <div className="spacer" />
        {state === 'on' && (
          <button className="soft" onClick={() => tilt.center()}>
            Recenter
          </button>
        )}
        <button
          className="soft"
          aria-pressed={enabled}
          disabled={state === 'asking'}
          onClick={() => (enabled ? tilt.stop() : tilt.enable())}
        >
          {enabled ? 'Turn off' : state === 'asking' ? 'Requesting…' : 'Enable tilt'}
        </button>
      </div>
      {state === 'on' && (
        <div>
          <div className="xy-field">
            <i style={{ left: 50 - tilt.x * 46 + '%', top: 50 - tilt.y * 46 + '%' }} />
          </div>
          <MenuSelect
            label="Tilt bend range"
            list={['Bend off', 'Bend ±2 st', 'Bend ±7 st', 'Bend ±12 st']}
            index={ranges.indexOf(tilt.range)}
            select={(i) => {
              tilt.range = ranges[i]
              if (!tilt.range) tilt.velocity = true
              tilt.update()
            }}
          />
          <button
            className="soft"
            aria-pressed={tilt.velocity}
            onClick={() => {
              tilt.velocity = !tilt.velocity
              if (!tilt.velocity && !tilt.range) tilt.range = 2
              tilt.update()
            }}
          >
            Velocity {tilt.velocity ? 'on' : 'off'}
          </button>
        </div>
      )}
      <p>
        {state === 'missing'
          ? 'No motion detected. Try Safari over HTTPS on a phone or tablet.'
          : state === 'denied'
            ? 'Motion access was denied. Allow motion in your browser to try again.'
            : state === 'waiting'
              ? 'Hold the device in your playing position…'
              : state === 'on'
                ? [
                    tilt.range ? 'Left bends up, right bends down.' : '',
                    tilt.velocity ? 'Lean forward for louder strikes, back for softer.' : '',
                  ].join(' ')
                : 'Tilt to bend held notes and vary key velocity. Hold your device comfortably when you enable it.'}
      </p>
    </section>
  )
}
