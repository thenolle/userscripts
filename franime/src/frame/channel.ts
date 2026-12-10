import type { Teardown } from '@nolly/core'
import { CONFIG } from '../config'
import { envelope, isEnvelope, isParentMessage, type Envelope, type FrameMessage, type ParentMessage, type PlayerConfig } from '../protocol'

export const acceptParentEnvelope = (event: MessageEvent): Envelope<ParentMessage> | null => {
	if (event.origin !== CONFIG.origin || event.source !== window.parent) return null
	const data: unknown = event.data
	if (!isEnvelope(data) || !isParentMessage(data.message)) return null
	return { channel: data.channel, version: data.version, nonce: data.nonce, message: data.message }
}

export interface ChannelHandlers {
	readonly onPing: () => void
	readonly onConfig: (config: PlayerConfig) => void
	readonly onSeek: (time: number) => void
	readonly onReview: (start: number, end: number) => void
}

export class FrameChannel {
	private nonce = ''

	constructor(private readonly handlers: ChannelHandlers) { }

	start(first: Envelope<ParentMessage> | null): Teardown {
		window.addEventListener('message', this.onMessage)
		if (first) this.handle(first)
		return () => window.removeEventListener('message', this.onMessage)
	}

	send(message: FrameMessage): void {
		if (this.nonce === '') return
		try {
			window.parent.postMessage(envelope(this.nonce, message), CONFIG.origin)
		} catch {
			return
		}
	}

	private handle(data: Envelope<ParentMessage>): void {
		const message = data.message
		if (message.type === 'PING') {
			this.nonce = data.nonce
			this.send({ type: 'PONG' })
			this.handlers.onPing()
			return
		}
		if (data.nonce !== this.nonce) return
		if (message.type === 'CONFIG') this.handlers.onConfig(message.config)
		else if (message.type === 'SEEK') this.handlers.onSeek(message.time)
		else this.handlers.onReview(message.start, message.end)
	}

	private readonly onMessage = (event: MessageEvent): void => {
		const data = acceptParentEnvelope(event)
		if (data) this.handle(data)
	}
}
