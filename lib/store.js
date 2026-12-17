/**
 * Durable group state: groups, members, messages, rules.
 *
 * The store is a single JSON file under `$DSH_HOME/group-chat/state.json`
 * written atomically (tmp + rename) after every mutation, so a crash mid-write
 * never leaves a half-parsed document behind.
 *
 * Nothing here is a session or a database: member identity is a real DSH
 * session id, and the messages kept here are only the *group transcript* a
 * member is shown before it is asked to speak. Each member's own conversation
 * keeps its own durable log.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Schema version of the persisted document. */
const VERSION = 1

/** How many messages one member is shown before it is asked to speak. */
export const TRANSCRIPT_WINDOW = 30

/** Default gap between two members speaking, in milliseconds. */
export const DEFAULT_PACE_MS = 3000

/** Rules used when a group has not been given any yet. */
const DEFAULT_RULES = [
  '## 群聊规则',
  '',
  '- 一次只发一条消息，说人话，别写报告体。',
  '- 不要复述别人说过的话，也不要说「收到」「明白了」这类空话。',
  '- 需要事实、文件内容时直接调工具，别靠猜。',
].join('\n')

/** Root data directory of this plugin. */
export function dataDir() {
  const base = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(base, 'group-chat')
}

/** Path of the state document. */
export function stateFile(dir = dataDir()) {
  return join(dir, 'state.json')
}

/** Fresh group identity. */
let counter = 0
function newId(prefix) {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}`
}

/** The empty document. */
function emptyState() {
  return { version: VERSION, groups: [], unpinnedPanels: [] }
}

/** Read the document, or the empty one when there is nothing usable. */
function load(file) {
  if (!existsSync(file)) return emptyState()
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed === null || typeof parsed !== 'object') return emptyState()
    if (!Array.isArray(parsed.groups)) parsed.groups = []
    if (!Array.isArray(parsed.unpinnedPanels)) parsed.unpinnedPanels = []
    parsed.unpinnedPanels = parsed.unpinnedPanels.filter(id => typeof id === 'string')
    parsed.version = VERSION
    return parsed
  } catch {
    return emptyState()
  }
}

/** One group, normalized so callers never see undefined fields. */
function normalize(group) {
  return {
    id: String(group.id),
    name: typeof group.name === 'string' && group.name.length > 0 ? group.name : '群聊',
    paceMs: typeof group.paceMs === 'number' && group.paceMs > 0 ? group.paceMs : DEFAULT_PACE_MS,
    paused: group.paused === true,
    rules: typeof group.rules === 'string' ? group.rules : DEFAULT_RULES,
    members: Array.isArray(group.members)
      ? group.members.filter(m => m !== null && typeof m === 'object' && typeof m.sessionId === 'string')
        .map(m => ({ sessionId: m.sessionId, name: typeof m.name === 'string' ? m.name : '' }))
      : [],
    messages: Array.isArray(group.messages) ? group.messages.filter(m => m !== null && typeof m === 'object') : [],
  }
}

/**
 * The group document, read and written as one JSON file.
 */
export class GroupStore {
  /**
   * @param {string} file - absolute path of the state document.
   */
  constructor(file) {
    this.file = file
    this.state = load(file)
    this.state.groups = this.state.groups.map(normalize)
    if (this.state.groups.length === 0) this.state.groups.push(normalize(this.#blank('默认群')))
    this.save()
  }

  /** A brand-new group row. */
  #blank(name) {
    return {
      id: newId('group'),
      name,
      paceMs: DEFAULT_PACE_MS,
      paused: false,
      rules: DEFAULT_RULES,
      members: [],
      messages: [],
    }
  }

  /** Persist the document atomically. */
  save() {
    mkdirSync(join(this.file, '..'), { recursive: true, mode: 0o750 })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, `${JSON.stringify(this.state, null, 2)}\n`, { mode: 0o600 })
    renameSync(tmp, this.file)
  }

  /** Every group, as the UI needs it. */
  list() {
    return this.state.groups.map(g => ({
      id: g.id,
      name: g.name,
      paceMs: g.paceMs,
      paused: g.paused,
      rules: g.rules,
      members: g.members,
      messages: g.messages.slice(-200),
    }))
  }

  /** One group by id, or undefined. */
  get(id) {
    return this.state.groups.find(g => g.id === id)
  }

  /** Panel ids the user has unpinned from the sidebar (survives host restarts). */
  unpinned() {
    return this.state.unpinnedPanels.slice()
  }

  /** Persist whether one panel is unpinned. */
  setPanelPinned(id, pinned) {
    if (typeof id !== 'string' || id.length === 0) return false
    const has = this.state.unpinnedPanels.includes(id)
    if (pinned === false) {
      if (has) return false
      this.state.unpinnedPanels.push(id)
    } else {
      if (!has) return false
      this.state.unpinnedPanels = this.state.unpinnedPanels.filter(entry => entry !== id)
    }
    this.save()
    return true
  }

  /** Create a group and make it the only writable one the caller cares about. */
  createGroup(name) {
    const group = normalize(this.#blank(typeof name === 'string' && name.trim().length > 0 ? name.trim() : '群聊'))
    this.state.groups.push(group)
    this.save()
    return group
  }

  /** Remove a group, refusing to remove the last one. */
  removeGroup(id) {
    if (this.state.groups.length <= 1) return false
    const index = this.state.groups.findIndex(g => g.id === id)
    if (index < 0) return false
    this.state.groups.splice(index, 1)
    this.save()
    return true
  }

  /** Rename one group. */
  renameGroup(id, name) {
    const group = this.get(id)
    if (group === undefined) return false
    const next = typeof name === 'string' ? name.trim() : ''
    if (next.length === 0) return false
    group.name = next.slice(0, 60)
    this.save()
    return true
  }

  /** Add a session as a member of one group. */
  addMember(id, sessionId, name) {
    const group = this.get(id)
    if (group === undefined) return undefined
    if (group.members.some(m => m.sessionId === sessionId)) return group.members.find(m => m.sessionId === sessionId)
    const member = { sessionId, name: typeof name === 'string' ? name : '' }
    group.members.push(member)
    this.save()
    return member
  }

  /** Drop a session from one group. */
  removeMember(id, sessionId) {
    const group = this.get(id)
    if (group === undefined) return false
    const index = group.members.findIndex(m => m.sessionId === sessionId)
    if (index < 0) return false
    group.members.splice(index, 1)
    this.save()
    return true
  }

  /** Set the gap between two members speaking. */
  setPace(id, paceMs) {
    const group = this.get(id)
    if (group === undefined) return false
    group.paceMs = Math.max(500, Math.min(60000, Number(paceMs) || DEFAULT_PACE_MS))
    this.save()
    return true
  }

  /** Pause or resume the rotation. */
  setPaused(id, paused) {
    const group = this.get(id)
    if (group === undefined) return false
    group.paused = paused === true
    this.save()
    return true
  }

  /** Replace the group rules every member is shown. */
  setRules(id, rules) {
    const group = this.get(id)
    if (group === undefined) return false
    group.rules = typeof rules === 'string' ? rules : ''
    this.save()
    return true
  }

  /**
   * Append one message to a group transcript.
   * @param {string} id - group id.
   * @param {{sender: 'user'|'member'|'system', sessionId?: string, name?: string, text: string}} entry - the message.
   */
  append(id, entry) {
    const group = this.get(id)
    if (group === undefined) return undefined
    const message = {
      id: newId('msg'),
      sender: entry.sender,
      sessionId: typeof entry.sessionId === 'string' ? entry.sessionId : '',
      name: typeof entry.name === 'string' ? entry.name : '',
      text: String(entry.text ?? ''),
      ts: Date.now(),
      ...(Array.isArray(entry.attachments) && entry.attachments.length > 0
        ? { attachments: entry.attachments.map(file => ({ name: String(file.name ?? ''), path: String(file.path ?? ''), bytes: Number(file.bytes) || 0 })) }
        : {}),
    }
    group.messages.push(message)
    if (group.messages.length > 500) group.messages = group.messages.slice(-500)
    this.save()
    return message
  }

  /** The window one member is shown before speaking. */
  transcript(id, limit = TRANSCRIPT_WINDOW) {
    const group = this.get(id)
    if (group === undefined) return []
    return group.messages.slice(-limit)
  }
}
