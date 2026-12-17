import { useSyncExternalStore } from 'react'

export const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches
// A small iPad window can have enough width for two stacked editors but
// too little height to play the keys below them.
const narrow = matchMedia('(max-width: 699px), (orientation: portrait) and (max-height: 819px)')
const short = matchMedia('(max-height: 569px) and (orientation: landscape)')
function subscribe(resize: () => void) {
  const media = [narrow, short]
  media.forEach((query) => query.addEventListener('change', resize))
  return () => media.forEach((query) => query.removeEventListener('change', resize))
}
export function phoneLayout() {
  return !touch ? '' : short.matches ? 'wide' : narrow.matches ? 'portrait' : ''
}
export function usePhoneLayout() {
  return useSyncExternalStore(subscribe, phoneLayout)
}
