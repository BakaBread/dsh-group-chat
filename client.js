/**
 * `@local/dsh-group-chat` browser half.
 *
 * Contributes one page to the layout's root-scoped `main` keyed slot and one
 * entry to the sidebar's `panellist` list, both addressed by the same id so the
 * sidebar row selects this page. Data comes from the Host half's local HTTP
 * prefix (`/dsh-plugins/group-chat/api`), which carries plain JSON plus one SSE
 * stream; members are picked from the live conversation list this page already
 * has through `ctx.sessions`.
 *
 * This file is the loader's closure-factory artifact by hand, so the package
 * needs no client build step: it registers a factory on the page's module queue
 * and resolves React through the module table the shell seeds.
 */

window.__ModuleLoader__.load({
	id: '@local/dsh-group-chat',
	factory: (require) => {
		var module = { exports: {} }
		var exports = module.exports

		const React = require('react')
		const h = React.createElement
		// DSH's own assistant-Markdown renderer (GFM + math, raw HTML never becomes markup).
		// Resolved from the shell's seeded module table, same as the teahouse client does.
		const MarkdownText = require('@deepseek-ai/dsh-client-ui-primitives').MarkdownText
		const MARKDOWN_LABELS = {
			code: { copyLabel: '复制', copiedLabel: '已复制' },
			footnotes: '脚注',
		}

		/** The slot id this page answers to, in both `main` and `sidebar.panellist`. */
		const PANEL_ID = 'group-chat'

		/** Data face of the Host half. */
		const API = '/dsh-plugins/group-chat/api'

		/** Styles the panel owns; every selector is scoped under `.gc-root`. */
		const CSS = [
			'.gc-root { display: flex; flex-direction: column; height: 100%; min-height: 0; font-size: 14px; }',
			'.gc-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px 4px; }',
			'.gc-headctl { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; margin-left: auto; box-sizing: border-box; }',
			'.gc-pace { display: inline-flex; align-items: center; gap: 6px; }',
			'.gc-pace .gc-meta, .gc-targetbar .gc-meta { line-height: 1.4; }',
			'.gc-pace input[type="range"] { margin: 0; vertical-align: middle; }',
			'.gc-headicon { display: inline-flex; align-items: center; justify-content: center; height: 28px; line-height: 1; color: var(--dsw-alias-state-business-primary, #6ea0ff); }',
			'.gc-headtitle { font-size: 18px; font-weight: 700; color: var(--dsw-alias-label-primary, #eee); letter-spacing: .3px; line-height: 28px; }',
			'.gc-headbtn { height: 26px; padding: 0 10px; display: inline-flex; align-items: center; line-height: 1; box-sizing: border-box; }',
			'.gc-renameinput { font: inherit; font-weight: 600; border: 1px solid var(--dsw-alias-state-business-primary, #3b6ef0); border-radius: 6px; background: var(--dsw-alias-markdown-code-block, rgba(127,127,127,.1)); color: var(--dsw-alias-label-primary, #eee); padding: 1px 6px; outline: none; }',
			'.gc-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 14px; border-bottom: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.22)); }',
			'.gc-tabsbox { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; flex: 1 1 auto; min-width: 0; }',
			'.gc-tabs { display: flex; gap: 4px; flex-wrap: wrap; align-items: center; }',
			'.gc-tab { border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary, #888); border-radius: 8px; padding: 3px 10px; cursor: pointer; font: inherit; }',
			'.gc-tab[data-active="true"] { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.14)); color: var(--dsw-alias-label-primary, #eee); font-weight: 600; }',
			'.gc-tabwrap { display: inline-flex; align-items: center; gap: 0; border-radius: 8px; }',
			'.gc-tabdel { border: 0; background: transparent; color: var(--dsw-alias-label-tertiary, #888); cursor: pointer; padding: 0 5px 0 0; font-size: 14px; line-height: 1; opacity: .55; }',
			'.gc-tabdel:hover { opacity: 1; color: var(--dsw-alias-state-error-primary, #e5534b); }',
			'.gc-btn { border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: var(--dsw-alias-interactive-bg, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary, #eee); border-radius: 8px; padding: 3px 10px; cursor: pointer; font: inherit; line-height: 1.5; }',
			'.gc-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.18)); }',
			'.gc-btn:disabled { opacity: .5; cursor: default; }',
			'.gc-chip { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); border-radius: 999px; padding: 2px 6px 2px 10px; color: var(--dsw-alias-label-primary, #eee); background: var(--dsw-alias-interactive-bg, rgba(127,127,127,.08)); cursor: pointer; user-select: none; }',
			'.gc-chip[data-picked="true"] { border-color: var(--dsw-alias-state-business-primary, #3b6ef0); background: rgba(59,110,240,.18); box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #3b6ef0) inset; }',
			'.gc-chip .gc-num { font-size: 11px; color: var(--dsw-alias-state-business-primary, #6ea0ff); margin-left: 2px; }',
			'.gc-chip button { border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 3px; font-size: 12px; opacity: .55; }',
			'.gc-chip button:hover { opacity: 1; }',
			'.gc-targetbar { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; height: 28px; }',
			'.gc-target { border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: transparent; color: var(--dsw-alias-label-secondary, #aaa); border-radius: 999px; padding: 1px 10px; cursor: pointer; font: inherit; font-size: 12px; }',
			'.gc-target[data-on="true"] { border-color: var(--dsw-alias-state-business-primary, #3b6ef0); color: var(--dsw-alias-state-business-primary, #6ea0ff); background: rgba(59,110,240,.12); }',
			'.gc-chip button { border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 4px; font-size: 13px; opacity: .6; }',
			'.gc-chip button:hover { opacity: 1; }',
			'.gc-meta { color: var(--dsw-alias-label-tertiary, #777); font-size: 12px; }',
			'.gc-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px 6px; display: flex; flex-direction: column; gap: 10px; }',
			'.gc-msg { display: flex; flex-direction: column; gap: 3px; max-width: min(78%, 760px); }',
			'.gc-msg[data-sender="user"] { align-self: flex-end; align-items: flex-end; }',
			'.gc-who { font-size: 12px; color: var(--dsw-alias-label-tertiary, #777); }',
			'.gc-bubble { white-space: pre-wrap; word-break: break-word; padding: 9px 13px; border-radius: 12px; background: var(--dsw-alias-markdown-code-block, rgba(127,127,127,.12)); color: var(--dsw-alias-label-primary, #eee); line-height: 1.6; }',
			'.gc-msg[data-sender="user"] .gc-bubble { background: var(--dsw-alias-state-business-primary, #3b6ef0); color: #fff; }',
			'.gc-bubble-md { white-space: normal; }',
			'.gc-bubble-md > div > :first-child { margin-top: 0; }',
			'.gc-bubble-md > div > :last-child { margin-bottom: 0; }',
			'.gc-bubble-md :where(p) { margin: 8px 0; }',
			'.gc-bubble-md :where(h1, h2, h3, h4) { margin: 12px 0 6px; }',
			'.gc-bubble-md :where(ul, ol) { margin: 6px 0; padding-left: 22px; }',
			'.gc-bubble-md :where(pre) { margin: 8px 0; }',
			'.gc-bubble-md :where(blockquote) { margin: 8px 0; }',
			'.gc-bubble-md :where(table) { margin: 8px 0; }',
			'.gc-typing { color: var(--dsw-alias-label-tertiary, #777); font-size: 12px; padding: 0 16px 6px; }',
			'.gc-composer { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 14px 14px; border-top: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.22)); align-items: flex-end; }',
			'.gc-attach { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: var(--dsw-alias-interactive-bg, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary, #eee); border-radius: 8px; padding: 3px 10px; cursor: pointer; font: inherit; line-height: 1.5; }',
			'.gc-attach:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.18)); }',
			'.gc-attach:disabled { opacity: .5; cursor: default; }',
			'.gc-files { display: flex; flex-wrap: wrap; gap: 6px; width: 100%; }',
			'.gc-file { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; border: 1px dashed var(--dsw-alias-border-secondary, rgba(127,127,127,.4)); border-radius: 8px; padding: 2px 4px 2px 8px; color: var(--dsw-alias-label-secondary, #aaa); }',
			'.gc-file button { border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 3px; opacity: .7; }',
			'.gc-file button:hover { opacity: 1; }',
			'.gc-attachmsg { margin-top: 2px; display: flex; flex-direction: column; gap: 2px; }',
			'.gc-attachmsg span { font-size: 12px; color: var(--dsw-alias-label-tertiary, #888); word-break: break-all; }',
			'.gc-input { flex: 1; resize: none; min-height: 38px; max-height: 180px; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: var(--dsw-alias-markdown-code-block, rgba(127,127,127,.1)); color: var(--dsw-alias-label-primary, #eee); font: inherit; line-height: 1.55; }',
			'.gc-input:focus { outline: 1px solid var(--dsw-alias-state-business-primary, #3b6ef0); }',
			'.gc-picker { position: absolute; z-index: 50; top: 100%; left: 14px; min-width: 260px; max-width: 420px; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); border-radius: 10px; margin: 4px 0 10px; padding: 6px; max-height: 240px; overflow-y: auto; background: var(--dsw-alias-bg-primary, #1a1a1a); box-shadow: 0 8px 24px rgba(0,0,0,.35); }',
			'.gc-membersbar { position: relative; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 14px; border-bottom: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.22)); }',
			'.gc-picker button { display: block; width: 100%; text-align: left; border: 0; background: transparent; color: inherit; padding: 6px 8px; border-radius: 6px; cursor: pointer; font: inherit; }',
			'.gc-picker button:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.18)); }',
			'.gc-rules { margin: 0 14px 10px; }',
			'.gc-rules textarea { width: 100%; box-sizing: border-box; min-height: 110px; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.3)); background: var(--dsw-alias-markdown-code-block, rgba(127,127,127,.1)); color: var(--dsw-alias-label-primary, #eee); font: inherit; line-height: 1.55; }',
			'.gc-empty { margin: auto; color: var(--dsw-alias-label-tertiary, #777); text-align: center; line-height: 2; }',
		].join('\n')

		/** POST one JSON body to the Host half. */
		async function post(path, body) {
			const response = await fetch(`${API}/${path}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body ?? {}),
			})
			if (!response.ok) return { ok: false, error: (await response.json().catch(() => ({}))).error }
			return response.json().catch(() => ({ ok: true }))
		}

		/** Read the whole panel state. */
		async function fetchState() {
			const response = await fetch(`${API}/state`, { headers: { accept: 'application/json' } })
			if (!response.ok) throw new Error(`state ${response.status}`)
			return response.json()
		}

		/**
		 * Composer state per group, kept outside React so it survives the slot
		 * unmounting and remounting when the user switches pages or windows.
		 * Draft text is mirrored to localStorage so it even survives a reload.
		 */
		const composerCache = new Map()
		const DRAFT_PREFIX = 'dsh-group-chat:draft:'

		/** Merge one patch into a group's cached composer state. */
		function saveComposer(groupId, patch) {
			const entry = composerCache.get(groupId) ?? { draft: '', targets: [], files: [] }
			Object.assign(entry, patch)
			composerCache.set(groupId, entry)
			if (patch.draft !== undefined) {
				try {
					if (patch.draft.length > 0) window.localStorage.setItem(DRAFT_PREFIX + groupId, patch.draft)
					else window.localStorage.removeItem(DRAFT_PREFIX + groupId)
				} catch { /* storage may be unavailable; memory cache still holds it */ }
			}
		}

		/** Restore one group's composer state, preferring memory then storage. */
		function loadComposer(groupId) {
			const cached = composerCache.get(groupId)
			let stored = ''
			try {
				stored = window.localStorage.getItem(DRAFT_PREFIX + groupId) ?? ''
			} catch { /* ignore */ }
			return {
				draft: cached?.draft ?? stored,
				targets: cached?.targets ?? [],
				files: cached?.files ?? [],
			}
		}

		/**
		 * The sidebar mark: a little fish-drawn group-chat bubble, drawn as a
		 * local SVG so it inherits currentColor and matches the shell's row
		 * weight without depending on any icon font or emoji glyph.
		 * @param {object} props - size in px, default 18.
		 */
		function FishBubble({ size = 18, mark = false } = {}) {
			return h('svg', {
				width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
				stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round',
				'stroke-linejoin': 'round', 'aria-hidden': true,
				...(mark ? { 'data-gc-mark': 'true' } : {}),
			},
				h('path', { d: 'M3.6 6.2A2.6 2.6 0 0 1 6.2 3.6h8.6a2.6 2.6 0 0 1 2.6 2.6v5.2a2.6 2.6 0 0 1-2.6 2.6H9.4l-4.1 3.2a.6.6 0 0 1-1-.47V6.2Z' }),
				h('path', { d: 'M9.2 8.1c1.1-.9 2.6-.9 3.7.1.5.5.9.9 1.7.9l1.4.1-1.2-.8c.6-.2 1.1-.1 1.6.2-.4 1.6-1.9 2.8-4.1 2.8-2.6 0-4.5-1.4-4.5-3.2', stroke: 'currentColor', 'stroke-width': 1.35 }),
				h('circle', { cx: 8.5, cy: 7.6, r: 0.75, fill: 'currentColor', stroke: 'none' }))
		}

		/** The icon the sidebar draws for this panel. */
		function Icon({ size } = {}) {
			return h(FishBubble, { size: typeof size === 'number' ? size : 18, mark: true })
		}

		/**
		 * The sidebar keeps its unpinned panel ids in memory only, so an unpin
		 * is forgotten on every reload. Mirror that choice into localStorage and
		 * replay it once per page load; a row that comes back afterwards is the
		 * user pinning it again, which clears the remembered state.
		 */
		const PIN_KEY = 'dsh-group-chat:unpinned'
		/** Persist one sidebar pin choice on the Host (survives restart), mirrored to localStorage. */
		async function persistPin(pinned) {
			try {
				if (pinned) window.localStorage.removeItem(PIN_KEY)
				else window.localStorage.setItem(PIN_KEY, '1')
			} catch { /* ignore */ }
			try { await post('panel/pin', { id: PANEL_ID, pinned }) } catch { /* host may be restarting */ }
		}

		/** Read the remembered pin state from the Host first, falling back to localStorage. */
		async function readRememberedPin() {
			try {
				const response = await fetch(`${API}/pins`, { headers: { accept: 'application/json' } })
				if (response.ok) {
					const data = await response.json()
					let unpinned = Array.isArray(data.unpinned) && data.unpinned.includes(PANEL_ID)
					let local = false
					try { local = window.localStorage.getItem(PIN_KEY) === '1' } catch { /* ignore */ }
					if (!unpinned && local) {
						// Migrate a choice remembered by an older version of this patch.
						unpinned = true
						try { await post('panel/pin', { id: PANEL_ID, pinned: false }) } catch { /* ignore */ }
					}
					try {
						if (unpinned) window.localStorage.setItem(PIN_KEY, '1')
						else window.localStorage.removeItem(PIN_KEY)
					} catch { /* ignore */ }
					return unpinned
				}
			} catch { /* fall through to localStorage */ }
			try { return window.localStorage.getItem(PIN_KEY) === '1' } catch { return false }
		}

		/**
		 * DSH's sidebar keeps unpinned panel ids in memory only (createPanelPins),
		 * so a restart loses the choice. We persist it on the Host (`state.json`
		 * → `unpinnedPanels`) and, on every boot, replay the unpin once: the
		 * shell renders the row, we click its unpin button, and the shell moves
		 * the row into the "更多" menu itself.
		 *
		 * Re-pinning is recognised by the pin button inside the 更多 menu
		 * (`aria-label` starts with "固定"/"Pin"): clicking it clears the memory
		 * and lets the row stay in the sidebar.
		 */
		function installPinMemory() {
			// `replayed` guards against replaying more than once per page load.
			let replayed = false
			// `pending` is true from the moment we know the row should be unpinned
			// until we have successfully clicked its unpin button.
			let pending = false
			let disposed = false
			// True only while we ourselves click the unpin button; the capture-phase
			// click listener must not mistake that for the user's own unpin.
			let replaying = false

			const childButtons = node => Array.from(node.children).filter(child => child.tagName === 'BUTTON')

			/** The sidebar row wrapper for our panel (holds label button + unpin button). */
			const ourEntry = () => {
				const marks = document.querySelectorAll('svg[data-gc-mark="true"]')
				for (const svg of marks) {
					const button = svg.closest('button')
					if (button === null) continue
					// The same icon also renders inside the More menu; only the sidebar
					// row has the panelRow class and lives inside a <nav>.
					if (!String(button.className || '').includes('panelRow')) continue
					if (button.closest('nav') === null) continue
					const entry = button.parentElement
					if (entry === null) continue
					if (childButtons(entry).length >= 2) return entry
				}
				return null
			}

			const unpinButton = entry => {
				for (const button of childButtons(entry)) {
					if (String(button.className || '').includes('panelUnpin')) return button
				}
				return null
			}

			/** Click the unpin button when the shell has rendered the row. */
			const sync = () => {
				if (disposed) return
				if (!pending) return
				const entry = ourEntry()
				if (entry === null) return
				const button = unpinButton(entry)
				if (button === null) return
				pending = false
				replaying = true
				try { button.click() } finally { replaying = false }
			}

			/** Track the user's own pin / unpin clicks (not our replay click). */
			const onClick = event => {
				if (replaying) return
				const target = event.target instanceof Element ? event.target : null
				if (target === null) return
				const button = target.closest('button')
				if (button === null) return
				// 1) The user clicked the hover "从左侧栏取消固定" button on our row.
				const entry = ourEntry()
				if (entry !== null) {
					const unpin = unpinButton(entry)
					if (unpin !== null && button === unpin) {
						pending = false
						void persistPin(false)
						return
					}
				}
				// 2) The user clicked the pin button inside the More menu on our row.
				const label = String(button.getAttribute('aria-label') || '')
				// zh: 将群聊固定到侧边栏 / en: Pin 群聊 to the sidebar / ja: 群聊をサイドバーに固定 …
				const looksLikePin = /固定|ピン|钉|Pin|Fijar|Anclar|Épingler|Anheften|Fixa/i.test(label)
				if (!looksLikePin) return
				// The pin button sits in the same row wrapper as our panel icon.
				const row = button.parentElement?.parentElement ?? button.parentElement
				if (row === null || row === undefined) return
				const icon = row.querySelector('svg[data-gc-mark="true"]')
				if (icon !== null && icon !== undefined) {
					pending = false
					void persistPin(true)
				}
			}

			const observer = new MutationObserver(sync)
			observer.observe(document.body, { childList: true, subtree: true })
			document.addEventListener('click', onClick, true)

			// Ask the Host what the user chose last time, then replay once.
			void readRememberedPin().then(unpinned => {
				if (disposed || !unpinned || replayed) return
				pending = true
				replayed = true
				sync()
			})

			return () => {
				disposed = true
				observer.disconnect()
				document.removeEventListener('click', onClick, true)
			}
		}

		/**
		 * The group page.
		 * @param {object} props - slot props; this page is root-scoped.
		 */
		function Panel() {
			const [state, setState] = React.useState({ groups: [], running: {} })
			const [activeId, setActiveId] = React.useState(() => {
				try { return window.localStorage.getItem('dsh-group-chat:active') ?? '' } catch { return '' }
			})
			const [typing, setTyping] = React.useState(null)
			const [picking, setPicking] = React.useState(false)
			const [editingRules, setEditingRules] = React.useState(false)
			const [rulesDraft, setRulesDraft] = React.useState('')
			const [sessions, setSessions] = React.useState([])
			const [error, setError] = React.useState('')
			const [renamingId, setRenamingId] = React.useState('')
			const [renameDraft, setRenameDraft] = React.useState('')
			const bodyRef = React.useRef(null)
			const fileRef = React.useRef(null)
			const renameRef = React.useRef(null)

			const groups = state.groups ?? []
			const active = groups.find(group => group.id === activeId) ?? groups[0]

			// Composer state lives in the module-level cache; these mirror the
			// active group's entry into React so the controlled inputs re-render.
			const [draft, setDraftState] = React.useState('')
			const [files, setFilesState] = React.useState([])
			const [targets, setTargetsState] = React.useState([])
			const activeGroupId = active?.id

			React.useEffect(() => {
				if (activeGroupId === undefined) return
				const restored = loadComposer(activeGroupId)
				setDraftState(restored.draft)
				setFilesState(restored.files)
				setTargetsState(restored.targets)
			}, [activeGroupId])

			const setDraft = value => {
				const next = typeof value === 'function' ? value(draft) : value
				setDraftState(next)
				if (activeGroupId !== undefined) saveComposer(activeGroupId, { draft: next })
			}
			const setFiles = value => {
				const next = typeof value === 'function' ? value(files) : value
				setFilesState(next)
				if (activeGroupId !== undefined) saveComposer(activeGroupId, { files: next })
			}
			const setTargets = value => {
				const next = typeof value === 'function' ? value(targets) : value
				setTargetsState(next)
				if (activeGroupId !== undefined) saveComposer(activeGroupId, { targets: next })
			}

			const rememberActive = id => {
				setActiveId(id)
				try { window.localStorage.setItem('dsh-group-chat:active', id) } catch { /* ignore */ }
			}

			/** Reload the panel state from the Host half. */
			const reload = React.useCallback(async () => {
				try {
					const next = await fetchState()
					setState(next)
					setActiveId(current => {
						if (current !== '' && (next.groups ?? []).some(group => group.id === current)) return current
						return next.groups?.[0]?.id ?? ''
					})
				} catch (failure) {
					setError(String(failure?.message ?? failure))
				}
			}, [])

			React.useEffect(() => { void reload() }, [reload])

			React.useEffect(() => {
				const source = new EventSource(`${API}/events`)
				source.onmessage = event => {
					let payload = {}
					try { payload = JSON.parse(event.data) } catch { return }
					if (payload.kind === 'typing') {
						setTyping(payload.sessionId ? { groupId: payload.groupId, name: payload.name } : null)
						return
					}
					if (payload.kind === 'running') {
						setState(current => ({ ...current, running: { ...current.running, [payload.groupId]: payload.running } }))
						if (!payload.running) setTyping(null)
						return
					}
					if (payload.kind === 'error') setError(String(payload.message ?? ''))
					void reload()
				}
				source.onerror = () => { /* the stream retries on its own */ }
				return () => source.close()
			}, [reload])

			React.useEffect(() => {
				const list = clientSessions()
				if (list === undefined) return undefined
				/** Refresh the picker's session names. */
				const refresh = () => setSessions(readSessions())
				refresh()
				const unsubscribe = list.subscribe(refresh)
				return unsubscribe
			}, [])

			React.useEffect(() => {
				const node = bodyRef.current
				if (node !== null) node.scrollTop = node.scrollHeight
			}, [active?.messages?.length, typing])

			if (active === undefined) {
				return h('div', { className: 'gc-root' },
					h('div', { className: 'gc-empty' }, error.length > 0 ? error : '还没有群'))
			}

			/** Read one picked file into a base64 attachment row. */
			const readFile = file => new Promise(resolve => {
				const reader = new FileReader()
				reader.onload = () => resolve({ name: file.name, type: file.type || 'application/octet-stream', data: String(reader.result || '').split(',').pop() })
				reader.onerror = () => resolve(null)
				reader.readAsDataURL(file)
			})

			/** Add picked/dropped/pasted files to the composer's pending list. */
			const addFiles = async list => {
				const rows = []
				for (const file of Array.from(list || [])) {
					const row = await readFile(file)
					if (row !== null) rows.push(row)
				}
				if (rows.length > 0) setFiles(current => [...current, ...rows])
			}

			/** Send what the composer holds. targets === undefined → everyone answers; [] → nobody. */
			const send = async () => {
				const text = draft.trim()
				if (text.length === 0 && files.length === 0) return
				const outgoing = files
				const picked = targets.filter(id => active.members.some(member => member.sessionId === id))
				setDraft('')
				setFiles([])
				setTargets([])
				await post('message', {
					groupId: active.id,
					text,
					attachments: outgoing,
					...(picked.length > 0 ? { targets: picked } : {}),
				})
				void reload()
			}

			/** Ask one member to speak now, without sending a new user message. */
			const speakNow = async sessionId => {
				await post('speak', { groupId: active.id, targets: [sessionId] })
				void reload()
			}

			const running = state.running?.[active.id] === true
			const memberNames = active.members.map(member => ({
				...member,
				label: member.name || sessionTitle(member.sessionId),
			}))
			const candidates = sessions.filter(row => !active.members.some(member => member.sessionId === row.id))

			return h('div', { className: 'gc-root' },
				h('div', { className: 'gc-head' },
					h('span', { className: 'gc-headicon' }, h(FishBubble, { size: 22, mark: true })),
					h('span', { className: 'gc-headtitle' }, '群聊')),
				h('div', { className: 'gc-bar' },
					h('div', { className: 'gc-tabsbox' },
					h('div', { className: 'gc-tabs' }, groups.map(group =>
						renamingId === group.id
							? h('span', { key: group.id, className: 'gc-tabwrap' },
								h('input', {
									ref: renameRef,
									className: 'gc-renameinput',
									value: renameDraft,
									autoFocus: true,
									onChange: event => setRenameDraft(event.target.value),
									onKeyDown: async event => {
										if (event.key === 'Enter') {
											event.preventDefault()
											const next = renameDraft.trim()
											setRenamingId('')
											if (next.length > 0 && next !== group.name) {
												await post('group/rename', { groupId: group.id, name: next })
												void reload()
											}
										} else if (event.key === 'Escape') {
											setRenamingId('')
										}
									},
									onBlur: async () => {
										const next = renameDraft.trim()
										setRenamingId('')
										if (next.length > 0 && next !== group.name) {
											await post('group/rename', { groupId: group.id, name: next })
											void reload()
										}
									},
								}))
							: h('span', { key: group.id, className: 'gc-tabwrap' },
								h('button', {
									className: 'gc-tab',
									'data-active': String(group.id === active.id),
									title: '双击改名',
									onClick: () => rememberActive(group.id),
									onDoubleClick: event => {
										event.preventDefault()
										event.stopPropagation()
										rememberActive(group.id)
										setRenameDraft(group.name)
										setRenamingId(group.id)
										setTimeout(() => { renameRef.current?.focus(); renameRef.current?.select() }, 0)
									},
								}, group.name),
								groups.length > 1 && h('button', {
									className: 'gc-tabdel',
									title: '删除这个群',
									onClick: async event => {
										event.stopPropagation()
										if (!window.confirm(`删除「${group.name}」？群里的聊天记录一起没了，会话本身不受影响`)) return
										await post('group/remove', { groupId: group.id })
										if (group.id === active.id) rememberActive('')
										void reload()
									},
								}, '×')))),
					h('button', {
						className: 'gc-btn',
						title: '新建一个群',
						onClick: async () => {
							const name = `群聊 ${groups.length + 1}`
							const result = await post('group/add', { name })
							if (result.groupId !== undefined) rememberActive(result.groupId)
							void reload()
						},
					}, '＋'),
					h('div', { className: 'gc-headctl' },
						memberNames.length > 1 && h('span', { className: 'gc-targetbar' },
							h('span', { className: 'gc-meta' }, targets.length === 0 ? '下一条由全体轮流接话' : `下一条只让选中的 ${targets.length} 位说：`),
							targets.length > 0 && h('button', { className: 'gc-target', onClick: () => setTargets([]) }, '清空指定（回到全体轮流）')),
						h('div', { className: 'gc-pace' },
							h('span', { className: 'gc-meta' }, `节奏 ${(active.paceMs / 1000).toFixed(1)}s`),
							h('input', {
								type: 'range',
								min: 0.5,
								max: 15,
								step: 0.5,
								value: active.paceMs / 1000,
								onChange: async event => {
									const paceMs = Number(event.target.value) * 1000
									await post('pace', { groupId: active.id, paceMs })
									void reload()
								},
							})),
						h('button', {
							className: 'gc-btn gc-headbtn',
							onClick: async () => {
								await post('pause', { groupId: active.id, paused: !active.paused })
								void reload()
							},
						}, active.paused ? '继续' : '暂停'),
						h('button', {
							className: 'gc-btn gc-headbtn',
							onClick: () => {
								setRulesDraft(active.rules)
								setEditingRules(value => !value)
							},
						}, editingRules ? '收起规则' : '群规则'),
						running && h('span', { className: 'gc-meta' }, '正在轮流发言…')))),
				h('div', { className: 'gc-membersbar' },
					memberNames.length === 0
						? h('span', { className: 'gc-meta' }, '还没有成员，先加几个会话进来')
						: memberNames.map(member => {
							const picked = targets.includes(member.sessionId)
							return h('span', {
								key: member.sessionId,
								className: 'gc-chip',
								'data-picked': String(picked),
								title: picked ? '点一下取消指定' : '点一下指定 TA 发言（可多选，按点选顺序）',
								onClick: () => setTargets(current => current.includes(member.sessionId)
									? current.filter(id => id !== member.sessionId)
									: [...current, member.sessionId]),
							},
								member.label,
								picked && h('span', { className: 'gc-num' }, `#${targets.indexOf(member.sessionId) + 1}`),
								h('button', {
									title: '移出群聊',
									onClick: event => {
										event.stopPropagation()
										void post('member/remove', { groupId: active.id, sessionId: member.sessionId }).then(() => {
											setTargets(current => current.filter(id => id !== member.sessionId))
											void reload()
										})
									},
								}, '×'))
						}),
					h('button', { className: 'gc-btn', disabled: running, title: '把会话加进群里', onClick: () => setPicking(value => !value) }, '＋'),
					picking && h('div', { className: 'gc-picker' },
						candidates.length === 0
							? h('div', { className: 'gc-meta', style: { padding: '6px 8px' } }, '没有可加的会话（可能都在群里了）')
							: candidates.slice(0, 40).map(row => h('button', {
								key: row.id,
								onClick: async () => {
									await post('member/add', { groupId: active.id, sessionId: row.id, name: row.title })
									setPicking(false)
									void reload()
								},
							}, `${row.title} · ${row.id}`)))),
				editingRules && h('div', { className: 'gc-rules' },
					h('textarea', {
						value: rulesDraft,
						onChange: event => setRulesDraft(event.target.value),
					}),
					h('button', {
						className: 'gc-btn',
						style: { marginTop: 6 },
						onClick: async () => {
							await post('rules', { groupId: active.id, rules: rulesDraft })
							setEditingRules(false)
							void reload()
						},
					}, '保存规则')),
				h('div', { className: 'gc-body', ref: bodyRef },
					active.messages.length === 0 && h('div', { className: 'gc-empty' }, '说句话，成员们会依次接上'),
					active.messages.map(message => h('div', {
						key: message.id,
						className: 'gc-msg',
						'data-sender': message.sender,
					},
						h('span', { className: 'gc-who' },
							message.sender === 'user' ? '主人' : (message.name || sessionTitle(message.sessionId))),
						message.sender === 'user'
							? h('div', { className: 'gc-bubble' }, message.text)
							: h('div', { className: 'gc-bubble gc-bubble-md' }, h(MarkdownText, { text: message.text, labels: MARKDOWN_LABELS })),
						Array.isArray(message.attachments) && message.attachments.length > 0 && h('div', { className: 'gc-attachmsg' },
							message.attachments.map(file => h('span', { key: file.path }, `📎 ${file.name}`)))))),
				typing !== null && typing.groupId === active.id && h('div', { className: 'gc-typing' }, `${typing.name} 正在想…`),
				h('div', {
					className: 'gc-composer',
					onDragOver: event => { event.preventDefault() },
					onDrop: event => {
						event.preventDefault()
						if (event.dataTransfer?.files?.length > 0) void addFiles(event.dataTransfer.files)
					},
				},
					files.length > 0 && h('div', { className: 'gc-files' }, files.map((file, index) =>
						h('span', { key: `${file.name}-${index}`, className: 'gc-file' },
							`📎 ${file.name}`,
							h('button', {
								title: '移除这个附件',
								onClick: () => setFiles(current => current.filter((_, i) => i !== index)),
							}, '×')))),
					h('textarea', {
						className: 'gc-input',
						value: draft,
						placeholder: '发到群里…（Enter 发送，Shift+Enter 换行；可粘贴图片或拖入文件）',
						onChange: event => setDraft(event.target.value),
						onPaste: event => {
							const picked = event.clipboardData?.files
							if (picked !== undefined && picked.length > 0) {
								event.preventDefault()
								void addFiles(picked)
							}
						},
						onKeyDown: event => {
							if (event.key === 'Enter' && !event.shiftKey) {
								event.preventDefault()
								void send()
							}
						},
					}),
					h('input', {
						ref: fileRef,
						type: 'file',
						multiple: true,
						style: { display: 'none' },
						onChange: event => {
							void addFiles(event.target.files)
							event.target.value = ''
						},
					}),
					h('button', {
						className: 'gc-attach',
						title: '添加图片或文件',
						onClick: () => fileRef.current?.click(),
					}, '📎 附件'),
					h('button', {
						className: 'gc-btn',
						disabled: draft.trim().length === 0 && files.length === 0,
						title: targets.length > 0 ? '只让选中的成员接话' : '全体成员按节奏轮流接话',
						onClick: () => void send(),
					}, targets.length > 0 ? `发送（点名 ${targets.length} 位）` : '发送')),
			)
		}

		/** The client-side conversation list, when the shell exposes one. */
		let clientCtx
		function clientSessions() {
			return clientCtx === undefined ? undefined : clientCtx.sessions?.list
		}

		/** Every open conversation a member can be picked from. */
		function readSessions() {
			const list = clientSessions()
			if (list === undefined) return []
			const byId = list.getSnapshot()?.byId ?? {}
			return Object.keys(byId)
				.map(id => ({ id, title: sessionTitle(id) }))
				.filter(row => row.title.length > 0)
				.sort((a, b) => a.title.localeCompare(b.title))
		}

		/** The human-facing title of one conversation, falling back to its id. */
		function sessionTitle(sessionId) {
			const list = clientSessions()
			const row = list === undefined ? undefined : list.getSnapshot()?.byId?.[sessionId]
			const title = row === undefined ? undefined : row.displayTitle
			return typeof title === 'string' && title.length > 0 ? title : sessionId
		}

		/** Register this half against the browser context. */
		function apply(ctx) {
			clientCtx = ctx
			const style = document.createElement('style')
			style.setAttribute('data-plugin', PANEL_ID)
			style.textContent = CSS
			document.head.appendChild(style)

			ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, Panel))
			ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
				{ name: 'sidebar.panellist', id: PANEL_ID, order: 66, label: () => '群聊' },
				Icon))

			ctx.effect(() => () => style.remove())
			ctx.effect(() => installPinMemory())
		}

		exports.name = 'group-chat'
		exports.inject = ['slots', 'sessions']
		exports.apply = apply
		return module.exports
	},
})
