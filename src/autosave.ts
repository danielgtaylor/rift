import type { Song } from './model.ts'
import { Connection } from './database.ts'

export type Draft = { key: number; name: string; time: number }
export interface Saved {
  dirty?: boolean
  draft?: Draft
  song: Song
  clips: Record<number, Float32Array>
}

// 'sets' already contains named projects (strings), earlier drafts (1,3,4,5)
// and the old autosave ('',2). Only the index and song are rewritten on a
// knob edit. A separate record holds the immutable audio for each branch.
export const draftIndex = 5
const indexKey = 6
const limit = 8
type Branch = Draft & { revision: number }
const audioKey = (key: number) => ['clips', key]

function get<T>(store: IDBObjectStore, key: IDBValidKey): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = store.get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function read(store: IDBObjectStore, key: number): Promise<Saved | undefined> {
  const [song, clips] = await Promise.all([
    get<Omit<Saved, 'clips'>>(store, key), get<Saved['clips']>(store, audioKey(key)),
  ])
  if (song?.song && clips) return { ...song, clips }
}

// Some 1.9.0 builds can still write the former two-part autosave after a
// newer build has created branches. Read both halves in the same transaction.
async function readOlder(store: IDBObjectStore) {
  const saved = await get<Saved & { audioId?: string }>(store, '')
  if (saved?.audioId) {
    const edits = await get<Omit<Saved, 'clips'> & { audioId: string }>(store, 2)
    if (edits?.audioId === saved.audioId) Object.assign(saved, edits)
  }
  if (saved?.song && saved.clips) return saved
}

export function recoveredName(name: string, library: string[]) {
  for (let i = 1; ; i++) {
    const suffix = ' (recovered' + (i === 1 ? '' : ' ' + i) + ')'
    const candidate = name.slice(0, 40 - suffix.length).trimEnd() + suffix
    if (!library.includes(candidate)) return candidate
  }
}

export interface Resumed {
  saved?: Saved
  entry?: Draft
  others: Draft[]
  older: boolean
  skipped: number
}

export class Autosaves {
  private db: Connection
  private current?: Branch
  private previous?: Saved['clips']
  private unreadable = new Set<number>()
  private attempt = 0

  constructor(source: Connection | Promise<IDBDatabase>) {
    this.db = source instanceof Connection ? source : new Connection(() => source)
  }

  get key() { return this.current?.key }

  // Edits began without the stored session. Its result can still be listed,
  // but later writes must start a new branch instead of replacing that one.
  abandon() {
    this.attempt++
    this.current = this.previous = undefined
  }

  resume(preferred?: number) {
    this.abandon()
    this.unreadable.clear()
    const attempt = this.attempt
    return this.db.use('readonly', store => this.scan(store, attempt, preferred))
  }

  private async scan(store: IDBObjectStore, attempt: number, preferred?: number): Promise<Resumed> {
    const db = store.transaction.db
    const entries = (await get<Branch[]>(store, indexKey)) ?? []
    const preferredEntry = entries.find(entry => entry.key === preferred)
    const candidates = preferredEntry ? [preferredEntry, ...entries.filter(e => e !== preferredEntry)] : entries
    for (const latest of candidates) {
      let saved: Saved | undefined
      try {
        saved = await read(store, latest.key)
      } catch {
        // Request errors can abort the transaction. Reopen it for the
        // remaining candidates, keeping each song and its clips together.
        store = db.transaction('sets').objectStore('sets')
      }
      // An incomplete pair should not hide the remaining work. Never repair
      // or prune the stored index during a read.
      if (!saved) {
        this.unreadable.add(latest.revision)
        continue
      }
      if (attempt === this.attempt) {
        this.current = latest
        this.previous = saved.clips
      }
      // Don't load a second set of potentially large samples just to show a link.
      const older = await new Promise<boolean>((resolve, reject) => {
        const request = store.getKey('')
        request.onsuccess = () => resolve(request.result !== undefined)
        request.onerror = () => reject(request.error)
      }).catch(() => false)
      const skipped = this.unreadable.size
      return { saved, entry: latest, others: candidates.slice(skipped + 1), older, skipped }
    }
    const saved = await readOlder(store)
    return { saved, others: [], older: !!saved, skipped: this.unreadable.size }
  }

  async olderName() {
    const source = await this.db.use('readonly', readOlder)
    return source?.song.name
  }

  async olderCopy(library: string[]) {
    const source = await this.db.use('readonly', readOlder)
    if (!source) return
    const { song, clips } = source
    return { song: { ...song, name: recoveredName(song.name, library) }, clips, dirty: true }
  }

  async open(key: number) {
    return this.db.use('readonly', store => read(store, key))
  }

  // Re-read history inside the write transaction. Another tab may also be
  // switching projects. Never rotate over a key chosen from stale UI state.
  async remember(draft: Draft, saved: Saved, legacy: Draft[]) {
    return this.db.use('readwrite', store => new Promise<Draft[]>((resolve, reject) => {
      const tx = store.transaction
      const request = store.get(draftIndex)
      tx.onabort = () => reject(tx.error ?? Error('Draft interrupted'))
      request.onsuccess = () => {
        const entries: Draft[] = [draft, ...(request.result ?? legacy)]
        store.add(saved, draft.key)
        for (const old of entries.splice(3)) store.delete(old.key)
        store.put(entries, draftIndex)
        tx.oncomplete = () => resolve(entries)
        tx.commit?.()
      }
    }))
  }

  async write(saved: Saved) {
    return this.db.use('readwrite', store => new Promise<Branch[]>((resolve, reject) => {
      const tx = store.transaction
      const request = store.get(indexKey)
      tx.onabort = () => reject(tx.error ?? Error('Autosave interrupted'))
      request.onsuccess = () => {
        const list: Branch[] = request.result ?? []
        const revision = (list[0]?.revision ?? 0) + 1
        // A different window may have edited our base since resume. Fork
        // once, then keep updating our own branch, even on alternating writes.
        const base = list.find(x => x.revision === this.current?.revision)
        const key = base?.key ?? -revision
        const entry = { key, revision, name: saved.song.name, time: Date.now() }
        const entries = [entry, ...list.filter(x => x.key !== key)]
        const { clips, ...edits } = saved
        const previous = this.previous
        const ids = Object.keys(clips).map(Number)
        if (!base || !previous || ids.length !== Object.keys(previous).length ||
            ids.some(id => clips[id] !== previous[id])) {
          store.put(clips, audioKey(key))
        }
        store.put(edits, key)
        for (const old of entries.splice(limit)) {
          store.delete(old.key)
          store.delete(audioKey(old.key))
        }
        store.put(entries, indexKey)
        // Leave the older autosave intact for recovery or a rollback.
        tx.oncomplete = () => {
          this.current = entry
          this.previous = clips
          resolve(entries.slice(1).filter(entry => !this.unreadable.has(entry.revision)))
        }
        // Start committing as soon as every write is queued. An immediate
        // navigation can otherwise interrupt the implicit commit.
        tx.commit?.()
      }
    }))
  }
}
