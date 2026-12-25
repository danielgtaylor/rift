const { createHash } = require('node:crypto')
const path = require('node:path')

// A name or app version alone cannot distinguish local builds. Hash the
// packaged source and assets, without changing the bundle ID or project path.
function buildID(archive) {
  return createHash('sha256').update(archive).digest('hex').slice(0, 10)
}

function macIdentity(executable, home, version, id) {
  const bundle = path.resolve(executable, '../../..')
  const name = path.basename(bundle)
  const installed = ['/Applications', path.join(home, 'Applications')].some((folder) =>
    bundle.startsWith(folder + path.sep),
  )
  const copy = name === 'Rift.app' ? '' : ' · ' + name
  const location = installed ? '' : ' · Outside Applications'
  return { id, bundle, title: 'Rift ' + version + ' · ' + id + copy + location }
}

module.exports = { buildID, macIdentity }
