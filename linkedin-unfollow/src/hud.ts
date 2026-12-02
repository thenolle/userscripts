import { formatDuration, h, type Bucket } from '@nolly/core'
import { CONFIG } from './config'
import { clock, today } from './humanize'
import { estimateRemainingMs, isActive, isAlive, isResumable, type State } from './state'

export interface Layout {
	readonly x: number | null
	readonly y: number | null
	readonly collapsed: boolean
	readonly logOpen: boolean
}

export const DEFAULT_LAYOUT: Layout = { x: null, y: null, collapsed: false, logOpen: false }

export interface HudActions {
	start(): void
	pause(): void
	reset(): void
	setBatchLimit(value: number): void
}

interface Refs {
	readonly badge: HTMLElement
	readonly status: HTMLElement
	readonly fill: HTMLElement
	readonly counts: HTMLElement
	readonly stats: HTMLElement
	readonly eta: HTMLElement
	readonly start: HTMLButtonElement
	readonly pause: HTMLButtonElement
	readonly reset: HTMLButtonElement
	readonly limit: HTMLInputElement
	readonly logList: HTMLElement
}

const HOST_ID = 'nolly-linkedin-unfollow-hud'

const CSS = `
:host{all:initial}
*{box-sizing:border-box}
.panel{position:fixed;top:80px;right:16px;width:300px;z-index:2147483647;font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#e5e7eb;background:#111827;border:1px solid #374151;border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.45)}
.head{display:flex;align-items:center;gap:8px;padding:8px 10px;cursor:move;user-select:none;border-bottom:1px solid #1f2937}
.title{font-weight:600;flex:1}
.badge{font-size:10px;padding:2px 6px;border-radius:999px;background:#374151;letter-spacing:.04em}
.icon{all:unset;cursor:pointer;padding:0 6px;color:#9ca3af}
.body{padding:10px;display:grid;gap:8px}
.collapsed .body{display:none}
.status{min-height:18px}
.bar{height:8px;background:#1f2937;border-radius:999px;overflow:hidden}
.fill{height:100%;width:0;background:#22c55e;transition:width .3s}
.muted{color:#9ca3af;font-size:12px}
.row{display:flex;gap:6px}
button.btn{flex:1;padding:6px 8px;border-radius:6px;border:1px solid #374151;background:#1f2937;color:inherit;cursor:pointer;font:inherit}
button.btn:hover:not(:disabled){background:#374151}
button.btn:disabled{opacity:.4;cursor:not-allowed}
button.primary{background:#2563eb;border-color:#2563eb}
label{display:flex;align-items:center;justify-content:space-between;gap:8px}
input{width:72px;padding:4px 6px;border-radius:6px;border:1px solid #374151;background:#0b1220;color:inherit;font:inherit}
details summary{cursor:pointer;color:#9ca3af}
ul{margin:6px 0 0;padding:0;list-style:none;max-height:150px;overflow:auto;font:11px/1.45 ui-monospace,Consolas,monospace}
li.warn{color:#fcd34d}
li.error{color:#fca5a5}
`

export class Hud {
	private host: HTMLElement | null = null
	private refs: Refs | null = null
	private logKey = ''

	constructor(private readonly actions: HudActions, private readonly layout: Bucket<Layout>) {}

	mount(): void {
		document.getElementById(HOST_ID)?.remove()
		const saved = this.layout.get()
		const host = h('div', { attrs: { id: HOST_ID } })
		const root = host.attachShadow({ mode: 'open' })

		const badge = h('span', { class: 'badge', text: 'IDLE' })
		const toggle = h('button', { class: 'icon', text: saved.collapsed ? '+' : '–', attrs: { title: 'Collapse' } })
		const head = h('div', { class: 'head' }, h('span', { class: 'title', text: 'LinkedIn Unfollow' }), badge, toggle)

		const status = h('div', { class: 'status', text: 'Idle' })
		const fill = h('div', { class: 'fill' })
		const counts = h('div', { text: '0 / 0 processed' })
		const stats = h('div', { class: 'muted' })
		const eta = h('div', { class: 'muted', text: 'ETA —' })

		const start = h('button', { class: 'btn primary', text: 'Start', on: { click: () => this.actions.start() } })
		const pause = h('button', { class: 'btn', text: 'Pause', on: { click: () => this.actions.pause() } })
		const reset = h('button', { class: 'btn', text: 'Reset history', on: { click: () => this.actions.reset() } })
		const limit = h('input', { attrs: { type: 'number', min: '0', max: '500', step: '1' } })
		limit.addEventListener('change', () => this.actions.setBatchLimit(Number(limit.value)))

		const logList = h('ul')
		const details = h('details', {}, h('summary', { text: 'Log' }), logList)
		details.open = saved.logOpen
		details.addEventListener('toggle', () => this.layout.set({ ...this.layout.get(), logOpen: details.open }))

		const body = h(
			'div',
			{ class: 'body' },
			status,
			h('div', { class: 'bar' }, fill),
			counts,
			stats,
			eta,
			h('div', { class: 'row' }, start, pause, reset),
			h('label', {}, h('span', { text: 'Batch limit (0 = all)' }), limit),
			details
		)

		const panel = h('div', { class: saved.collapsed ? 'panel collapsed' : 'panel' }, head, body)
		root.append(h('style', { text: CSS }), panel)

		const place = (x: number, y: number): void => {
			panel.style.right = 'auto'
			panel.style.left = `${Math.min(Math.max(0, x), window.innerWidth - 80)}px`
			panel.style.top = `${Math.min(Math.max(0, y), window.innerHeight - 40)}px`
		}
		if (saved.x !== null && saved.y !== null) place(saved.x, saved.y)

		toggle.addEventListener('click', () => {
			const collapsed = !panel.classList.contains('collapsed')
			panel.classList.toggle('collapsed', collapsed)
			toggle.textContent = collapsed ? '+' : '–'
			this.layout.set({ ...this.layout.get(), collapsed })
		})

		head.addEventListener('pointerdown', (event) => {
			if (event.target instanceof HTMLButtonElement) return
			const rect = panel.getBoundingClientRect()
			const dx = event.clientX - rect.left
			const dy = event.clientY - rect.top
			head.setPointerCapture(event.pointerId)
			const move = (moveEvent: PointerEvent): void => place(moveEvent.clientX - dx, moveEvent.clientY - dy)
			const up = (): void => {
				head.removeEventListener('pointermove', move)
				head.removeEventListener('pointerup', up)
				const next = panel.getBoundingClientRect()
				this.layout.set({ ...this.layout.get(), x: next.left, y: next.top })
			}
			head.addEventListener('pointermove', move)
			head.addEventListener('pointerup', up)
		})

		document.documentElement.append(host)
		this.host = host
		this.refs = { badge, status, fill, counts, stats, eta, start, pause, reset, limit, logList }
		this.logKey = ''
	}

	update(state: State): void {
		const refs = this.refs
		if (!refs) return
		const active = isActive(state)
		const busy = active && isAlive(state)
		const stalled = active && !busy
		const { batch } = state
		const todayCount = state.daily.date === today() ? state.daily.count : 0

		refs.badge.textContent = stalled ? 'STALLED' : state.status
		refs.status.textContent = stalled ? 'Worker window not responding. Press Resume.' : state.message
		refs.fill.style.width = `${batch.total ? Math.min(100, Math.round((batch.done / batch.total) * 100)) : 0}%`
		refs.counts.textContent = `${batch.done} / ${batch.total} processed`
		refs.stats.textContent = `Unfollowed ${batch.unfollowed} · Already ${batch.already} · Skipped ${batch.skipped} · Failed ${batch.failed} · Today ${todayCount}/${CONFIG.dailyCap}`

		const remaining = estimateRemainingMs(state)
		refs.eta.textContent = busy && remaining > 0 ? `ETA ~${formatDuration(remaining)} (≈ ${clock(Date.now() + remaining)})` : 'ETA —'

		refs.start.textContent = isResumable(state) ? 'Resume' : 'Start'
		refs.start.disabled = busy
		refs.pause.disabled = !busy
		refs.reset.disabled = busy
		refs.limit.disabled = busy
		if (this.host?.shadowRoot?.activeElement !== refs.limit) refs.limit.value = String(state.batchLimit)

		const key = `${state.log.length}:${state.log.at(-1)?.at ?? 0}`
		if (key !== this.logKey) {
			this.logKey = key
			refs.logList.replaceChildren(...[...state.log].reverse().map((entry) => h('li', { class: entry.level, text: `${clock(entry.at)} ${entry.message}` })))
		}
	}

	destroy(): void {
		this.host?.remove()
		this.host = null
		this.refs = null
	}
}
