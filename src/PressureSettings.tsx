import { useRef, useState, type PointerEvent } from 'react'
import { Fingerprint } from 'lucide-react'
import { MenuSelect } from './controls.tsx'
import { followPressure, response, responses, setResponse, type Reading } from './pressure.ts'
import { touch } from './layout.ts'

export function PressureSettings() {
  const [index, choose] = useState(response)
  const [level, setLevel] = useState<Reading>()
  const [held, hold] = useState(false)
  const active = useRef<number | null>(null)
  const prompt = touch ? 'Slide up to test aftertouch' : 'Press here to test'
  const end = (e: PointerEvent) => {
    if (active.current !== e.pointerId) return
    active.current = null
    hold(false)
  }
  return (
    <section className="pressure-settings">
      <div>
        <Fingerprint size={18} />
        <strong>Pressure</strong>
        <MenuSelect
          label="Pressure response"
          list={responses}
          index={index}
          select={(n) => {
            choose(n)
            setResponse(n)
            setLevel(undefined)
          }}
        />
      </div>
      {index > 0 && (
        <>
          <button
            className="pressure-test"
            aria-label="Test pressure"
            onPointerDown={(e) => {
              if (e.button !== 0 || active.current !== null) return
              e.preventDefault()
              active.current = e.pointerId
              e.currentTarget.setPointerCapture(e.pointerId)
              hold(true)
              setLevel(followPressure(e.nativeEvent, setLevel))
            }}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
          >
            <i style={{ width: held && level ? level.value * 100 + '%' : '0%' }} />
            <span>{held ? level?.source ?? 'No pressure signal' : prompt}</span>
            <b>{held && level ? Math.round(level.value * 100) + '%' : '—'}</b>
          </button>
          <p>
            {touch
              ? 'Tap lower on a key to play louder. Slide up for aftertouch and back to ease off. A pressure-sensitive pen can also vary the Punch FX mix.'
              : 'Click and press deeper on a Force Touch trackpad for more Punch FX. Assign Aftertouch to shape held notes. Key position sets velocity.'}
          </p>
        </>
      )}
    </section>
  )
}
