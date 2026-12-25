import { TipsButton } from './Tips.tsx'
import { Rhythm } from './Arp.tsx'
import { tranceSteps } from './glitch.ts'
import { tilt } from './motion.ts'
import { basicPosition, holdSamples, isBasic, morphWave, noiseWave, pulseWave, pulseWidth } from './basic.ts'
import { SourceTab, useModulation } from './Routing.tsx'
import { effectSlots, lfoColors, filterSlot, envelopeSlot } from './modulation.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { touch } from './layout.ts'
import {
  Square,
  Power,
  Download,
  AudioLines,
  Activity,
  Grid2X2,
  Dice5,
  SlidersHorizontal,
  GripVertical,
  ChevronRight,
  Mic,
  Repeat2,
  Scissors,
  Piano,
  Pencil,
  Copy,
  Check,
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
  copySample,
  cropSample,
  setSample,
  importClip,
  toast,
  load,
  linkedOscillators,
} from './store.ts'
import {
  synthCount,
  shapes,
  waveControls,
  guitarWave,
  pianoWave,
  celloWave,
  glitchModes,
  chorusModes,
  jpWave,
  driveModes,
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
import { sampleWav } from './clip.ts'
import { shareFile } from '../vmkit/web/files.ts'
import { audio, sampleData, samples, rate, nativeShare, saveFile, confirmsSave } from './audio.ts'
import { padWave } from './wavetable.ts'

function Synth() {
  const o = currentPart().oscs[s.osc]
  const [position, warp] = waveControls(o.wave)
  const noise = o.wave === noiseWave
  function display(n: number) {
    if (noise) return n === 0 ? 'White' : n === 1 ? 'Pink' : pct(n)
    if (o.wave === pulseWave) return pct(pulseWidth(n))
    if (o.wave === morphWave) return pct(n)
    return isBasic(o.wave) ? Math.round(360 * n) + '°' : pct(n)
  }
  const guitar = o.wave === guitarWave,
    piano = o.wave === pianoWave,
    cello = o.wave === celloWave,
    sampled = piano || guitar || cello
  return (
    <div className={'synth section-body ' + (!o.on ? 'bypassed' : '')}>
      <Table />
      <div className="knobs">
        <Knob
          slot={s.osc * 5 + 0}
          label={position}
          format={display}
          knobUnit={
            o.wave === pulseWave
              ? 'width'
              : isBasic(o.wave) && !noise && o.wave !== morphWave
                ? '°'
                : undefined
          }
          value={o.position}
          set={(n) => (o.position = n)}
          reset={sampled ? 0.7 : basicPosition(o.wave)}
        />
        <Knob
          slot={s.osc * 5 + 1}
          label={warp}
          knobUnit={noise ? 'hold' : undefined}
          format={noise ? (n) => holdSamples(n) + '×' : pct}
          value={o.warp}
          set={(n) => (o.warp = n)}
          reset={guitar ? 0.8 : 0}
        />
        {o.wave !== jpWave && (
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
        )}
        {!noise && (
          <>
            <Knob
              slot={s.osc * 5 + 2}
              label="Detune"
              value={o.detune}
              set={(n) => (o.detune = n)}
              reset={0.1}
            />
            <Knob
              slot={s.osc * 5 + 3}
              label="Tune"
              knobUnit="st"
              value={o.tune}
              set={(n) => (o.tune = n)}
              min={-24}
              max={24}
              step={1}
              format={(n) => signed(n) + ' st'}
              reset={0}
            />
          </>
        )}
        <Knob slot={s.osc * 5 + 4} label="Level" value={o.level} set={(n) => (o.level = n)} reset={0.8} />
      </div>
    </div>
  )
}
function SampleGraph() {
  const t = s.song.tracks[s.slot],
    ref = useRef<HTMLCanvasElement>(null)
  const [previewing, setPreviewing] = useState(false)
  const heads = useRef<(HTMLElement | null)[]>([])
  useEffect(() => {
    let frame = 0,
      previous: typeof audio.visual | undefined
    const tick = () => {
      frame = requestAnimationFrame(tick)
      if (previous === audio.visual) return
      previous = audio.visual
      const playing = audio.visual.heads.filter((h) => h.track === s.slot)
      setPreviewing(playing.some((h) => h.preview))
      heads.current.forEach((el, i) => {
        const hit = playing.at(-1 - i)
        if (el) el.style.left = hit ? pctExact(hit.position) : '-4px'
      })
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [])
  const data = sampleData(t.sample)
  const reset = () =>
    edit(() => {
      t.trim = 0
      t.end = 1
    })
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
      title="Tap to listen · Drag either edge to trim"
      onPointerDown={(ev) => {
        if (ev.button !== 0) return
        const slot = s.slot
        const { left, width } = ev.currentTarget.getBoundingClientRect()
        const x = ev.clientX - left
        const edge = x / width < (t.trim + t.end) / 2 ? 'trim' : 'end'
        const origin = t[edge]
        const near = Math.abs(x - origin * width) <= 24
        let moved = false,
          marked = false
        drag(
          ev,
          (dx, dy) => {
            if (slot !== s.slot || s.song.tracks[slot] !== t) return
            if (Math.abs(dy) > 6) moved = true
            if (!marked && Math.abs(dx) < 5) return
            moved = true
            const v = near ? origin + dx / width : (x + dx) / width
            // Auto-trimming a short hit can produce a range under 0.2% of a long file.
            const gap = Math.min(0.002, t.end - t.trim)
            const next = edge === 'trim' ? clamp(v, 0, t.end - gap) : clamp(v, t.trim + gap, 1)
            if (t[edge] === next) return
            if (!marked) mark()
            marked = true
            t[edge] = next
            changed()
          },
          (event) => {
            if (!moved && event.type === 'pointerup' && s.song.tracks[s.slot] === t)
              audio.send('hit', { track: slot, velocity: 0.95 })
          },
        )
      }}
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
      {previewing && (
        <button
          className="stop-preview"
          title="Stop preview"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => audio.send('stopPreview', { track: s.slot })}
        >
          <Square /> Stop
        </button>
      )}
      <i className="trim-start" style={{ left: pctExact(t.trim) }} />
      <i className="trim-end" style={{ right: pctExact(1 - t.end) }} />
      {(t.trim > 0 || t.end < 1) && (
        <button className="reset-trim" onPointerDown={(e) => e.stopPropagation()} onClick={reset}>
          Reset trim
        </button>
      )}
      <small>
        {t.chromatic && 'C4 · '}
        {seconds(((t.end - t.trim) * data.length) / rate)}
      </small>
    </div>
  )
}
const pctExact = (n: number) => n * 100 + '%'
export function clipDrop(file: File, slot: number) {
  if (/\.rift$/i.test(file.name)) return void load(file)
  void importClip(slot, file, file.name.replace(/\.[^.]+$/, ''))
}
function SaveSample() {
  const [saving, setSaving] = useState(false)
  const t = s.song.tracks[s.slot]
  const save = async () => {
    setSaving(true)
    try {
      const blob = sampleWav(sampleData(t.sample), rate, t.trim, t.end, t.reverse)
      const name = (t.name.replace(/[^\p{L}\p{N} _()-]/gu, '_').trim() || 'Sample') + '.wav'
      if (touch && !nativeShare) {
        const result = await shareFile(new File([blob], name, { type: blob.type }))
        if (result === 'done' || result === 'cancelled') return
      }
      await saveFile(blob, name)
      toast(confirmsSave ? 'Sample saved' : 'Download requested · Check Downloads')
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast('Could not save the sample')
    } finally {
      setSaving(false)
    }
  }
  return (
    <button
      className="icon save-sample"
      title="Save trimmed sample as WAV · Includes reverse, before tuning and effects"
      aria-label="Save trimmed sample as WAV"
      onClick={save}
      disabled={saving}
    >
      <Download />
      <small>{saving ? '…' : 'WAV'}</small>
    </button>
  )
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
        >
          {t.name}
        </MenuSelect>
        <button
          disabled={!!s.capture || s.recording}
          title={'Review an audio file for ' + t.name}
          onClick={() => file.current?.click()}
        >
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
        <button
          title={'Record microphone to ' + t.name}
          disabled={!!s.capture || s.recording}
          onClick={() => {
            s.dialog = 'mic'
            notify()
          }}
        >
          <Mic /> Mic
        </button>
        <button
          title={'Resample the mix to ' + t.name}
          disabled={!!s.capture || s.recording}
          onClick={() => {
            s.dialog = 'resample'
            notify()
          }}
        >
          <Radio /> Resample
        </button>
      </div>
      <SampleControls />
      {(!touch || t.chromatic) && <SamplePads />}
    </div>
  )
}

// Draw the audible part of each pad once per clip or trim change.
function PadWave({ slot }: { slot: number }) {
  const { sample, trim, end, reverse } = s.song.tracks[slot]
  const data = sampleData(sample)
  const bars = useMemo(() => {
    const from = Math.floor(trim * data.length)
    const step = (end * data.length - from) / 24
    return Array.from({ length: 24 }, (_, i) => {
      const a = from + Math.floor(i * step)
      let peak = 0
      for (let j = a; j < a + step && j < data.length; j += Math.max(1, Math.floor(step / 128)))
        peak = Math.max(peak, Math.abs(data[j]))
      const height = Math.max(1, Math.round(Math.sqrt(peak) * 16))
      return 'M' + ((reverse ? 23 - i : i) * 4 + 2) + ' ' + (18 - height) + 'v' + height * 2
    }).join('')
  }, [data, trim, end, reverse])
  return (
    <svg className="pad-wave" viewBox="0 0 96 36" aria-hidden="true">
      <path d={bars} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

export function SamplePads({ playable = false }: { playable?: boolean }) {
  return (
    <div className={playable ? 'sample-pads drum-keys' : 'sample-pads'}>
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
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              const bounds = e.currentTarget.getBoundingClientRect()
              const depth = (e.clientY - bounds.top) / bounds.height
              selectTrack(slot)
              hit(slot, tilt.strike(playable ? clamp(0.59 + depth * 0.48) : 0.95))
            }}
            onClick={(e) => {
              if (e.detail) return
              selectTrack(slot)
              hit(slot)
            }}
          >
            <kbd>{'ZXCVB'[i]}</kbd>
            {track.chromatic && <Piano className="pad-mode" aria-label="Chromatic" />}
            {playable && <PadWave slot={slot} />}
            <span>{track.name}</span>
          </button>
        )
      })}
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
        <Slider
          label="Sample volume"
          caption="Volume"
          value={t.volume}
          set={(n) => (t.volume = n)}
          reset={0.76}
        />
        <Slider
          label="Sample tune"
          caption="Tune"
          format={(n) => signed(n) + ' st'}
          scale={1}
          unit="st"
          value={t.tune}
          min={-24}
          max={24}
          step={1}
          set={(n) => (t.tune = n)}
          reset={0}
        />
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
        {s.song.tracks[s.slot].chromatic ? <SourceTab index={2} /> : 'Drag edges to trim'}
      </header>
      <div className="sampler section-body">
        <SampleControls />
      </div>
    </section>
  )
}
export function CopySample() {
  const modes = ['Whole sound', 'Audio only'] as const
  const [mode, setMode] = useState<(typeof modes)[number]>('Whole sound')
  const settings = mode === 'Whole sound'
  const [selected, setSelected] = useState<number[]>([])
  const { tracks } = s.song
  const source = tracks[s.slot]
  const pads = tracks
    .slice(synthCount)
    .map((t, i) => {
      const slot = i + synthCount
      const same =
        t.sample === source.sample || (samples[t.sample] && samples[t.sample] === samples[source.sample])
      const recording = s.capture?.source !== 'Live mix' && s.capture?.slot === slot
      const reason = recording ? 'Recording' : !settings && same ? 'Same audio' : ''
      const links = linkedOscillators(slot)
      return { slot, name: t.name, reason, links }
    })
    .filter(({ slot }) => slot !== s.slot)
  const available = pads.filter((p) => !p.reason).map((p) => p.slot)
  const targets = selected.filter((slot) => available.includes(slot))
  const all = targets.length > 0 && targets.length === available.length
  const sameAudio = pads.every((p) => p.reason === 'Same audio')
  return (
    <div className="copy-sample">
      <div className="copy-from">
        From pad {s.slot - synthCount + 1} <b style={{ color: colors[s.slot] }}>{source.name}</b>
      </div>
      <div className="seg" role="group" aria-label="What to copy">
        {modes.map((label) => (
          <button
            key={label}
            aria-pressed={mode === label}
            className={mode === label ? 'active' : ''}
            onClick={() => setMode(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <p>
        {settings
          ? 'Replace the sound and its settings, including mode and effects. Keep each pad’s steps.'
          : sameAudio
            ? 'All pads already use this sample. Choose Whole sound to copy its settings too.'
            : 'Replace the audio. Keep each pad’s name, trim, tuning, mode, effects and steps.'}
      </p>
      <div className="copy-to">
        <b>Destination pads</b>
        <button disabled={!available.length} onClick={() => setSelected(all ? [] : available)}>
          {all ? 'Clear selection' : 'Select all'}
        </button>
      </div>
      {pads.map(({ slot, name, reason, links }) => {
        const checked = targets.includes(slot)
        return (
          <button
            className="copy-target"
            key={slot}
            style={tint(colors[slot])}
            disabled={!!reason}
            aria-pressed={checked}
            onClick={() => setSelected(checked ? targets.filter((n) => n !== slot) : [...targets, slot])}
          >
            <b>{slot - synthCount + 1}</b>
            <span>{name}</span>
            {reason ? (
              <small>{reason}</small>
            ) : (
              links.length > 0 && (
                <small title="Linked wavetable">
                  <AudioLines />
                  {links.join(' · ')}
                </small>
              )
            )}
            <i>{checked && <Check />}</i>
          </button>
        )
      })}
      <button className="primary" disabled={!targets.length} onClick={() => copySample(targets, settings)}>
        {sameAudio
          ? 'Same audio on all pads'
          : !targets.length
            ? 'Choose destination pads'
            : targets.length === 1
              ? 'Copy to pad ' + (targets[0] - synthCount + 1)
              : 'Copy to ' + targets.length + ' pads'}
      </button>
    </div>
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
          Sampler
          {s.capture?.status === 'Recording' && s.capture.source !== 'Live mix' && <i className="rec-dot" />}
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
          <>
            {s.song.tracks[s.slot].chromatic ? (
              <SourceTab index={2} />
            ) : (
              <span className="hint">Paint hits in the grid</span>
            )}
            <SaveSample />
            <button
              className="icon"
              title="Copy sample to other pads"
              aria-label="Copy sample"
              onClick={() => {
                s.message = ''
                s.dialog = 'copy'
                notify()
              }}
            >
              <Copy />
            </button>
            <button
              className="icon"
              title="Rename sample"
              aria-label="Rename sample"
              onClick={() => {
                s.dialog = 'rename'
                notify()
              }}
            >
              <Pencil />
            </button>
          </>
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
        <SourceTab index={0} />
        <SourceTab index={1} />
        <SourceTab index={2} />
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
                knobUnit="Hz"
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
              <Knob
                slot={filterSlot + 2}
                label="Drive"
                value={f.drive}
                set={(n) => (f.drive = n)}
                reset={0}
              />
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
                knobUnit="ms"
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
                knobUnit="ms"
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
                knobUnit="ms"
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
                knobUnit="division"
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
  { color: '#ff9765', a: 'Drive', b: 'Tone' },
  { color: '#66d6f8', a: 'Speed', b: 'Depth' },
  { color: '#f4c86a', a: 'Time', b: 'Feedback' },
  { color: '#b296ff', a: 'Size', b: 'Damping' },
  { color: '#f588be', a: 'Rate', b: 'Gate' },
]
function GlitchReadout() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let frame = 0
    function update() {
      const el = ref.current
      if (!el) return
      const g = audio.visual.glitches[selectedTrack()]
      const cut = g?.cut || 'Ready'
      const step = String(g?.step ?? 0)
      if (el.firstElementChild!.textContent !== cut) el.firstElementChild!.textContent = cut
      if (el.dataset.step !== step) {
        el.dataset.step = step
        el.style.setProperty('--slice', step)
      }
      frame = requestAnimationFrame(update)
    }
    update()
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <span className="glitch-readout" ref={ref}>
      <span />
      <i />
    </span>
  )
}
function EffectMix({ index, base, set }: { index: number; base: number; set: (n: number) => void }) {
  const slot = effectSlots[index]
  const { value, liveColor } = useModulation(slot, base)
  return (
    <>
      <div className="mix-meter">
        <Slider
          slot={slot}
          label={fxNames[index] + ' mix'}
          caption="Mix"
          value={base}
          set={set}
          reset={0.25}
        />
        {liveColor && (
          <span
            className="mix-motion"
            role="meter"
            aria-label="Live mix"
            aria-valuenow={Math.round(value * 100)}
            style={{ color: liveColor }}
          >
            <i
              style={{ left: Math.min(base, value) * 100 + '%', width: Math.abs(value - base) * 100 + '%' }}
            />
            <i style={{ left: value * 100 + '%' }} />
          </span>
        )}
      </div>
    </>
  )
}
export function Effects() {
  const track = s.song.tracks[selectedTrack()]
  const rack = track.rack
  const [detail, show] = useState(-1)
  const [dropAt, highlight] = useState(-1)
  const rowAt = (x: number, y: number) => {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('.effect')
    return Number(row?.dataset.order ?? -1)
  }
  const reorder = (from: number, to: number) => {
    highlight(-1)
    if (from === to || to < 0 || to >= rack.fxOrder.length) return
    edit(() => rack.fxOrder.splice(to, 0, ...rack.fxOrder.splice(from, 1)))
  }
  const mix = (index: number, n: number) => {
    const effect = rack.fx[index]
    effect.mix = n
    if (n > 0) effect.on = true
  }
  const { a, b, color } = effects[detail] || effects[0],
    fx = rack.fx[detail]
  return (
    <section className="panel fx">
      <header>
        <h2>
          <SlidersHorizontal /> Effects <span style={{ color: colors[selectedTrack()] }}>{track.name}</span>
        </h2>
        {rack.bypass && <small className="bypass-tag">Bypassed</small>}
        <div className="spacer" />
        <TipsButton topic="FX mix" />
        {fx && (
          <button className="icon" title="All effects" onClick={() => show(-1)}>
            <X />
          </button>
        )}
        <Toggle label="Effects rack" on={!rack.bypass} flip={() => (rack.bypass = !rack.bypass)} />
      </header>
      <div className={'rack ' + (rack.bypass ? 'bypassed' : '')}>
        {fx ? (
          <div className="fxdetail" style={tint(color)}>
            <div>
              <Toggle label={fxNames[detail]} on={fx.on} flip={() => (fx.on = !fx.on)} />
              <h2>
                {fxNames[detail]}
                {!fx.on && <small className="bypass-tag">Off</small>}
              </h2>
              {detail === 0 && (
                <MenuSelect
                  label="Distortion style"
                  list={[...driveModes]}
                  index={driveModes.indexOf(rack.driveMode ?? 'Classic')}
                  select={(i) =>
                    edit(() => {
                      rack.driveMode = driveModes[i]
                      fx.on = true
                    })
                  }
                />
              )}
              {detail === 1 && (
                <MenuSelect
                  label="Chorus style"
                  list={[...chorusModes]}
                  index={chorusModes.indexOf(rack.chorusMode ?? 'Classic')}
                  select={(i) =>
                    edit(() => {
                      rack.chorusMode = chorusModes[i]
                      fx.on = true
                    })
                  }
                />
              )}
              {detail === 4 && (
                <MenuSelect
                  label="Glitch style"
                  list={[...glitchModes]}
                  index={glitchModes.indexOf(rack.glitchMode ?? 'Remix')}
                  select={(i) =>
                    edit(() => {
                      const mode = (rack.glitchMode = glitchModes[i])
                      if (mode === 'Trance Gate' || mode === 'Pump') {
                        fx.a = mode === 'Pump' ? 3 : 5
                        fx.b = mode === 'Pump' ? 0.65 : 0.88
                        fx.mix = mode === 'Pump' ? 0.72 : 1
                      }
                      fx.on = true
                    })
                  }
                />
              )}
            </div>
            <div className="knobs">
              {detail === 2 || detail === 4 ? (
                <Knob
                  label={a}
                  knobUnit="division"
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
                label={
                  detail !== 4
                    ? b
                    : rack.glitchMode === 'Pump'
                      ? 'Recovery'
                      : rack.glitchMode === 'Trance Gate' || rack.glitchMode === 'Gate'
                        ? b
                        : 'Chaos'
                }
                value={fx.b}
                set={(n) => (fx.b = n)}
              />
              <Knob slot={effectSlots[detail]} label="Mix" value={fx.mix} set={(n) => mix(detail, n)} />
            </div>
            {detail === 4 && rack.glitchMode === 'Trance Gate' ? (
              <Rhythm
                gate
                values={rack.gateSteps ?? tranceSteps}
                paint={(i, v) => {
                  ;(rack.gateSteps ??= [...tranceSteps])[i] = v
                  fx.on = true
                }}
              />
            ) : (
              <div>
                <button className="soft" onClick={() => show(-1)}>
                  All effects
                </button>
                {detail === 4 &&
                  rack.glitchMode !== 'Gate' &&
                  rack.glitchMode !== 'Pump' &&
                  fx.on &&
                  !rack.bypass && <GlitchReadout />}
              </div>
            )}
          </div>
        ) : (
          rack.fxOrder.map((idx, i) => {
            const fx = rack.fx[idx],
              { color } = effects[idx],
              name =
                idx === 4 && (rack.glitchMode === 'Pump' || rack.glitchMode === 'Trance Gate')
                  ? rack.glitchMode
                  : fxNames[idx]
            return (
              <div
                key={idx}
                style={tint(color)}
                className={'effect ' + (fx.on ? '' : 'off') + (dropAt === i ? ' drop-here' : '')}
                data-order={i}
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={'Move ' + name + ' in rack'}
                  title="Drag or use up and down arrows to reorder"
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                    e.preventDefault()
                    reorder(i, i + (e.key === 'ArrowUp' ? -1 : 1))
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                    highlight(i)
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                    highlight(rowAt(e.clientX, e.clientY))
                  }}
                  onPointerUp={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId))
                      reorder(i, rowAt(e.clientX, e.clientY))
                  }}
                  onLostPointerCapture={() => highlight(-1)}
                >
                  <GripVertical />
                </div>
                <button
                  aria-label={(fx.on ? 'Disable ' : 'Enable ') + name}
                  className="fxicon"
                  title={(fx.on ? 'Disable ' : 'Enable ') + name}
                  aria-pressed={fx.on}
                  onClick={() => edit(() => (fx.on = !fx.on))}
                >
                  <Power />
                </button>
                <button
                  className="fxname"
                  title={`Edit ${name} · ${fx.on ? 'On' : 'Off'}`}
                  onClick={() => show(idx)}
                >
                  {name}
                </button>
                <EffectMix index={idx} base={fx.mix} set={(n) => mix(idx, n)} />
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
