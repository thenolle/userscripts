import { createUiMarker, h } from '@nolly/core'

export const UI = createUiMarker()

export interface ShadowMount {
	readonly host: HTMLElement
	readonly root: ShadowRoot
}

export const createShadow = (id: string, css: string): ShadowMount => {
	document.getElementById(id)?.remove()
	const host = UI.mark(h('div', { attrs: { id } }))
	const root = host.attachShadow({ mode: 'open' })
	root.append(h('style', { text: css }))
	return { host, root }
}

export const CONTROLS_CSS = `
*{box-sizing:border-box}
[hidden]{display:none!important}
button{font:inherit;color:inherit;cursor:pointer;border:1px solid #374151;background:#1f2937;border-radius:6px;padding:5px 10px}
button:hover:not(:disabled){background:#374151}
button:disabled{opacity:.4;cursor:not-allowed}
button.primary{background:#2563eb;border-color:#2563eb}
button.primary:hover:not(:disabled){background:#1d4ed8}
`
