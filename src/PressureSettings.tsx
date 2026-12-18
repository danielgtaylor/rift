import { useRef, useState, type PointerEvent } from 'react'
import { Fingerprint } from 'lucide-react'
import { MenuSelect } from './controls.tsx'
import {
  estimateTouch,
  setEstimateTouch,
  followPressure,
  response,
  responses,
  setResponse,
  type Reading,
} from './pressure.ts'
import { touch } from './layout.ts'

export function PressureSettings() {
  const [estimate, enable] = useState(estimateTouch)
  const [index, choose] = useState(response)
  const [level, setLevel] = useState<Reading>()
  const [held, hold] = useState(false)
  const active = useRef<number | null>(null)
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
          {touch && (
            <label className="touch-estimate">
              <input
                type="checkbox"
                checked={estimate}
                onChange={(e) => {
                  enable(e.target.checked)
                  setEstimateTouch(e.target.checked)
                  setLevel(undefined)
                }}
              />
              Estimate pressure from finger size
            </label>
          )}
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
            <span>{!held ? 'Press here to test' : level ? level.source : 'No pressure signal'}</span>
            <b>{held && level ? Math.round(level.value * 100) + '%' : '—'}</b>
          </button>
          <p>
            {touch
              ? estimate
                ? 'Try rolling onto the pad of your finger.'
                : 'Use a pressure-sensitive pen or enable finger size above.'
              : 'Click and press deeper on a Force Touch trackpad.'}{' '}
            Press deeper for more Punch FX. Assign Aftertouch to shape held notes. Key position sets velocity.
          </p>
        </>
      )}
    </section>
  )
}
