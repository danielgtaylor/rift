import { LfoTab } from './Routing.tsx'
import { effectSlots, lfoColors, filterSlot, envelopeSlot } from './modulation.ts'
import { synthCount, shapes, guitarWave } from './model.ts'
import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  Activity,
  Grid2X2,
  Dice5,
  SlidersHorizontal,
  GripVertical,
  ChevronRight,
  Mic,
  Square,
  Repeat2,
  Scissors,
  Piano,
  AudioWaveform,
  Waves,
  Zap,
  Orbit,
  SquareActivity,
  Upload,
  X,
  ListFilter,
  Radio,
} from 'lucide-react'
import {
  state as s,
  currentPart,
  selectTrack,
  selectedTrack,
  notify,
  edit,
  mark,
  changed,
  hit,
  changeSampleMode,
  cropSample,
  setSample,
  importClip,
  toast,
} from './store.ts'
import {
  colors,
  sampleIds,
  sampleLabels,
  pct,
  signed,
  freqLabel,
  seconds,
  divisions,
  fxNames,
  clamp,
} from './model.ts'
import { Knob, Toggle, MenuSelect, Slider, tint, drag } from './controls.tsx'
import { ModGraph, Table } from './Visuals.tsx'
import { audio, sampleData, rate } from './audio.ts'

function Synth() {
  const o = currentPart().oscs[s.osc]
  const guitar = o.wave === guitarWave
  return (
    <div className={'synth section-body ' + (!o.on ? 'bypassed' : '')}>
      <Table />
      <div className="knobs">
        <Knob
          slot={s.osc * 5 + 0}
          label={guitar ? 'Tone' : 'Position'}
          value={o.position}
          set={(n) => (o.position = n)}
          reset={guitar ? 0.7 : 0}
        />
        <Knob
          slot={s.osc * 5 + 1}
          label={guitar ? 'Gain' : 'Warp'}
          value={o.warp}
          set={(n) => (o.warp = n)}
          reset={guitar ? 0.8 : 0}
        />
        <Knob
          label="Unison"
          value={o.voices}
          set={(n) => (o.voices = n)}
          min={1}
          max={8}
          step={1}
          format={(n) => n + 'v'}
          reset={1}
        />
        <Knob slot={s.osc * 5 + 2} label="Detune" value={o.detune} set={(n) => (o.detune = n)} reset={0.1} />
        <Knob
          slot={s.osc * 5 + 3}
          label="Tune"
          value={o.tune}
          set={(n) => (o.tune = n)}
          min={-24}
          max={24}
          step={1}
          format={(n) => signed(n) + ' st'}
          reset={0}
        />
        <Knob slot={s.osc * 5 + 4} label="Level" value={o.level} set={(n) => (o.level = n)} reset={0.8} />
      </div>
    </div>
  )
}
function SampleGraph() {
  const t = s.song.tracks[s.slot],
    ref = useRef<HTMLCanvasElement>(null)
  const heads = useRef<(HTMLElement | null)[]>([])
  useEffect(() => {
    let frame = 0,
      previous: typeof audio.visual | undefined
    const tick = () => {
      frame = requestAnimationFrame(tick)
      if (previous === audio.visual) return
      previous = audio.visual
      const playing = audio.visual.heads.filter((h) => h.track === s.slot)
      heads.current.forEach((el, i) => {
        const hit = playing.at(-1 - i)
        if (el) el.style.left = hit ? pctExact(hit.position) : '-4px'
      })
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [])
  const data = sampleData(t.sample)
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext('2d')!
    const render = () => {
      const w = (canvas.width = canvas.clientWidth * 2),
        h = (canvas.height = canvas.clientHeight * 2)
      const n = Math.max(1, Math.floor(data.length / w))
      for (let i = 0; i < w; i += 3) {
        const a = Math.floor((i * data.length) / w)
        let peak = 0
        for (let j = a; j < Math.min(data.length, a + 3 * n); j++) peak = Math.max(peak, Math.abs(data[j]))
        c.fillStyle = i / w >= t.trim && i / w <= t.end ? colors[s.slot] : '#464b57'
        c.fillRect(i, (0.5 - peak * 0.48) * h, 2, peak * h * 0.96 + 1.5)
      }
    }
    const observer = new ResizeObserver(render)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [data, t.trim, t.end, s.slot])
  return (
    <div
      className="sample-graph graph"
      title="Drag either edge to trim"
      onPointerDown={(ev) => {
        const { left, width } = ev.currentTarget.getBoundingClientRect()
        const start = (ev.clientX - left) / width < (t.trim + t.end) / 2
        mark()
        const set = (x: number) => {
          const v = (x - left) / width
          if (start) t.trim = clamp(v, 0, t.end - 0.002)
          else t.end = clamp(v, t.trim + 0.002, 1)
          changed()
        }
        set(ev.clientX)
        drag(ev, (_, __, e) => set(e.clientX))
      }}
      onDoubleClick={() =>
        edit(() => {
          t.trim = 0
          t.end = 1
        })
      }
    >
      <canvas ref={ref} />
      {Array.from({ length: 8 }, (_, i) => (
        <i
          key={i}
          ref={(el) => {
            heads.current[i] = el
          }}
          className="sample-head"
        />
      ))}
      <i className="trim-start" style={{ left: pctExact(t.trim) }} />
      <i className="trim-end" style={{ right: pctExact(1 - t.end) }} />
      <small>
        {t.chromatic && 'C4 · '}
        {seconds(((t.end - t.trim) * data.length) / rate)}
      </small>
    </div>
  )
}
const pctExact = (n: number) => n * 100 + '%'
let recorder: MediaRecorder | undefined
let recordingSource = ''
let requestingInput = false
async function sample(source: string) {
  if (requestingInput) return
  if (recorder) {
    if (recorder.state === 'recording') recorder.stop()
    return
  }
  const slot = s.slot
  let stream: MediaStream | undefined, dest: MediaStreamAudioDestinationNode | undefined
  const release = () => {
    stream?.getTracks().forEach((track) => track.stop())
    if (dest) audio.analyser?.disconnect(dest)
    if (source === 'Mic') audio.setMicrophone(false)
    recorder = undefined
  }
  requestingInput = true
  try {
    if (source === 'Mic') audio.setMicrophone(true)
    await audio.wake()
    if (source === 'Mic')
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
      })
    else {
      dest = audio.context!.createMediaStreamDestination()
      audio.analyser!.connect(dest)
      stream = dest.stream
    }
    const r = (recorder = new MediaRecorder(stream))
    const chunks: Blob[] = []
    r.ondataavailable = (e) => chunks.push(e.data)
    r.onstop = () => {
      release()
      void importClip(slot, new Blob(chunks, { type: r.mimeType }), source + ' take')
      recordingSource = ''
      notify()
    }
    r.start()
    recordingSource = source
    notify()
    setTimeout(() => {
      if (r.state === 'recording') r.stop()
    }, 59000)
  } catch {
    release()
    toast('Recording unavailable. Check audio permissions.')
  } finally {
    requestingInput = false
  }
}
export function clipDrop(file: File, slot: number) {
  void importClip(slot, file, file.name.replace(/\.[^.]+$/, ''))
}
function Sampler() {
  const selection = sampleIds.indexOf(s.song.tracks[s.slot].sample)
  const t = s.song.tracks[s.slot],
    file = useRef<HTMLInputElement>(null)
  return (
    <div className="sampler section-body" style={tint(colors[s.slot])}>
      <div className="sample-bar">
        <MenuSelect
          label="Sample library"
          list={selection < 0 ? [...sampleLabels, t.name] : sampleLabels}
          index={selection < 0 ? sampleLabels.length : selection}
          select={(n) => {
            if (n < sampleIds.length) setSample(s.slot, sampleIds[n])
          }}
        />
        <button title="Load an audio file" onClick={() => file.current?.click()}>
          <Upload />
          Import
        </button>
        <input
          type="file"
          ref={file}
          hidden
          accept="audio/*"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) clipDrop(f, s.slot)
            e.target.value = ''
          }}
        />
        {recordingSource ? (
          <button className="rec-active" onClick={() => sample('')}>
            <Square />
            Stop {recordingSource}
          </button>
        ) : (
          <>
            <button title="Record from microphone" onClick={() => sample('Mic')}>
              <Mic />
              Mic
            </button>
            <button title="Record Rift's output into this pad" onClick={() => sample('Resample')}>
              <Radio />
              Resample
            </button>
          </>
        )}
      </div>
      <SampleControls />
      <div className="sample-pads">
        {s.song.tracks.slice(synthCount).map((track, i) => {
          const slot = i + synthCount
          return (
            <button
              key={i}
              style={tint(colors[slot])}
              onDrop={(e) => {
                e.preventDefault()
                e.stopPropagation()
                const f = e.dataTransfer.files[0]
                if (f) clipDrop(f, slot)
              }}
              className={
                (slot === s.slot ? 'chosen ' : '') + (s.hit === slot || s.mask & (1 << slot) ? 'lit' : '')
              }
              aria-pressed={slot === s.slot}
              title={track.name + (track.chromatic ? ' · Chromatic' : ' · One shot') + ' · Drop audio here'}
              onPointerDown={() => {
                selectTrack(slot)
                hit(slot)
              }}
            >
              <kbd>{'ZXCVB'[i]}</kbd>
              {track.chromatic && <Piano className="pad-mode" aria-label="Chromatic" />}
              <span>{track.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
function SampleControls() {
  const t = s.song.tracks[s.slot]
  const trimmed = t.trim > 0 || t.end < 1
  return (
    <>
      <SampleGraph />
      <div className="sample-params">
        <div className="seg sample-mode" role="group" aria-label="Sample mode">
          {['One shot', 'Chromatic'].map((label, i) => (
            <button
              key={label}
              className={t.chromatic === !!i ? 'active' : ''}
              aria-pressed={t.chromatic === !!i}
              title={
                i
                  ? 'Play notes and chords · Pick a step, then play a key'
                  : 'Trigger the whole sample · Click or drag to paint hits'
              }
              onClick={() => changeSampleMode(!!i)}
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          Volume
          <Slider label="Sample volume" value={t.volume} set={(n) => (t.volume = n)} reset={0.76} />
          <b>{pct(t.volume)}</b>
        </label>
        <label>
          Tune{' '}
          <Slider
            label="Sample tune"
            value={t.tune}
            min={-24}
            max={24}
            step={1}
            set={(n) => (t.tune = n)}
            reset={0}
          />
          <b>{signed(t.tune)} st</b>
        </label>
        <button
          aria-pressed={t.reverse}
          className={t.reverse ? 'active' : ''}
          onClick={() => edit(() => (t.reverse = !t.reverse))}
        >
          <Repeat2 />
          Reverse
        </button>
        <button
          className="crop-sample"
          title={
            trimmed
              ? 'Permanently remove audio outside the selection on this pad'
              : 'Drag the waveform edges to select audio to keep'
          }
          disabled={!trimmed}
          onClick={cropSample}
        >
          <Scissors />
          Crop
        </button>
      </div>
    </>
  )
}

export function SampleTrim() {
  return (
    <section className="panel" style={tint(colors[s.slot])}>
      <header>
        <h2>{s.song.tracks[s.slot].name}</h2>
        <span className="spacer" />
        Drag edges to trim
      </header>
      <div className="sampler section-body">
        <SampleControls />
      </div>
    </section>
  )
}
export function Source({ phone = false }: { phone?: boolean }) {
  const o = currentPart().oscs[s.osc]
  const randomize = () =>
    edit(() =>
      Object.assign(o, {
        on: true,
        wave: Math.floor(Math.random() * shapes.length),
        position: Math.random(),
        warp: Math.random() * 0.75,
        voices: 1 + Math.floor(Math.random() * 5),
        detune: Math.random() * 0.44,
      }),
    )
  return (
    <section className="panel source" style={tint(colors[selectedTrack()])}>
      <header>
        {['Lead', 'Bass'].map((name, i) => (
          <button
            key={name}
            style={tint(colors[i])}
            className={'tab ' + (selectedTrack() === i ? 'active' : '')}
            aria-pressed={selectedTrack() === i}
            title={'Edit and play ' + name}
            onClick={() => selectTrack(i)}
          >
            {i ? <Activity /> : <AudioLines />}
            {name}
          </button>
        ))}
        <button
          className={'tab ' + (s.sampleSelected ? 'active' : '')}
          aria-pressed={s.sampleSelected}
          onClick={() => selectTrack(s.slot)}
        >
          <Grid2X2 />
          Sampler{recordingSource && <i className="rec-dot" />}
        </button>
        <div className="spacer" />
        {!s.sampleSelected ? (
          <>
            <button title="Randomize oscillator" className="muted icon" onClick={randomize}>
              <Dice5 />
            </button>
            <div className="seg osc">
              {['A', 'B'].map((t, i) => (
                <button
                  key={t}
                  aria-label={'Edit oscillator ' + t}
                  aria-pressed={s.osc === i}
                  onClick={() => {
                    s.osc = i
                    notify()
                  }}
                  className={s.osc === i ? 'active' : ''}
                >
                  {phone ? t : 'OSC ' + t}
                </button>
              ))}
            </div>
            <Toggle label={'Oscillator ' + (s.osc ? 'B' : 'A')} on={o.on} flip={() => (o.on = !o.on)} />
          </>
        ) : (
          <span className="hint">
            {s.song.tracks[s.slot].chromatic
              ? 'Play notes and chords · C4 matches the pad'
              : 'Keys trigger the full sample · Paint hits in the grid'}
          </span>
        )}
      </header>
      {s.sampleSelected ? <Sampler /> : <Synth />}
    </section>
  )
}

export function Modulators() {
  const { filter: f, env: e, lfos } = currentPart(),
    tab = s.modTab
  const l = lfos[Math.max(0, tab - 2)]
  const muted = tab >= 2 ? !l.on : !tab && !f.on
  return (
    <section className="panel mods" style={tint(lfoColors[tab === 3 ? 1 : 0])}>
      <header>
        {['Filter', 'Envelope'].map((name, i) => (
          <button
            key={i}
            className={'tab ' + (tab === i ? 'active' : '')}
            onClick={() => {
              s.modTab = i
              notify()
            }}
          >
            {!i && <ListFilter />}
            {name}
          </button>
        ))}
        <LfoTab index={0} />
        <LfoTab index={1} />
        <div className="spacer" />
        {tab !== 1 && (
          <Toggle
            label={tab ? 'LFO ' + (tab - 1) : 'Filter'}
            on={!muted}
            flip={() => (tab ? (l.on = !l.on) : (f.on = !f.on))}
          />
        )}
      </header>
      <div className={'section-body ' + (muted ? 'bypassed' : '')}>
        <ModGraph />
        <div className="knobs">
          {!tab ? (
            <>
              <Knob
                slot={filterSlot + 0}
                label="Cutoff"
                value={f.cutoff}
                set={(n) => (f.cutoff = n)}
                min={30}
                max={18000}
                log
                format={freqLabel}
                reset={2800}
              />
              <Knob
                slot={filterSlot + 1}
                label="Resonance"
                value={f.resonance}
                set={(n) => (f.resonance = n)}
                reset={0}
              />
              <Knob slot={filterSlot + 2} label="Drive" value={f.drive} set={(n) => (f.drive = n)} reset={0} />
              <Knob
                slot={filterSlot + 3}
                label="Env Amt"
                value={f.env}
                set={(n) => (f.env = n)}
                min={-1}
                reset={0}
              />
            </>
          ) : tab === 1 ? (
            <>
              <Knob
                slot={envelopeSlot + 0}
                label="Attack"
                value={e.attack}
                min={0.001}
                max={2}
                log
                format={seconds}
                set={(n) => (e.attack = n)}
                reset={0.005}
              />
              <Knob
                slot={envelopeSlot + 1}
                label="Decay"
                value={e.decay}
                min={0.01}
                max={3}
                log
                format={seconds}
                set={(n) => (e.decay = n)}
                reset={0.25}
              />
              <Knob
                slot={envelopeSlot + 2}
                label="Sustain"
                value={e.sustain}
                set={(n) => (e.sustain = n)}
                reset={0.75}
              />
              <Knob
                slot={envelopeSlot + 3}
                label="Release"
                value={e.release}
                min={0.01}
                max={4}
                log
                format={seconds}
                set={(n) => (e.release = n)}
                reset={0.2}
              />
            </>
          ) : (
            <>
              <Knob
                label="Rate"
                value={l.rate}
                max={6}
                step={1}
                format={(n) => divisions[n]}
                set={(n) => (l.rate = n)}
                reset={3}
              />
              <Knob label="Depth" value={l.depth} set={(n) => (l.depth = n)} />
              <Knob label="Phase" value={l.phase} set={(n) => (l.phase = n)} reset={0} />
              <Knob label="Smooth" value={l.smooth} set={(n) => (l.smooth = n)} reset={0} />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
const effects = [
  { icon: Zap, color: '#ff9765', a: 'Drive', b: 'Tone' },
  { icon: Waves, color: '#66d6f8', a: 'Speed', b: 'Depth' },
  { icon: AudioWaveform, color: '#f4c86a', a: 'Time', b: 'Feedback' },
  { icon: Orbit, color: '#b296ff', a: 'Size', b: 'Damping' },
  { icon: SquareActivity, color: '#f588be', a: 'Rate', b: 'Gate' },
]
export function Effects() {
  const song = s.song
  const [detail, show] = useState(-1)
  const { a, b, color } = effects[detail] || effects[0],
    fx = song.fx[detail]
  return (
    <section className="panel fx">
      <header>
        <h2>
          <SlidersHorizontal />
          Effects
        </h2>
        <div className="spacer" />
        {fx ? (
          <button className="icon" title="All effects" onClick={() => show(-1)}>
            <X />
          </button>
        ) : (
          <Toggle label="Effects rack" on={!song.bypass} flip={() => (song.bypass = !song.bypass)} />
        )}
      </header>
      <div className={'rack ' + (song.bypass ? 'bypassed' : '')}>
        {fx ? (
          <div className="fxdetail" style={tint(color)}>
            <div>
              <Toggle label={fxNames[detail]} on={fx.on} flip={() => (fx.on = !fx.on)} />
              <h2>{fxNames[detail]}</h2>
            </div>
            <div className="knobs">
              {detail === 2 || detail === 4 ? (
                <Knob
                  label={a}
                  value={fx.a}
                  max={6}
                  step={1}
                  set={(n) => (fx.a = n)}
                  format={(n) =>
                    detail === 4 ? divisions[n] : ['1 bar', '1/2', '1/4', '1/8 D', '1/16', '1/32', '1/64'][n]
                  }
                  reset={3}
                />
              ) : (
                <Knob slot={effectSlots[detail] + 1} label={a} value={fx.a} set={(n) => (fx.a = n)} />
              )}
              <Knob
                slot={effectSlots[detail] + (detail === 2 || detail === 4 ? 1 : 2)}
                label={b}
                value={fx.b}
                set={(n) => (fx.b = n)}
              />
              <Knob slot={effectSlots[detail]} label="Mix" value={fx.mix} set={(n) => (fx.mix = n)} />
            </div>
            <button className="soft" onClick={() => show(-1)}>
              All effects
            </button>
          </div>
        ) : (
          song.fxOrder.map((idx, i) => {
            const fx = song.fx[idx],
              { icon: Icon, color } = effects[idx],
              name = fxNames[idx]
            return (
              <div
                key={idx}
                style={tint(color)}
                className={'effect ' + (fx.on ? '' : 'off')}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const n = e.dataTransfer.getData('rift/effect')
                  if (n !== '') {
                    e.stopPropagation()
                    edit(() => song.fxOrder.splice(i, 0, ...song.fxOrder.splice(+n, 1)))
                  }
                }}
              >
                <div
                  draggable
                  title="Drag to reorder"
                  onDragStart={(e) => e.dataTransfer.setData('rift/effect', String(i))}
                >
                  <GripVertical />
                </div>
                <button
                  className="fxicon"
                  title={(fx.on ? 'Disable ' : 'Enable ') + name}
                  aria-pressed={fx.on}
                  onClick={() => edit(() => (fx.on = !fx.on))}
                >
                  <Icon />
                </button>
                <button className="fxname" onClick={() => show(idx)}>
                  {name}
                </button>
                <Slider
                  slot={effectSlots[idx]}
                  label={name + ' mix'}
                  value={fx.mix}
                  set={(n) => {
                    fx.mix = n
                    fx.on = true
                  }}
                  reset={0.25}
                />
                <b>{pct(fx.mix)}</b>
                <button title={'Edit ' + name} onClick={() => show(idx)}>
                  <ChevronRight />
                </button>
              </div>
            )
          })
        )}
      </div>
    </section>
  )
}
