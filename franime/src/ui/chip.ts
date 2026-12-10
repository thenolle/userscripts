import { h } from '@nolly/core'
import { CONTROLS_CSS, createShadow, type ShadowMount } from '../ui'

const CSS = `${CONTROLS_CSS}
:host{display:block;margin-top:6px}
.chip{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:#1e222c;border:1px solid #374151;color:#e5e7eb;font:12px/1.4 system-ui,-apple-system,Segoe UI,sans-serif}
.star{color:#fbbf24;font-weight:700}
.reason{color:#9ca3af;flex:1;min-width:120px}
`

export interface ChipState {
	readonly best: string
	readonly reason: string
	readonly inUse: boolean
	readonly current: string | null
}

export interface ChipActions {
	use(): void
	vote(): void
}

export class PlayerChip {
	private readonly mount: ShadowMount = createShadow('franime-companion-chip', CSS)
	private readonly label = h('span', { class: 'star' })
	private readonly reason = h('span', { class: 'reason' })
	private readonly use = h('button', { text: 'Use' })
	private readonly vote = h('button')

	constructor(actions: ChipActions) {
		this.use.addEventListener('click', () => actions.use())
		this.vote.addEventListener('click', () => actions.vote())
		this.mount.root.append(h('div', { class: 'chip' }, this.label, this.reason, this.use, this.vote))
	}

	update(state: ChipState): void {
		this.label.textContent = `★ Best player: ${state.best.toUpperCase()}${state.inUse ? ' (in use)' : ''}`
		this.reason.textContent = state.reason
		this.use.hidden = state.inUse
		this.vote.hidden = state.current === null
		this.vote.textContent = state.current === null ? '' : `Vote ${state.current.toUpperCase()} as best`
	}

	attach(anchor: HTMLElement): void {
		if (anchor.nextElementSibling !== this.mount.host) anchor.after(this.mount.host)
	}

	destroy(): void {
		this.mount.host.remove()
	}
}
