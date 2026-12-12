import { useSyncExternalStore } from 'react'

export const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches
const narrow = matchMedia('(max-width: 699px)')
const short = matchMedia('(max-height: 539px) and (max-width: 1023px) and (orientation: landscape)')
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
