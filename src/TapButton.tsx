import { useState, type ComponentProps } from 'react'
import { SecondTap } from './second-tap.ts'

type Props = Omit<
  ComponentProps<'button'>,
  | 'onClick'
  | 'onPointerDown'
  | 'onPointerMove'
  | 'onPointerUp'
  | 'onPointerCancel'
  | 'onPointerLeave'
  | 'onLostPointerCapture'
> & { onTap: () => void }

// A button that also works while another finger holds a note.
export function TapButton({ onTap, ...props }: Props) {
  const [tap] = useState(() => new SecondTap())
  return (
    <button
      {...props}
      onPointerDown={(e) => tap.down(e)}
      onPointerMove={(e) => tap.move(e)}
      onPointerUp={(e) => {
        // Touch capture keeps sending events here after the finger slides off.
        const inside = e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))
        if (tap.up(e, inside)) onTap()
      }}
      onPointerCancel={(e) => tap.cancel(e.pointerId)}
      onPointerLeave={(e) => tap.cancel(e.pointerId)}
      onLostPointerCapture={(e) => tap.cancel(e.pointerId)}
      onClick={(e) => {
        if (tap.click(e)) onTap()
      }}
    />
  )
}
