import { h } from '@nolly/core'
import { CONTROLS_CSS, createShadow, type ShadowMount } from '../ui'

const CSS = `${CONTROLS_CSS}
:host{position:fixed;left:12px;bottom:12px;z-index:2147483000}
button{opacity:.7;font:12px system-ui,-apple-system,Segoe UI,sans-serif}
button:hover{opacity:1}
`

export class Launcher {
	private readonly mount: ShadowMount = createShadow('franime-companion-launcher', CSS)

	constructor(onClick: () => void) {
		this.mount.root.append(h('button', { text: 'FRAnime+', attrs: { title: 'Contribute and settings' }, on: { click: onClick } }))
	}

	attach(): void {
		if (!this.mount.host.isConnected) document.body.append(this.mount.host)
	}

	detach(): void {
		this.mount.host.remove()
	}
}
