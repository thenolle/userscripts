import { h, queryAll } from '@nolly/core'
import { SEGMENT_COLORS, SEGMENT_LABELS } from '../segments'
import type { SegmentCategory } from '../types/db'
import { CONTROLS_CSS, createShadow, type ShadowMount } from '../ui'
import type { ResolvedSegment } from './windows'

const CSS = `${CONTROLS_CSS}
:host{position:fixed;inset:0;z-index:2147483647;pointer-events:none;font:14px/1.4 system-ui,-apple-system,Segoe UI,sans-serif}
.skip,.count,.toast{position:absolute;pointer-events:auto}
.skip,.count{right:20px;bottom:90px}
.skip{padding:8px 16px;border-radius:8px;background:rgba(17,24,39,.9);border:1px solid #9ca3af;color:#fff;font-weight:600}
.skip:hover{background:rgba(55,65,81,.95)}
.count{display:grid;gap:8px;min-width:230px;padding:12px 14px;border-radius:10px;background:rgba(17,24,39,.94);border:1px solid #374151;color:#fff}
.title{font-weight:600}
.row{display:flex;gap:8px}
.row button{flex:1}
.toast{left:20px;bottom:90px;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:8px;background:rgba(17,24,39,.94);border:1px solid #374151;color:#fff}
.bar{position:absolute;pointer-events:none;overflow:hidden;border-radius:2px}
.bar i{position:absolute;top:0;bottom:0;opacity:.9}
.bar i.local{background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.35) 0 3px,transparent 3px 6px)}
`

export interface OverlayActions {
	skip(): void
	cancel(): void
	playNow(): void
}

const BAR_THICKNESS = 5

const findSeekSlider = (duration: number): HTMLElement | null =>
	queryAll<HTMLElement>('[role="slider"][aria-valuemax]').find(
		(element) => !/volume/i.test(`${element.getAttribute('aria-label') ?? ''}${element.getAttribute('aria-valuetext') ?? ''}`) && Math.abs(Number(element.getAttribute('aria-valuemax')) - duration) < 2
	) ?? null

const isShown = (element: HTMLElement): boolean => {
	let node: HTMLElement | null = element
	for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
		const style = getComputedStyle(node)
		if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) < 0.1) return false
	}
	return true
}

export class Overlay {
	private readonly shadow: ShadowMount = createShadow('franime-companion-overlay', CSS)
	private readonly skip = h('button', { class: 'skip', attrs: { type: 'button' } })
	private readonly title = h('div', { class: 'title' })
	private readonly panel: HTMLElement
	private readonly toast = h('div', { class: 'toast' })
	private readonly bar = h('div', { class: 'bar' })
	private toastTimer: number | undefined
	private barSignature = ''
	private counting = false

	constructor(actions: OverlayActions) {
		this.skip.hidden = true
		this.toast.hidden = true
		this.bar.hidden = true
		this.skip.addEventListener('click', () => actions.skip())
		const cancel = h('button', { text: 'Cancel', attrs: { type: 'button' }, on: { click: () => actions.cancel() } })
		const playNow = h('button', { class: 'primary', text: 'Play Now', attrs: { type: 'button' }, on: { click: () => actions.playNow() } })
		this.panel = h('div', { class: 'count' }, this.title, h('div', { class: 'row' }, cancel, playNow))
		this.panel.hidden = true
		for (const type of ['click', 'dblclick', 'pointerdown', 'mousedown']) this.shadow.host.addEventListener(type, (event) => event.stopPropagation())
		this.shadow.root.append(this.bar, this.skip, this.panel, this.toast)
	}

	attach(): void {
		const fullscreen = document.fullscreenElement
		const target = fullscreen instanceof HTMLElement && !(fullscreen instanceof HTMLVideoElement) ? fullscreen : document.body
		if (this.shadow.host.parentElement !== target) target.append(this.shadow.host)
	}

	showSkip(category: SegmentCategory | null): void {
		this.skip.hidden = category === null || this.counting
		this.skip.textContent = category === null ? '' : `Skip ${SEGMENT_LABELS[category]}`
	}

	showCountdown(seconds: number | null): void {
		this.counting = seconds !== null
		this.panel.hidden = seconds === null
		this.title.textContent = seconds === null ? '' : `Next Episode in ${seconds}s...`
		if (this.counting) this.skip.hidden = true
	}

	showToast(text: string, onUndo: () => void, onWrong: () => void): void {
		const close = (action: () => void) => () => {
			this.hideToast()
			action()
		}
		this.toast.replaceChildren(
			h('span', { text }),
			h('button', { text: 'Undo', attrs: { type: 'button' }, on: { click: close(onUndo) } }),
			h('button', { text: '👎 Wrong', attrs: { type: 'button' }, on: { click: close(onWrong) } })
		)
		this.toast.hidden = false
		window.clearTimeout(this.toastTimer)
		this.toastTimer = window.setTimeout(() => this.hideToast(), 7_000)
	}

	drawBar(duration: number, items: readonly ResolvedSegment[]): void {
		const valid = Number.isFinite(duration) && duration > 0
		const slider = valid ? findSeekSlider(duration) : null
		const show = valid && items.length > 0 && (slider === null || isShown(slider))
		this.bar.hidden = !show
		if (!show) return
		const rect = slider?.getBoundingClientRect()
		const left = rect ? rect.left : 0
		const width = rect ? rect.width : window.innerWidth
		const top = rect ? rect.top + rect.height / 2 - BAR_THICKNESS / 2 : window.innerHeight - BAR_THICKNESS
		Object.assign(this.bar.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${BAR_THICKNESS}px` })
		const signature = `${duration}|${items.map((item) => `${item.segment.id}:${item.start}:${item.end}`).join(',')}`
		if (signature === this.barSignature) return
		this.barSignature = signature
		this.bar.replaceChildren(
			...items.map((item) => {
				const block = h('i', { class: item.segment.source === 'local' ? 'local' : '' })
				block.style.left = `${(item.start / duration) * 100}%`
				block.style.width = `${((item.end - item.start) / duration) * 100}%`
				block.style.background = SEGMENT_COLORS[item.segment.category]
				return block
			})
		)
	}

	destroy(): void {
		window.clearTimeout(this.toastTimer)
		this.shadow.host.remove()
	}

	private hideToast(): void {
		this.toast.hidden = true
	}
}
