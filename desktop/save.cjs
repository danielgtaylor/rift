const { open, rename, unlink } = require('node:fs/promises')
const { dirname, join } = require('node:path')
const { randomUUID } = require('node:crypto')

// The native picker confirms the destination. A failed write (for example,
// a full disk) must leave the user's previous file intact. Stay on the same
// volume so the final rename is atomic.
async function saveFile(destination, bytes) {
  const temporary = join(dirname(destination), '.rift-' + randomUUID() + '.tmp')
  const file = await open(temporary, 'wx', 0o600)
  try {
    try {
      await file.writeFile(bytes)
      await file.sync()
    } finally {
      await file.close()
    }
    await rename(temporary, destination)
  } catch (error) {
    await unlink(temporary).catch(() => {})
    throw error
  }
}

module.exports = { saveFile }
