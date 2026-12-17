/**
 * Local HTTP face of the group panel.
 *
 * Same shape the Teahouse plugin uses: one registered prefix route carrying
 * plain JSON endpoints plus one SSE stream, admitted through the Host's
 * connection service before anything is read.
 */

import { contentText } from './text.js'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Largest JSON body accepted from the page (attachments are base64 inside it). */
const BODY_LIMIT = 24 * 1024 * 1024

/** Sanitize an uploaded file name to a safe basename. */
function safeName(name) {
  return String(name ?? 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file'
}

/**
 * Save one base64 attachment under the group's uploads dir.
 * @returns {{name: string, path: string, bytes: number}} the stored record.
 */
function saveAttachment(rootDir, groupId, attachment) {
  const name = safeName(attachment.name)
  const data = typeof attachment.data === 'string' ? attachment.data : ''
  const buffer = Buffer.from(data, 'base64')
  const dir = join(rootDir, 'uploads', groupId)
  mkdirSync(dir, { recursive: true, mode: 0o750 })
  const target = join(dir, `${Date.now().toString(36)}-${name}`)
  writeFileSync(target, buffer, { mode: 0o600 })
  return { name, path: target, bytes: buffer.length }
}

/** Read one JSON body. */
async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > BODY_LIMIT) throw new Error('body too large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return {}
  }
}

/** Write one JSON response. */
function json(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/**
 * Build the request handler for one group store and engine.
 * @param {object} deps - the store, the engine, and the panel payload reader.
 */
export function createHandler(deps) {
  const { store, engine, snapshot, dataDir } = deps

  /** Every open SSE response. */
  const streams = new Set()

  /** Push one change to every open panel. */
  function emit(event) {
    const line = `data: ${JSON.stringify(event)}\n\n`
    for (const res of streams) {
      try {
        res.write(line)
      } catch {
        streams.delete(res)
      }
    }
  }

  /** Serve one request. */
  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.replace(/^.*\/api/i, '').replace(/^\//, '') || 'state'

    if (req.method === 'GET' && path === 'events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      })
      res.write(`retry: 1000\n\n`)
      streams.add(res)
      req.on('close', () => streams.delete(res))
      return
    }

    if (req.method === 'GET' && path === 'state') {
      const state = await snapshot()
      json(res, 200, { ...state, unpinned: store.unpinned() })
      return
    }

    if (req.method === 'GET' && path === 'pins') {
      json(res, 200, { unpinned: store.unpinned() })
      return
    }

    if (req.method !== 'POST') {
      json(res, 405, { error: 'method not allowed' })
      return
    }

    const body = await readJson(req)

    switch (path) {
      case 'message': {
        const group = store.get(String(body.groupId ?? ''))
        const text = typeof body.text === 'string' ? body.text.trim() : ''
        const incoming = Array.isArray(body.attachments) ? body.attachments : []
        if (group === undefined || (text.length === 0 && incoming.length === 0)) {
          json(res, 400, { error: '缺群或内容' })
          return
        }
        const saved = incoming.map(item => saveAttachment(dataDir(), group.id, item))
        store.append(group.id, { sender: 'user', text, attachments: saved })
        emit({ kind: 'message', groupId: group.id })
        const targets = Array.isArray(body.targets) ? body.targets.map(String).filter(Boolean) : undefined
        if (Array.isArray(targets) && targets.length === 0) {
          // Explicit "no one" — record the message, wake nobody.
          json(res, 200, { ok: true, spoke: [] })
          return
        }
        engine.start(group.id, targets)
        json(res, 200, { ok: true })
        return
      }
      case 'speak': {
        // Manual: ask specific member(s) to speak now, without a new user message.
        const group = store.get(String(body.groupId ?? ''))
        const targets = Array.isArray(body.targets) ? body.targets.map(String).filter(Boolean) : []
        if (group === undefined || targets.length === 0) {
          json(res, 400, { error: '缺群或成员' })
          return
        }
        engine.start(group.id, targets)
        json(res, 200, { ok: true })
        return
      }
      case 'pace': {
        store.setPace(String(body.groupId ?? ''), body.paceMs)
        emit({ kind: 'group', groupId: String(body.groupId ?? '') })
        json(res, 200, { ok: true })
        return
      }
      case 'pause': {
        store.setPaused(String(body.groupId ?? ''), body.paused === true)
        emit({ kind: 'group', groupId: String(body.groupId ?? '') })
        json(res, 200, { ok: true })
        return
      }
      case 'rules': {
        store.setRules(String(body.groupId ?? ''), body.rules)
        emit({ kind: 'group', groupId: String(body.groupId ?? '') })
        json(res, 200, { ok: true })
        return
      }
      case 'panel/pin': {
        // Persist the sidebar pin choice for this panel so it survives a host restart.
        const changed = store.setPanelPinned(String(body.id ?? ''), body.pinned === true)
        json(res, 200, { ok: true, changed, unpinned: store.unpinned() })
        return
      }
      case 'member/add': {
        const group = store.get(String(body.groupId ?? ''))
        const sessionId = String(body.sessionId ?? '')
        if (group === undefined || sessionId.length === 0) {
          json(res, 400, { error: '缺群或会话' })
          return
        }
        store.addMember(group.id, sessionId, String(body.name ?? ''))
        emit({ kind: 'group', groupId: group.id })
        json(res, 200, { ok: true })
        return
      }
      case 'member/remove': {
        store.removeMember(String(body.groupId ?? ''), String(body.sessionId ?? ''))
        emit({ kind: 'group', groupId: String(body.groupId ?? '') })
        json(res, 200, { ok: true })
        return
      }
      case 'group/add': {
        const group = store.createGroup(body.name)
        emit({ kind: 'group', groupId: group.id })
        json(res, 200, { ok: true, groupId: group.id })
        return
      }
      case 'group/remove': {
        const removed = store.removeGroup(String(body.groupId ?? ''))
        emit({ kind: 'group', groupId: String(body.groupId ?? '') })
        json(res, removed ? 200 : 400, removed ? { ok: true } : { error: '最后一群不能删' })
        return
      }
      case 'group/rename': {
        const ok = store.renameGroup(String(body.groupId ?? ''), body.name)
        emit({ kind: 'group', groupId: String(body.groupId ?? '') })
        json(res, ok ? 200 : 400, ok ? { ok: true } : { error: '群不存在或名字为空' })
        return
      }
      default:
        json(res, 404, { error: 'unknown route' })
    }
  }

  return { handle, emit }
}

export { contentText }
