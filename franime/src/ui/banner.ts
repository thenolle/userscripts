import { h } from '@nolly/core'
import { CONTROLS_CSS, createShadow, type ShadowMount } from '../ui'

const CSS = `${CONTROLS_CSS}
:host{display:block;margin:8px 0}
.bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:8px;background:#3b2a07;border:1px solid #92400e;color:#fde68a;font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif}
.msg{flex:1;min-width:180px}
`

export class Banner {
	private readonly mount: ShadowMount = createShadow('franime-companion-banner', CSS)
	private readonly message = h('span', { class: 'msg' })
	private readonly skip = h('button', { class: 'primary' })

	constructor(onSkip: () => void, onDismiss: () => void) {
		this.skip.addEventListener('click', onSkip)
		const dismiss = h('button', { text: '×', attrs: { title: 'Dismiss', 'aria-label': 'Dismiss' }, on: { click: onDismiss } })
		this.mount.root.append(h('div', { class: 'bar', attrs: { role: 'status' } }, this.message, this.skip, dismiss))
	}

	update(episode: number, target: number | null): void {
		this.message.textContent = target === null ? `Episode ${episode} is a filler. No later canon episode is listed.` : `Episode ${episode} is a filler.`
		this.skip.hidden = target === null
		this.skip.textContent = target === null ? '' : `Skip to Next Canon Episode (${target})`
	}

	attach(anchor: HTMLElement): void {
		const parent = anchor.parentElement
		if (parent && this.mount.host.nextElementSibling !== anchor) parent.insertBefore(this.mount.host, anchor)
	}

	destroy(): void {
		this.mount.host.remove()
	}
}
