import type { Song } from './model.ts'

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
  if (song && clips) return { ...song, clips }
}

export class Autosaves {
  private connection: Promise<IDBDatabase>
  private current?: Branch
  private previous?: Saved['clips']

  constructor(connection: Promise<IDBDatabase>) {
    this.connection = connection
  }

  get key() { return this.current?.key }

  async resume(preferred?: number) {
    const store = (await this.connection).transaction('sets').objectStore('sets')
    const entries = (await get<Branch[]>(store, indexKey)) ?? []
    const latest = entries.find(entry => entry.key === preferred) ?? entries[0]
    const others = entries.filter(entry => entry !== latest)
    if (latest) {
      const saved = await read(store, latest.key)
      if (!saved) throw Error('Incomplete autosave')
      this.current = latest
      this.previous = saved.clips
      return { saved, others }
    }
    // Read both halves of the pre-branch format in a single transaction.
    const saved = await get<Saved & { audioId?: string }>(store, '')
    if (saved?.audioId) {
      const edits = await get<Omit<Saved, 'clips'> & { audioId: string }>(store, 2)
      if (edits?.audioId === saved.audioId) Object.assign(saved, edits)
    }
    return { saved, others }
  }

  async open(key: number) {
    return read((await this.connection).transaction('sets').objectStore('sets'), key)
  }

  // Re-read history inside the write transaction. Another tab may also be
  // switching projects. Never rotate over a key chosen from stale UI state.
  async remember(draft: Draft, saved: Saved, legacy: Draft[]) {
    const connection = await this.connection
    return new Promise<Draft[]>((resolve, reject) => {
      const tx = connection.transaction('sets', 'readwrite')
      const store = tx.objectStore('sets')
      const request = store.get(draftIndex)
      tx.onabort = () => reject(tx.error ?? Error('Draft interrupted'))
      request.onsuccess = () => {
        const entries: Draft[] = [draft, ...(request.result ?? legacy)]
        store.add(saved, draft.key)
        for (const old of entries.splice(3)) store.delete(old.key)
        store.put(entries, draftIndex)
        tx.oncomplete = () => resolve(entries)
      }
    })
  }

  async write(saved: Saved) {
    const connection = await this.connection
    return new Promise<Branch[]>((resolve, reject) => {
      const tx = connection.transaction('sets', 'readwrite')
      const store = tx.objectStore('sets')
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
        if (!list.length) {
          store.delete('')
          store.delete(2)
        }
        tx.oncomplete = () => {
          this.current = entry
          this.previous = clips
          resolve(entries.slice(1))
        }
      }
    })
  }
}
