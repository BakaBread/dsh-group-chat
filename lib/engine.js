/**
 * Rotation engine: one real DSH conversation speaks at a time.
 *
 * A member is a session id. Speaking means: frame the group transcript plus the
 * group rules into one user message, hand it to `agent.followup()` — which
 * wakes an idle conversation and queues behind a running one — then read that
 * conversation's own durable events until the turn it opened has produced an
 * `assistant/message`.
 *
 * No model call is written here, which is the point: a member keeps its own
 * workspace, its own AGENTS.md, its own tools, its own memory. The plugin only
 * decides *who speaks next* and *what they were shown*.
 */

import { randomUUID } from 'node:crypto'
import { contentText } from './text.js'

/** How long one member may take to answer before the rotation moves on. */
const SPEAK_TIMEOUT_MS = 180000

/** How often the wait loop samples the member's durable log. */
const WAIT_TICK_MS = 400

/** Resolve a session id to a live agent, resuming it when nothing holds it. */
async function ensureAgent(ctx, sessionId) {
  const live = ctx.agents.get(sessionId)
  if (live !== undefined) return live
  if (typeof ctx.agents.resume !== 'function') return undefined
  try {
    return await ctx.agents.resume({ resumeSessionId: sessionId })
  } catch {
    return undefined
  }
}

/** Read one conversation's events without waking it. */
function eventsOf(agent) {
  try {
    return agent.session.ownEvents()
  } catch {
    return []
  }
}

/** Sleep, without ever holding the rotation on a promise that cannot settle. */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** The name a member is addressed by. */
function memberLabel(member, fallback) {
  if (typeof member.name === 'string' && member.name.trim().length > 0) return member.name.trim()
  return fallback
}

/**
 * The message one member receives when it is its turn.
 * @param {object} group - the group row.
 * @param {string} label - the speaking member's name.
 * @param {Array} transcript - messages the member is shown.
 */
function frameTurn(group, label, transcript) {
  const lines = transcript.map(message => {
    const who = message.sender === 'user' ? '主人' : (message.name || '某成员')
    const files = Array.isArray(message.attachments) && message.attachments.length > 0
      ? `\n[附件] ${message.attachments.map(file => `${file.name} → ${file.path}`).join('；')}`
      : ''
    return `${who}：${String(message.text ?? '').replace(/\s+$/g, '')}${files}`
  })
  return [
    `[群聊：${group.name}]`,
    `你在本群里的身份是「${label}」。下面是最近的群聊记录：`,
    '',
    lines.length === 0 ? '（还没有人说话）' : lines.join('\n'),
    '',
    group.rules.trim(),
    '',
    '[轮到你说话了]',
    '上面这些是**记录**，不是让你复述的内容。现在只输出你要发进群里的那一条消息：',
    '- 直接开口，不要写「收到」「我看了记录」这类回应记录的话',
    '- 需要读文件、跑命令、查资料就直接调工具，不要假装调用了',
    '- 记录里带 [附件] 路径的，图片用 read_image 看，文件用 read 读',
    '- 说完了就停，别替别人说话，也别总结全场',
  ].join('\n')
}

/**
 * Drive one group's rotation.
 *
 * One `run` pass lets each member speak once, in member order, separated by the
 * group's pace. The pass stops early when the group is paused, when a member
 * cannot be resumed, or when the caller aborts (a new user message supersedes
 * the pass in flight).
 */
export class Engine {
  /**
   * @param {object} ctx - host context carrying `agents`.
   * @param {import('./store.js').GroupStore} store - the durable state.
   * @param {(event: object) => void} emit - pushes one change to the open panel.
   */
  constructor(ctx, store, emit) {
    this.ctx = ctx
    this.store = store
    this.emit = emit
    /** One abort controller per group, so a newer pass can supersede the old one. */
    this.runs = new Map()
  }

  /** Whether a pass is running for one group. */
  running(groupId) {
    return this.runs.has(groupId)
  }

  /** Cancel the pass in flight for one group. */
  cancel(groupId) {
    const run = this.runs.get(groupId)
    if (run !== undefined) run.abort()
    this.runs.delete(groupId)
  }

  /**
   * Start a pass: the user just spoke, now the members answer in turn.
   * A pass already running for this group is superseded.
   * @param {string} groupId - group to drive.
   * @param {string[]|undefined} targets - session ids to let speak, in order;
   *   when omitted every member speaks once in member order.
   */
  start(groupId, targets) {
    this.cancel(groupId)
    const controller = new AbortController()
    this.runs.set(groupId, controller)
    this.emit({ kind: 'running', groupId, running: true })
    const done = () => {
      if (this.runs.get(groupId) === controller) this.runs.delete(groupId)
      this.emit({ kind: 'running', groupId, running: false })
    }
    const picked = Array.isArray(targets) ? targets.filter(id => typeof id === 'string' && id.length > 0) : undefined
    this.#pass(groupId, controller.signal, picked).then(done, done)
    return controller.signal
  }

  /** Let one member speak and return the text it said. */
  async #speakOne(group, member, label) {
    const agent = await ensureAgent(this.ctx, member.sessionId)
    if (agent === undefined) return { error: `会话 ${member.sessionId} 打不开（可能已归档或不存在）` }
    const before = eventsOf(agent).length
    const text = frameTurn(group, label, this.store.transcript(group.id))
    agent.followup({
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text }],
      source: {
        kind: 'plugin:dsh-group-chat',
        form: 'relay',
        summary: `${group.name} · 轮到你说话`,
        groupId: group.id,
      },
    })
    const deadline = Date.now() + SPEAK_TIMEOUT_MS
    let seen = before
    while (Date.now() < deadline) {
      await sleep(WAIT_TICK_MS)
      const events = eventsOf(agent)
      for (; seen < events.length; seen += 1) {
        const event = events[seen]
        if (event.type !== 'assistant/message') continue
        const said = contentText(event.data.message.content).trim()
        if (said.length > 0) return { text: said }
      }
      if (agent.status !== 'running' && events.length > before && seen >= events.length) {
        // The turn closed without a non-empty assistant message.
        return { error: '这一轮没有产出可读的回复' }
      }
    }
    return { error: '等太久了（180s），跳到下一位' }
  }

  /** Run one pass of the group's rotation. */
  async #pass(groupId, signal, targets) {
    const all = this.store.get(groupId)?.members ?? []
    let order
    if (Array.isArray(targets) && targets.length > 0) {
      // Explicit selection: keep the requested order, one entry per requested member.
      order = targets
        .map(sessionId => all.find(member => member.sessionId === sessionId))
        .filter(member => member !== undefined)
    } else {
      order = [...all]
    }
    for (const member of order) {
      if (signal.aborted) return
      const live = this.store.get(groupId)
      if (live === undefined) return
      while (live.paused) {
        await sleep(1000)
        if (signal.aborted) return
      }
      const label = memberLabel(member, member.sessionId)
      this.emit({ kind: 'typing', groupId, sessionId: member.sessionId, name: label })
      const outcome = await this.#speakOne(this.store.get(groupId), member, label)
      this.emit({ kind: 'typing', groupId, sessionId: '', name: '' })
      if (signal.aborted) return
      if (outcome.text !== undefined) {
        this.store.append(groupId, { sender: 'member', sessionId: member.sessionId, name: label, text: outcome.text })
        this.emit({ kind: 'message', groupId })
      } else {
        this.emit({ kind: 'error', groupId, message: outcome.error })
      }
      const group = this.store.get(groupId)
      if (group === undefined) return
      await sleep(group.paceMs)
    }
  }
}
