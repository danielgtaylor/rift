import { TipsButton } from './Tips.tsx'
import { lfoValue, lfoShapes, lfoColors } from './modulation.ts'
import { instrument, patchNames } from './patches.ts'
import { basicPosition, basicShapes, isBasic, morphWave, noiseWave, pulseWave, sineWave } from './basic.ts'
import { RouteButton } from './Routing.tsx'
import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import { Maximize2, Minimize2, Layers, Activity, ChevronLeft, ChevronRight } from 'lucide-react'
import { audio, rate, sampleData } from './audio.ts'
import {
  clamp,
  initPart,
  jpWave,
  voiceModes,
  shapes,
  synthCount,
  filterTypes,
  celloWave,
  guitarWave,
  pianoWave,
  type Osc,
  type Patch,
} from './model.ts'
import { wave, waveBank } from './sound.ts'
import { padTable, padWave } from './wavetable.ts'
import { state as s, currentPart, mark, gesture, changed, edit, notify } from './store.ts'
import { drag, MenuSelect, Slider } from './controls.tsx'

// Graphs draw when the engine reports a sound, the page renders or their size
// changes. One that can move in silence says so itself.
function useCanvas(
  draw: (c: CanvasRenderingContext2D, w: number, h: number, time: number) => void,
  moving?: () => boolean,
) {
  const ref = useRef<HTMLCanvasElement>(null),
    fn = useRef(draw),
    motion = useRef(moving),
    wake = useRef(() => {})
  fn.current = draw
  motion.current = moving
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext('2d')!
    let id = 0,
      last = 0,
      w = 0,
      h = 0
    const paint = (t: number) => {
      last = t
      const dpr = Math.min(2, window.devicePixelRatio),
        width = Math.round(w * dpr),
        height = Math.round(h * dpr)
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      c.clearRect(0, 0, w, h)
      fn.current(c, w, h, t / 1000)
    }
    const tick = (t: number) => {
      id = 0
      if (!w || !h) return
      // Steps and knobs also render the page between two reports.
      if (t - last < 30) wake.current()
      else paint(t)
    }
    wake.current = () => {
      id ||= requestAnimationFrame(tick)
    }
    // Resizing clears a canvas, so draw again before the browser shows it.
    const observer = new ResizeObserver(() => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (w && h) paint(performance.now())
    })
    observer.observe(canvas)
    const stop = audio.subscribeVisual(() => {
      if (audio.visual.sounding || motion.current?.()) wake.current()
    })
    return () => {
      stop()
      observer.disconnect()
      cancelAnimationFrame(id)
    }
  }, [])
  useEffect(() => wake.current())
  return ref
}

const trace = new Float32Array(2048)
let energy = 0
export function Scope() {
  const ref = useCanvas((c, w, h) => {
    if (audio.analyser) audio.analyser.getFloatTimeDomainData(trace)
    else trace.fill(0)
    let peak = 0
    for (let i = 0; i < trace.length; i += 3) peak = Math.max(peak, Math.abs(trace[i]))
    energy = audio.analyser ? Math.max(peak, 0.82 * energy) : 0
    c.beginPath()
    for (let i = 0; i < w; i++) {
      const y = h * 0.39 + trace[Math.floor((i * 1536) / w)] * h * 0.55
      c.lineTo(i, y)
    }
    c.lineWidth = 1.35
    c.strokeStyle = '#62efda'
    c.shadowColor = '#28edcc'
    c.shadowBlur = 5
    c.stroke()
    c.shadowBlur = 0
    for (let i = 0; i < 34; i++) {
      c.fillStyle = i / 34 < energy ? (i > 28 ? '#ffb365' : '#4ae2c4') : '#333b44'
      c.fillRect((i * w) / 34, h - 5, w / 34 - 1.5, 4)
    }
  })
  return <canvas ref={ref} className="scope" title="Live output · Peak level" />
}

const morphLabels = basicShapes.slice(0, 4)
const noiseLabels = ['White', 'Pink']
function waveScale(id: number, w: number, h: number) {
  if (h <= 94 || w <= 282 || (id !== noiseWave && id !== morphWave)) return
  // Leave room for the view controls at the bottom right on phones.
  const labels = id === noiseWave ? noiseLabels : morphLabels
  return { start: 26, width: Math.min(w - 134, id === noiseWave ? 128 : 264), labels }
}
function guide(
  c: CanvasRenderingContext2D,
  h: number,
  scale: NonNullable<ReturnType<typeof waveScale>>,
  z: number,
) {
  const { start, width, labels } = scale
  c.font = '600 10px Inter, sans-serif'
  c.textAlign = 'center'
  c.lineWidth = 2
  c.strokeStyle = '#374553'
  c.beginPath()
  c.moveTo(start, h - 8)
  c.lineTo(start + width, h - 8)
  c.stroke()
  for (let i = 0; i < labels.length; i++) {
    const x = start + (width * i) / (labels.length - 1)
    c.fillStyle = i === Math.round(z * (labels.length - 1)) ? '#72ffe2' : '#a0acbb'
    c.fillText(labels[i], x, h - 15)
    c.fillRect(x - 1, h - 10, 2, 4)
  }
  c.fillStyle = '#67ffdc'
  c.beginPath()
  c.arc(start + width * z, h - 8, 3, 0, Math.PI * 2)
  c.fill()
}

function surface(c: CanvasRenderingContext2D, w: number, h: number, osc: Osc, flat: boolean, t: number) {
  const pad = osc.wave - padWave
  const source = pad >= 0 ? s.song.tracks[synthCount + pad] : undefined
  const table = source && padTable(pad, source, sampleData(source.sample), rate)
  // The first look at a wave builds its bank.
  waveBank(osc.wave)
  const noise = osc.wave === noiseWave
  const ruler = waveScale(osc.wave, w, h)
  const top = h > 158 && isBasic(osc.wave) ? 42 : 28,
    height = h - top - (ruler ? 22 : 0),
    live =
      s.playing || s.keys.size || audio.visual.held[s.part]?.length ? audio.visual.parts[s.part] : undefined,
    z = live?.positions[s.osc] ?? osc.position,
    warp = live?.warp[s.osc] ?? osc.warp
  const jp = osc.wave === jpWave
  const rows = noise ? 9 : jp ? 6 : 38
  const phase = s.playing || s.keys.size ? Math.sin(t * 3) * energy * 0.025 : 0
  const scale = Math.min(2, w / 490)
  const path = (d: number, selected = false) => {
    const p = new Path2D()
    const center = flat ? top + height * 0.5 : top + height * (0.72 - d * 0.48)
    const start = flat ? 0 : w * (0.038 + d * 0.17)
    const width = flat ? w : w * (0.79 - d * 0.033)
    const amp = height * (flat ? 0.37 : 0.213)
    const n = Math.ceil(width / 1.4)
    // The guitar is a multisample. Show the actual post-cabinet signal over the tone preview.
    const trace = selected && osc.wave === guitarWave ? live?.ampTrace : undefined
    let firstY = 0
    for (let k = 0; k <= n; k++) {
      const x = k / n
      const signal = jp
        ? jpSaw(x, d, selected, z, live?.phases, s.osc, osc.detune)
        : trace && live
          ? clamp(
              trace[(live.ampHead + Math.floor(x * (trace.length - 1))) % trace.length] * 1.33,
              -1.14,
              1.14,
            )
          : wave(osc.wave, x + phase, d, warp, table)
      const y = center - (noise ? clamp(signal * 0.76, -1, 1) : signal) * amp
      if (k === 0) firstY = y
      p.lineTo(start + width * x, y)
    }
    return { p, start, end: start + width, center, amp, firstY }
  }
  const light = c.createRadialGradient(w * 0.43, h * 0.53, 0, w * 0.43, h * 0.53, w * 0.52)
  light.addColorStop(0, '#0c676e44')
  light.addColorStop(1, '#10273800')
  c.fillStyle = light
  c.fillRect(0, 0, w, h)
  if (!flat) {
    for (let j = rows; j >= 0; j--) {
      const d = j / rows,
        { p, start, end, center, amp } = path(d)
      const sh = new Path2D(p)
      sh.lineTo(end, center + amp)
      sh.lineTo(start, center + amp)
      c.fillStyle = 'rgba(6,20,32,0.18)'
      c.fill(sh)
      c.strokeStyle = 'hsla(' + (168 + d * 60) + ',95%,' + (55 + d * 10) + '%,' + (0.9 - d * 0.15) + ')'
      c.lineWidth = 1.15 * scale
      c.stroke(p)
    }
  }
  const { p, start, firstY } = path(z, true)
  c.save()
  c.lineWidth = 2.6 * scale
  c.lineJoin = 'round'
  c.shadowBlur = 12 * scale
  c.shadowColor = '#19ffce'
  c.strokeStyle = '#18edd4'
  c.stroke(p)
  c.stroke(p)
  c.lineWidth = 1.6 * scale
  c.strokeStyle = '#c3fff5'
  c.stroke(p)
  c.beginPath()
  c.arc(start, firstY, 3.3 * scale, 0, Math.PI * 2)
  c.fillStyle = '#e0fff9'
  c.fill()
  c.shadowBlur = 0
  if (ruler) guide(c, h, ruler, z)
  c.restore()
}

// Stacked mode shows each oscillator at its current phase. The bright
// trace is their sum, aligned to the center saw so the beating is visible.
function jpSaw(
  x: number,
  row: number,
  sum: boolean,
  mix: number,
  phases: Float64Array | undefined,
  osc: number,
  detune: number,
) {
  const base = osc * 8
  const voice = Math.round(row * 6)
  let y = 0
  for (let i = sum ? 0 : voice; i <= (sum ? 6 : voice); i++) {
    const offset = phases ? phases[base + i] - phases[base + 3] : (i - 3) * detune * 0.29
    const u = x + offset
    y += (1 - 2 * (u - Math.floor(u))) * (i === 3 ? 1 : mix)
  }
  return sum ? y / Math.sqrt(1 + 6 * mix * mix) : y
}

function waveHint(id: number) {
  if (id === jpWave) return 'Drag up to mix in six detuned saws · Sideways for stereo width'
  if (id >= padWave) return 'Drag up to scan the linked sample · Sideways for warp'
  if (id === guitarWave) return 'Drag up for tone · Sideways for amp gain · Play softly to palm mute'
  if (id === celloWave) return 'Drag up for tone · Sideways for the bite of the bow'
  if (id === pianoWave) return 'Drag up for tone · Sideways for felt damping'
  if (id === noiseWave) return 'Drag up from white to pink noise · Drag right to hold each sample longer'
  if (id === morphWave) return 'Drag up through sine, triangle, saw and square · Sideways for warp'
  if (id === pulseWave) return 'Drag up for a wider pulse · Sideways for warp'
  if (isBasic(id)) return 'Drag up to shift phase · Sideways for warp'
  return 'Drag up for wavetable position · Sideways for warp'
}

export function Table() {
  const patch = currentPart(),
    osc = patch.oscs[s.osc]
  const pad = osc.wave - padWave
  const [flat, setFlat] = useState(false)
  const ref = useCanvas((c, w, h, t) => surface(c, w, h, osc, flat, t))
  function start(e: PE) {
    if (e.button !== 0) return
    const { position, warp } = osc
    const begin = gesture()
    const { left, bottom, width: w, height: h } = e.currentTarget.getBoundingClientRect()
    const set = (scan: number, bend: number) => {
      if (scan === osc.position && bend === osc.warp) return
      begin()
      osc.position = scan
      osc.warp = bend
      changed()
    }
    const ruler = waveScale(osc.wave, w, h)
    if (ruler && bottom - e.clientY <= 30 && e.clientX - left <= ruler.start + ruler.width + 24) {
      // Tap a name for an exact shape or scrub between names without changing Warp.
      const divisions = ruler.labels.length - 1
      const at = (x: number) => clamp((x - left - ruler.start) / ruler.width)
      const start = at(e.clientX)
      const snap = Math.round(start * divisions) / divisions
      set(Math.abs(start - snap) * ruler.width < 21 ? snap : start, warp)
      drag(e, (x) => {
        if (Math.abs(x) > 3) set(at(e.clientX + x), warp)
      })
      return
    }
    drag(e, (x, y) => set(clamp(position - y / h), clamp(warp + x / w)))
  }
  const partName = s.part ? 'Bass' : 'Lead'
  const patchIndex = patchNames.indexOf(patch.name)
  const selectPatch = (i: number) => {
    if (i === patchNames.length) return
    edit(() => {
      if (i === -1) initPart(s.song, s.part)
      else s.song.parts[s.part] = instrument(i)
      s.osc = 0
    })
    if (!s.playing)
      audio.send('note', {
        part: s.part,
        note: s.part ? 36 : 60,
        id: 'preview',
        velocity: 0.8,
        duration: 0.53,
      })
  }
  const cycle = (delta: number) =>
    selectPatch(
      ((patchIndex < 0 && delta < 0 ? 0 : patchIndex) + delta + patchNames.length) % patchNames.length,
    )
  return (
    <div className={'graph surface ' + (s.focus ? 'focus' : '')}>
      <canvas ref={ref} title={waveHint(osc.wave)} onPointerDown={start} />
      <div className="overlay">
        <MenuSelect
          label="Wavetable"
          caption={pad >= 0 ? 'Pad ' + (pad + 1) : 'Wave'}
          group={
            <>
              <optgroup label="Basic Shapes">
                {basicShapes.map((name, i) => (
                  <option key={name} value={sineWave + i}>
                    {name}
                  </option>
                ))}
              </optgroup>
              <option value={jpWave}>JP Super Saw</option>
              <optgroup label="Sample pads">
                {s.song.tracks.slice(synthCount).map((t, i) => (
                  <option key={i} value={padWave + i}>
                    Pad {i + 1} · {t.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Wavetables & instruments">
                {shapes.slice(0, sineWave).map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </optgroup>
            </>
          }
          list={[]}
          index={osc.wave}
          select={(i) =>
            edit(() => {
              osc.wave = i
              if (i === jpWave) {
                osc.position = 0.72
                osc.warp = 0.72
                osc.detune = 0.43
              } else if (isBasic(i)) {
                osc.position = basicPosition(i)
                osc.warp = 0
              }
            })
          }
        >
          {pad >= 0 ? s.song.tracks[synthCount + pad].name : shapes[osc.wave]}
        </MenuSelect>
        <div className="spacer" />
        <div className="instrument">
          <button onClick={() => cycle(-1)} title={'Previous ' + partName + ' sound'}>
            <ChevronLeft />
          </button>
          <MenuSelect
            label={partName + ' sound'}
            caption={partName + ' sound'}
            group={
              <>
                <optgroup label="Resets this synth, effects and aftertouch">
                  <option value={-1}>Init · New sound</option>
                </optgroup>
                {patchIndex < 0 && (
                  <option hidden disabled value={patchNames.length}>
                    Current sound
                  </option>
                )}
              </>
            }
            list={patchNames}
            index={patchIndex >= 0 ? patchIndex : patchNames.length}
            select={selectPatch}
          >
            {patch.name}
          </MenuSelect>
          <button onClick={() => cycle(1)} title={'Next ' + partName + ' sound'}>
            <ChevronRight />
          </button>
        </div>
        <button title="Toggle 2D / 3D view" onClick={() => setFlat(!flat)}>
          {flat ? <Activity /> : <Layers />}
          <span>{flat ? '2D' : '3D'}</span>
        </button>
        <button
          title={s.focus ? 'Exit full view' : 'Expand waveform'}
          onClick={() => {
            s.focus = !s.focus
            notify()
          }}
        >
          {s.focus ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
    </div>
  )
}

function VoiceMode() {
  const p = currentPart()
  const mode = p.mode ?? 'Poly'
  return (
    <>
      <MenuSelect
        label="Voice mode"
        list={[...voiceModes]}
        index={voiceModes.indexOf(mode)}
        select={(i) =>
          edit(() => {
            p.mode = voiceModes[i]
            p.glide ??= 0.09
          })
        }
      />
      {mode === 'Poly' ? (
        <span className="handles-hint">Drag the handles</span>
      ) : (
        <div className="voice-glide">
          <Slider label="Glide" value={p.glide ?? 0} set={(v) => (p.glide = v)} reset={0.09}
            format={n => Math.round(n * 1000) + ' ms'} scale={1000} unit="ms" />
        </div>
      )}
    </>
  )
}

function envelopeHandles(e: Patch['env'], w: number) {
  const attack = (0.06 + 0.3 * Math.sqrt(e.attack / 2)) * w
  const decay = attack + (0.06 + 0.23 * Math.sqrt(e.decay / 3)) * w
  const release = w * (0.96 - 0.28 * Math.sqrt(e.release / 4))
  return [attack, decay, release]
}

export function ModGraph() {
  const tab = s.modTab,
    f = currentPart().filter,
    e = currentPart().env,
    index = Math.max(0, tab - 2),
    l = currentPart().lfos[index],
    color = lfoColors[index]
  const xcut = Math.log(f.cutoff / 30) / Math.log(600)
  const spectrum = useRef(new Uint8Array(1024))
  // LFOs keep running while stopped. Ask for their reports while one is open,
  // and redraw its marker only when it moves.
  useEffect(() => {
    audio.watch(tab >= 2)
    return () => audio.watch(false)
  }, [tab])
  const drawnCycle = useRef(0)
  const lfoMoved = () =>
    tab >= 2 && (audio.visual.parts[s.part]?.cycles[index] ?? 0) !== drawnCycle.current
  const ref = useCanvas((c, w, h) => {
    const top = 37,
      bottom = h - 22,
      height = bottom - top
    const live = audio.visual.parts[s.part]
    const coords: number[][] = []
    let envPoints: number[][] = []
    c.font = '10px Inter, sans-serif'
    c.fillStyle = '#848299'
    let node = 0
    if (tab === 0) {
      const cut = xcut * w
      if (audio.analyser) {
        const bins = spectrum.current
        audio.analyser.getByteFrequencyData(bins)
        c.fillStyle = '#b392ff33'
        for (let x = 0; x < w; x += 4) {
          const hz = 30 * 600 ** (x / w)
          const bin = (hz * bins.length) / 24000
          const i = Math.floor(bin)
          const power = (bins[i] + (bins[i + 1] - bins[i]) * (bin - i)) / 255
          const bar = power * height * 0.76
          c.fillRect(x, bottom - bar, 2.7, bar)
        }
      }
      for (let i = 0; i <= w; i++) {
        const d = (i - cut) / w
        const res = f.resonance * 0.44 * Math.exp(-((d / 0.058) ** 2))
        const v =
          1 / (1 + Math.exp((d - 0.053) * (f.type === 1 || f.type >= 5 ? (f.type === 6 ? 31 : 39) : 24)))
        const value =
          [v, v, 1 - v, Math.exp(-((d / 0.135) ** 2)), 1 - Math.exp(-((d / 0.105) ** 2))][f.type] ?? v
        const y = bottom - height * (value * 0.64 + res)
        coords.push([i, y])
      }
      node = Math.round(cut)
      c.fillStyle = '#9493ac'
      for (const [n, label] of [
        [50, '50'],
        [100, '100'],
        [500, '500'],
        [1000, '1k'],
        [5000, '5k'],
        [10000, '10k'],
      ] as const) {
        const x = (w * Math.log(n / 30)) / Math.log(600)
        c.fillText(label, x - 6, h - 7)
      }
      if (s.playing || s.keys.size) {
        const hz = live?.cutoff || f.cutoff
        c.fillStyle = '#c09aff88'
        c.fillRect((w * Math.log(hz / 30)) / Math.log(600), top, 1, height)
      }
    } else if (tab === 1) {
      const [a, d, r] = envelopeHandles(e, w)
      for (let i = 0; i <= w; i++) {
        const value =
          i < a
            ? i / a
            : i < d
              ? e.sustain + (1 - e.sustain) * (1 - (i - a) / (d - a)) ** 2
              : i < r
                ? e.sustain
                : e.sustain * (1 - (i - r) / (w - r)) ** 2
        coords.push([i, bottom - height * value * 0.9])
      }
      node = Math.round(d)
      const stops = [0, a, d, r, w]
      envPoints = (live?.voices ?? []).map((v) => [
        stops[v.stage] + (stops[v.stage + 1] - stops[v.stage]) * v.progress,
        bottom - height * v.level * 0.9,
      ])
      ;['A', 'D', 'S', 'R'].forEach((text, i) =>
        c.fillText(text, [a / 2, (d + a) / 2, (r + d) / 2, (w + r) / 2][i], h - 7),
      )
    } else {
      const cycle = live?.cycles[index] ?? 0
      drawnCycle.current = cycle
      const origin = Math.floor(cycle)
      if (l.shape === 5) {
        const step = w / l.steps.length
        for (let i = 0; i < l.steps.length; i++) {
          const value = l.steps[i]
          c.fillStyle =
            i === Math.floor(((cycle + l.phase) % 1) * l.steps.length) ? color + '63' : color + '28'
          c.fillRect(step * i + 2, top + height * 0.5, step - 4, -value * height * 0.47)
          c.fillStyle = '#aaa3bd'
          c.fillText(String(i + 1), step * (i + 0.5) - 3, h - 6)
        }
      }
      for (let i = 0; i <= w; i++) {
        const phase = origin + Math.min(0.99999, i / w)
        const y = l.shape === 5 ? lfoValue(l, phase - l.phase) : lfoValue(l, phase)
        coords.push([i, top + height * (0.5 - y * 0.47)])
      }
      node = Math.floor(((cycle + (l.shape === 5 ? l.phase : 0)) % 1) * w)
      c.fillStyle = color + '60'
      c.fillRect(node, top, 1, height)
      if (l.shape !== 5) {
        c.fillStyle = '#9a92ab'
        c.fillText('0', 8, h - 7)
        c.fillText('½', w / 2 - 3, h - 7)
        c.fillText('1', w - 12, h - 7)
      }
    }
    const p = new Path2D()
    coords.forEach(([x, y]) => p.lineTo(x, y))
    const fill = new Path2D(p)
    fill.lineTo(w, bottom)
    fill.lineTo(0, bottom)
    const grad = c.createLinearGradient(0, top, 0, bottom)
    grad.addColorStop(0, color + '70')
    grad.addColorStop(1, '#9262ff09')
    c.fillStyle = grad
    c.fill(fill)
    c.shadowBlur = 9
    c.shadowColor = '#9959ff'
    c.strokeStyle = color
    c.lineWidth = 2
    c.stroke(p)
    if (tab === 1) {
      envelopeHandles(e, w).forEach((x, i) => {
        c.beginPath()
        c.arc(x, bottom - height * 0.9 * (i === 0 ? 1 : e.sustain), 5, 0, 2 * Math.PI)
        c.fillStyle = '#231b39'
        c.fill()
        c.strokeStyle = '#efdcff'
        c.lineWidth = 2
        c.stroke()
      })
    }
    const markers = tab === 1 ? envPoints : [coords[clamp(node, 0, coords.length - 1)]]
    for (const [x, y] of markers) {
      if (tab === 1 && envPoints.length) {
        c.fillStyle = color + '55'
        c.fillRect(x, top, 1.5, height)
        c.beginPath()
        c.arc(x, y, 10, 0, 2 * Math.PI)
        c.fillStyle = color + '40'
        c.fill()
      }
      c.beginPath()
      c.arc(x, y, 5, 0, 2 * Math.PI)
      c.fillStyle = envPoints.length ? '#fff' : color
      c.fill()
      c.lineWidth = 1.4
      c.strokeStyle = '#eee3ff'
      c.stroke()
    }
    c.shadowBlur = 0
  }, lfoMoved)
  const start = (ev: PE) => {
    const rect = ev.currentTarget.getBoundingClientRect()
    if (tab === 1) {
      const [a, d, r] = envelopeHandles(e, rect.width)
      const x = ev.clientX - rect.left
      const handle = x < (a + d) / 2 ? 'attack' : x < (d + r) / 2 ? 'decay' : 'release'
      const sustain = e.sustain
      let started = false
      drag(ev, (dx, dy) => {
        if (!started) {
          mark()
          started = true
        }
        const ratio = (pixels: number, base: number, span: number) =>
          clamp((pixels / rect.width - base) / span) ** 2
        if (handle === 'attack') e.attack = Math.max(0.001, 2 * ratio(a + dx, 0.06, 0.3))
        else if (handle === 'release') e.release = Math.max(0.01, 4 * ratio(r + dx, 0.96, -0.28))
        else {
          e.decay = Math.max(0.01, 3 * ratio(d - a + dx, 0.06, 0.23))
          e.sustain = clamp(sustain - dy / (0.9 * Math.max(1, rect.height - 59)))
        }
        changed()
      })
      return
    }
    mark()
    const adjust = (x: number, y: number) => {
      const nx = clamp((x - rect.left) / rect.width),
        ny = clamp((rect.bottom - y - 22) / (rect.height - 59))
      if (!tab) {
        f.cutoff = 30 * 600 ** nx
        f.resonance = clamp(
          (ny -
            (f.type === 2
              ? 0.14
              : f.type === 4
                ? 0
                : f.type === 1 || f.type >= 5
                  ? 0.568
                  : f.type === 3
                    ? 0.64
                    : 0.5)) /
            0.44,
        )
      }
      if (tab >= 2 && l.shape === 5) {
        const step = Math.min(l.steps.length - 1, Math.floor(nx * l.steps.length))
        l.steps[step] = clamp((ny - 0.5) / 0.47, -1, 1)
      } else if (tab >= 2) {
        l.phase = nx
        l.depth = ny
      }
      changed()
    }
    adjust(ev.clientX, ev.clientY)
    drag(ev, (_, __, e) => adjust(e.clientX, e.clientY))
  }
  return (
    <div className="graph modulation">
      <canvas
        ref={ref}
        onPointerDown={start}
        title={
          tab < 2
            ? [
                'Drag to set cutoff and resonance',
                'Drag the peak for attack, middle for decay and sustain, tail for release',
              ][tab]
            : l.shape === 5
              ? 'Paint the eight step values'
              : 'Drag to set phase and depth'
        }
      />
      <div className="overlay">
        {tab === 0 ? (
          <MenuSelect
            label="Filter type"
            list={filterTypes}
            index={f.type}
            select={(i) => edit(() => (f.type = i))}
          />
        ) : tab === 1 ? (
          <VoiceMode />
        ) : (
          <>
            <MenuSelect
              label="LFO shape"
              list={lfoShapes}
              index={l.shape}
              select={(i) => edit(() => (l.shape = i))}
            />
            <div className="spacer" />
            <RouteButton index={index} />
          </>
        )}
        {tab < 2 && <TipsButton topic={tab ? 'Attack' : 'Cutoff'} />}
      </div>
    </div>
  )
}
