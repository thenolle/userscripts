import type { Logger, Teardown } from '@nolly/core'
import { CONFIG } from './config'
import { envelope, isEnvelope, isFrameMessage, type ParentMessage, type PlayerConfig } from './protocol'

export interface PlayerSnapshot {
	readonly connected: boolean
	readonly time: number
	readonly duration: number
	readonly paused: boolean
	readonly ended: boolean
	readonly updatedAt: number
	readonly episode: number
}

const EMPTY: PlayerSnapshot = {
	connected: false,
	time: 0,
	duration: 0,
	paused: true,
	ended: false,
	updatedAt: 0,
	episode: 0,
}

const createNonce = (): string => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`)

export class Bridge {
	private nonce = createNonce()
	private ready = false
	private frameSrc = ''
	private config: PlayerConfig | null = null
	private state: PlayerSnapshot = EMPTY
	private reviewDone: { start: number; end: number } | null = null

	constructor(
		private readonly logger: Logger,
		private readonly onNext: (skipFillers: boolean) => void,
		private readonly onHide: (id: string) => void
	) { }

	start(): Teardown {
		window.addEventListener('message', this.onMessage)
		const timer = window.setInterval(this.tick, CONFIG.pingIntervalMs)
		this.tick()
		return () => {
			window.removeEventListener('message', this.onMessage)
			window.clearInterval(timer)
		}
	}

	snapshot(): PlayerSnapshot {
		return { ...this.state, connected: this.ready && Date.now() - this.state.updatedAt <= CONFIG.staleAfterMs }
	}

	setConfig(config: PlayerConfig | null): void {
		this.config = config
		this.sendConfig()
	}

	seek(time: number): void {
		const iframe = this.frame()
		if (iframe && this.ready) this.post(iframe, { type: 'SEEK', time })
	}

	review(start: number, end: number): void {
		const iframe = this.frame()
		this.reviewDone = null
		if (iframe && this.ready) this.post(iframe, { type: 'REVIEW', start, end })
	}

	reviewed(): { start: number; end: number } | null {
		return this.reviewDone
	}

	clearReview(): void {
		this.reviewDone = null
	}

	private frame(): HTMLIFrameElement | null {
		return document.querySelector<HTMLIFrameElement>(CONFIG.playerFrameSelector)
	}

	private reset(src: string): void {
		this.frameSrc = src
		this.nonce = createNonce()
		this.ready = false
		this.state = EMPTY
		this.reviewDone = null
	}

	private post(iframe: HTMLIFrameElement, message: ParentMessage): void {
		iframe.contentWindow?.postMessage(envelope(this.nonce, message), CONFIG.origin)
	}

	private sendConfig(): void {
		const iframe = this.frame()
		if (!iframe || !this.ready || !this.config) return
		this.post(iframe, { type: 'CONFIG', config: this.config })
	}

	private readonly tick = (): void => {
		const iframe = this.frame()
		if (!iframe) {
			if (this.frameSrc !== '') this.reset('')
			return
		}
		if (iframe.src !== this.frameSrc) this.reset(iframe.src)
		if (this.ready && Date.now() - this.state.updatedAt > CONFIG.staleAfterMs) this.ready = false
		if (!this.ready) this.post(iframe, { type: 'PING' })
	}

	private readonly onMessage = (event: MessageEvent): void => {
		if (event.origin !== CONFIG.origin) return
		const iframe = this.frame()
		if (!iframe || event.source !== iframe.contentWindow) return
		const data: unknown = event.data
		if (!isEnvelope(data) || data.nonce !== this.nonce || !isFrameMessage(data.message)) return
		const message = data.message
		if (message.type === 'PONG') {
			if (!this.ready) this.logger.info('Player connected.')
			this.ready = true
			this.state = { ...this.state, updatedAt: Date.now() }
			this.sendConfig()
		} else if (message.type === 'TIME') {
			this.ready = true
			this.state = { connected: true, episode: message.episode, time: message.time, duration: message.duration, paused: message.paused, ended: message.ended, updatedAt: Date.now() }
		} else if (message.type === 'REVIEWED') {
			this.reviewDone = { start: message.start, end: message.end }
		} else if (message.type === 'HIDE') {
			this.onHide(message.id)
		} else {
			this.onNext(message.skipFillers)
		}
	}
}
