import { TipsButton } from './Tips.tsx'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Link2, X } from 'lucide-react'
import { durationLabel, emptyBar, loopTime, maxBars, orderLabel, patternOrder, patterns } from './model.ts'
import { changeChain, notify, state as s } from './store.ts'
import { transportPattern } from './pattern-focus.ts'
import { useDialogFocus } from './dialog-focus.ts'
import './chain-focus.css'
import { editBar, exampleOrder, type BarAction } from './arrange.ts'
import './arrange.css'

export function ChainControls({ grid }: { grid: number }) {
  const { song } = s
  const toggle = useRef<HTMLButtonElement>(null)
  const bars = patternOrder({ ...song, chain: true })
  const time = durationLabel(loopTime(bars.length, song.bpm))
  const label = orderLabel(bars)
  const pattern = patterns[grid]
  const following = s.pinnedPattern === null
  const position = s.playing ? (s.recording ? 'Recording' : 'Playing') : s.step < 0 ? 'Starts' : 'Paused'
  const loop = 'Loop and export only pattern ' + pattern + ' · Chain remembers the order'
  return (
    <>
      <div className="chain-controls">
        <button
          ref={toggle}
          className={'icon chain-button' + (song.chain ? ' active' : '')}
          aria-pressed={song.chain}
          aria-label="Chain patterns"
          title={song.chain ? loop : 'Chain patterns ' + label}
          onClick={() => changeChain(!song.chain)}
        >
          <Link2 />
          <span>Chain</span>
        </button>
        <button
          className="chain-order"
          aria-label="Edit pattern order"
          title={label + ' · ' + time + ' · Edit order'}
          onClick={() => {
            s.dialog = 'chain'
            notify()
          }}
        >
          {song.chain && (
            <>
              {bars.length <= 16 && (
                <span className={bars.length > 6 ? 'bar-order long' : 'bar-order'}>
                  {bars.map((n, i) => (
                    <b key={i} className={emptyBar(song, n) ? 'empty' : ''} aria-current={i === s.bar}>
                      {patterns[n]}
                    </b>
                  ))}
                </span>
              )}
              <small>{time}</small>
            </>
          )}
          <ChevronDown />
        </button>
      </div>
      {song.chain && (
        <div className="chain-focus">
          <div className="chain-position">
            <b>
              Editing {pattern}
              {!bars.includes(grid) && <em>Outside chain</em>}
            </b>
            <span>
              {position} {patterns[transportPattern(s)]} · {s.bar + 1}/{bars.length}
            </span>
          </div>
          <button
            aria-pressed={following}
            title={
              following ? 'Keep editing ' + pattern + ' as the chain plays' : 'Show each pattern as it plays'
            }
            onClick={() => {
              s.pinnedPattern = following ? grid : null
              notify()
            }}
          >
            Follow
          </button>
          <button
            title={loop}
            onClick={() => {
              toggle.current?.focus({ preventScroll: true })
              changeChain(false)
            }}
          >
            Loop {pattern}
          </button>
        </div>
      )}
    </>
  )
}

export function ChainEditor() {
  const { song } = s
  const initial = patternOrder({ ...song, chain: true })
  const [{ bars, index }, setOrder] = useState(() => ({ bars: initial, index: 0 }))
  const matches = initial.join() === bars.join()
  const full = bars.length >= maxBars
  const example = exampleOrder(song, s.pinnedPattern ?? song.pattern)
  const loop = patterns[example.bars[0]]
  const variation = patterns[example.bars[2]]
  const actions: [BarAction, boolean][] = [
    ['Earlier', index <= 0],
    ['Later', index >= bars.length - 1],
    ['Duplicate', full],
    ['Remove', false],
  ]
  const panel = useDialogFocus()
  const firstChoice = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!bars.length) firstChoice.current?.focus()
  }, [bars.length])
  const close = () => {
    s.dialog = ''
    notify()
  }
  return (
    <div className="backdrop" onPointerDown={close}>
      <div
        ref={panel}
        className="dialog chain-editor"
        role="dialog"
        aria-modal="true"
        aria-label="Pattern order"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2>Pattern order</h2>
          <div className="spacer" />
          <TipsButton topic="Chain" />
          <button title="Close" aria-label="Cancel changes" onClick={close}>
            <X />
          </button>
        </header>
        <p>Tap a letter to add a bar. Tap again to repeat it. Empty patterns still take one bar.</p>
        <div className="chain-choices">
          {patterns.map((name, i) => (
            <button
              key={i}
              ref={i === 0 ? firstChoice : undefined}
              className={'soft ' + (emptyBar(song, i) ? 'empty' : '')}
              disabled={full}
              aria-label={'Add pattern ' + name}
              onClick={() => setOrder({ bars: [...bars, i], index: bars.length })}
            >
              {name}
              <small>{emptyBar(song, i) ? 'Empty' : '+ Add'}</small>
            </button>
          ))}
        </div>
        <div className="chain-info">
          <b role="status">
            {bars.length}/{maxBars} bars · {durationLabel(loopTime(bars.length, song.bpm))}
          </b>
          <button onClick={() => setOrder({ bars: [0, 1, 2, 3], index: 0 })}>A → D</button>
          <button disabled={!bars.length} onClick={() => setOrder({ bars: [], index: -1 })}>
            Clear
          </button>
        </div>
        <div
          className="chain-timeline"
          role="group"
          aria-label="Choose a bar to edit"
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return
            const direction = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
            const remove = e.key === 'Delete' || e.key === 'Backspace'
            if (!direction && !remove) return
            e.preventDefault()
            const next = remove
              ? editBar(bars, index, 'Remove')
              : e.shiftKey
                ? editBar(bars, index, direction < 0 ? 'Earlier' : 'Later')
                : { bars, index: index + direction }
            if (next.bars.length && (next.index < 0 || next.index >= next.bars.length)) return
            setOrder(next)
            e.currentTarget.querySelectorAll('button')[next.index]?.focus()
          }}
        >
          {bars.map((n, i) => (
            <button
              key={i}
              aria-current={matches && song.chain && i === s.bar}
              className={emptyBar(song, n) ? 'empty' : ''}
              aria-label={'Bar ' + (i + 1) + ' · ' + patterns[n] + (emptyBar(song, n) ? ' empty' : '')}
              aria-pressed={i === index}
              tabIndex={i === index ? 0 : -1}
              onClick={() => setOrder({ bars, index: i })}
            >
              <small>{i + 1}</small>
              {patterns[n]}
            </button>
          ))}
          {!bars.length && <small>Choose your first pattern above</small>}
        </div>
        {bars.length > 0 && (
          <div className="bar-actions" role="group" aria-label={'Edit bar ' + (index + 1)}>
            {actions.map(([action, disabled]) => (
              <button
                key={action}
                className="soft"
                disabled={disabled}
                onClick={() => setOrder(editBar(bars, index, action))}
              >
                {action}
              </button>
            ))}
          </div>
        )}
        <p>
          Select a numbered bar to edit the order. The last bar loops back to the first. Changing a pattern
          updates every repeat. <b>Follow</b> moves the grid with playback. <b>Loop</b> plays and exports just
          the selected pattern.
        </p>
        <small className="bar-keys">← → select · Shift + ← → move · Delete removes the bar</small>
        <details className="chain-guide">
          <summary>From loop to Full mix</summary>
          <ol>
            <li>
              {example.ready ? (
                <>
                  Try {loop} as your loop and {variation} as the variation.{' '}
                  {example.full ? (
                    <>
                      All slots are in use. <b>Copy</b> replaces the destination.
                    </>
                  ) : (
                    <>
                      For a new variation, <b>Copy</b> to an empty slot and change a step there.
                    </>
                  )}
                </>
              ) : (
                <>
                  In the grid, put steps in {loop}. Choose{' '}
                  <b>
                    {loop} → Copy → {variation}
                  </b>
                  . Select {variation} and change a step.
                </>
              )}
            </li>
            <li>
              {example.ready ? (
                <>
                  Try the order below, then choose <b>Use chain</b>.
                </>
              ) : (
                <>
                  Return via the arrow beside Chain. Choose <b>Clear</b>, tap{' '}
                  <b>{example.bars.map((i) => patterns[i]).join(' ')}</b>, then <b>Use chain</b>.
                </>
              )}
            </li>
            <li>
              In <b>Export</b>, choose <b>2×</b> and <b>Full mix</b> for a{' '}
              {durationLabel(loopTime(example.bars.length * 2, song.bpm))} WAV loop. Choose <b>Song</b> first
              to add a 2 s ending for sharing.
            </li>
          </ol>
          {example.ready && (
            <button className="soft" onClick={() => setOrder({ bars: example.bars, index: 0 })}>
              Try {orderLabel(example.bars)}
            </button>
          )}
        </details>
        <button
          className="primary"
          disabled={!bars.length}
          onClick={() => {
            if (!matches || !song.chain) changeChain(true, bars, true)
            close()
          }}
        >
          Use chain
        </button>
      </div>
    </div>
  )
}
