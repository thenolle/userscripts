import { createLogger, type Teardown } from '@nolly/core'
import { CONFIG } from '../config'
import { isEnvelope, isFrameMessage, isParentMessage, type Envelope } from '../protocol'

export class Relay {
	private nonce = ''
	private readonly logger = createLogger('FRAnime relay')

	start(): Teardown {
		window.addEventListener('message', this.onMessage)
		this.logger.debug('Relay ready.')
		return () => window.removeEventListener('message', this.onMessage)
	}

	private children(): Window[] {
		return [...document.querySelectorAll('iframe')].map((frame) => frame.contentWindow).filter((child): child is Window => child !== null)
	}

	private readonly onMessage = (event: MessageEvent): void => {
		const data: unknown = event.data
		if (!isEnvelope(data)) return
		if (event.source === window.parent) this.down(event, data)
		else if (this.children().some((child) => child === event.source)) this.up(data)
	}

	private down(event: MessageEvent, data: Envelope<unknown>): void {
		if (event.origin !== CONFIG.origin || !isParentMessage(data.message)) return
		if (data.message.type === 'PING') this.nonce = data.nonce
		else if (data.nonce !== this.nonce) return
		for (const child of this.children()) child.postMessage(data, '*')
	}

	private up(data: Envelope<unknown>): void {
		if (data.nonce !== this.nonce || !isFrameMessage(data.message)) return
		window.parent.postMessage(data, CONFIG.origin)
	}
}
