/**
 * Recordings that are not turned into text yet, kept in this browser (owner, 5 Dec 2026, HPD-197),
 * so a refresh or a closed tab never loses an idea. Each one is removed as soon as its text arrives
 * or the person removes it, and anything older than 7 days is dropped.
 * Stays on this device only; never sent anywhere except to Hiba's transcription when retried.
 * If the browser blocks storage, recording still works; the recording is then kept only while the page is open.
 */
const DB_NAME = 'hiba-recordings'
const STORE = 'recordings'
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export interface SavedRecording { audio: Blob; seconds: number; savedAt: number }

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode)
      const req = work(tx.objectStore(STORE))
      tx.oncomplete = () => { db.close(); resolve(req.result ?? null) }
      tx.onerror = () => { db.close(); resolve(null) }
      tx.onabort = () => { db.close(); resolve(null) }
    } catch {
      db.close()
      resolve(null)
    }
  })
}

/** True when the recording is safely stored on this device. */
export async function saveRecording(key: string, audio: Blob, seconds: number): Promise<boolean> {
  const entry: SavedRecording = { audio, seconds, savedAt: Date.now() }
  return (await run('readwrite', (s) => s.put(entry, key))) !== null
}

export async function loadRecording(key: string): Promise<SavedRecording | null> {
  const entry = await run<SavedRecording | undefined>('readonly', (s) => s.get(key) as IDBRequest<SavedRecording | undefined>)
  if (!entry || !(entry.audio instanceof Blob) || entry.audio.size === 0) return null
  if (Date.now() - entry.savedAt > MAX_AGE_MS) {
    await removeRecording(key)
    return null
  }
  return entry
}

export async function removeRecording(key: string): Promise<void> {
  await run('readwrite', (s) => s.delete(key))
}
