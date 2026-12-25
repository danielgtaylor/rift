const noop = () => {}

// A browser can drop an open database, mostly while the page is in the
// background. Reopen it on demand and keep operations in the order requested.
export class Connection {
  private open: () => Promise<IDBDatabase>
  private opening?: Promise<IDBDatabase>
  private db?: IDBDatabase
  private tail: Promise<void> = Promise.resolve()

  constructor(open: () => Promise<IDBDatabase>) {
    this.open = open
  }

  get connected() {
    return !!this.db
  }

  private connect() {
    if (this.opening) return this.opening
    const opening = this.open().then((db) => {
      this.db = db
      db.addEventListener('close', () => this.drop(db))
      return db
    })
    this.opening = opening
    opening.catch(() => {
      if (this.opening === opening) this.opening = undefined
    })
    return opening
  }

  private drop(db: IDBDatabase) {
    if (this.db === db) this.db = this.opening = undefined
    db.close()
  }

  private async start<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>) {
    for (let attempt = 0; ; attempt++) {
      const db = await this.connect()
      let tx: IDBTransaction
      try {
        tx = db.transaction('sets', mode)
      } catch (error) {
        if ((error as Error | null)?.name !== 'InvalidStateError') throw error
        // The connection was already closed, so nothing has been queued.
        // This is the only failure that is safe to repeat for every write.
        this.drop(db)
        if (attempt) throw error
        continue
      }
      // Wrap the result. Later operations wait for this one to start, not finish.
      return { db, done: run(tx.objectStore('sets')) }
    }
  }

  async use<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>): Promise<T> {
    const turn = this.tail.then(() => this.start(mode, run))
    this.tail = turn.then(noop, noop)
    const { db, done } = await turn
    try {
      return await done
    } catch (error) {
      // WebKit reports a lost storage process as UnknownError. A write may or
      // may not have landed, so never replay it. Just reopen for the next one.
      const name = (error as Error | null)?.name
      if (name === 'UnknownError' || name === 'InvalidStateError') this.drop(db)
      throw error
    }
  }
}

// The work itself continues after a timeout. The caller decides what a late result may do.
export async function within<T>(work: Promise<T>, ms: number): Promise<{ value: T } | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms)
  })
  try {
    return await Promise.race([work.then((value) => ({ value })), timeout])
  } finally {
    clearTimeout(timer)
  }
}
