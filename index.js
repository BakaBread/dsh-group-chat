/**
 * `@local/dsh-group-chat` host half.
 *
 * Registers one local HTTP prefix (the panel's data face) and owns the rotation
 * engine. The page itself is contributed by the browser half through the
 * layout's `main` slot and the sidebar's `panellist` slot.
 */

import { GroupStore, dataDir, stateFile } from './lib/store.js'
import { Engine } from './lib/engine.js'
import { createHandler } from './lib/http.js'

/** Cordis plugin name. */
export const name = 'group-chat'

/** Services this half cannot run without. */
export const inject = ['webServer', 'connection', 'connection.authentication', 'agents']

/** Route prefix the panel talks to. */
const API = '/dsh-plugins/group-chat/api'

/**
 * Mount the plugin on one host context.
 * @param {object} ctx - Cordis context.
 */
export function apply(ctx) {
  ctx.effect(() => {
    const store = new GroupStore(stateFile())

    /** Replaced with the HTTP half's broadcaster once it exists. */
    let emit = () => {}

    const engine = new Engine(ctx, store, event => emit(event))

    const snapshot = async () => ({
      groups: store.list(),
      running: Object.fromEntries(store.list().map(group => [group.id, engine.running(group.id)])),
    })

    const http = createHandler({ store, engine, snapshot, dataDir })
    emit = http.emit

    const reject = req => {
      if (typeof ctx.connection.requestRejection === 'function') return ctx.connection.requestRejection(req)
      if (typeof ctx.connection.admit !== 'function') return undefined
      const admission = ctx.connection.admit(req)
      return 'rejection' in admission ? admission.rejection : undefined
    }

    const handler = (req, res) => {
      const rejection = reject(req)
      if (rejection !== undefined && rejection !== null) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
        res.end(typeof rejection === 'string' ? rejection : 'forbidden')
        return
      }
      void http.handle(req, res).catch(error => {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(error?.message ?? error) }))
      })
    }

    const disposeRoute = ctx.webServer.register({ kind: 'prefix', path: API, handler })

    return () => {
      disposeRoute()
      for (const group of store.list()) engine.cancel(group.id)
    }
  }, 'group-chat: local HTTP and rotation engine')
}
