import { Feature, Scope, queryAll, type ScriptContext } from '@nolly/core'
import { FrameChannel } from '../frame/channel'
import { Overlay } from '../frame/overlay'
import { resolveAll, type ResolvedSegment } from '../frame/windows'
import type { Envelope, ParentMessage, PlayerConfig } from '../protocol'
import { SEGMENT_LABELS } from '../segments'

type NextState = 'idle' | 'counting' | 'cancelled' | 'sent'

const finite = (value: number): number => (Number.isFinite(value) ? value : 0)

const pickVideo = (): HTMLVideoElement | null => {
	const videos = queryAll<HTMLVideoElement>('video')
	const sized = videos.filter((video) => video.clientWidth >= 160 && video.clientHeight >= 90)
	const pool = sized.length ? sized : videos.filter((video) => Number.isFinite(video.duration) && video.duration > 60)
	return pool.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0] ?? null
}

export class EngineFeature extends Feature {
	readonly id = 'player-engine'
	readonly name = 'Player engine'
	readonly description = 'Segment skipping, seek-bar markers and the cancellable auto-next countdown inside the embedded player.'
	private readonly channel: FrameChannel
	private readonly videoScope = new Scope()
	private readonly skipped = new Set<string>()
	private readonly hidden = new Set<string>()
	private review: { start: number; end: number; phase: 'lead' | 'after'; startedAt: number } | null = null
	private video: HTMLVideoElement | null = null
	private config: PlayerConfig | null = null
	private overlay: Overlay | null = null
	private activeSegment: ResolvedSegment | null = null
	private nextState: NextState = 'idle'
	private countdownTimer: number | null = null
	private countdownEnd = 0
	private lastSent = 0

	constructor(
		context: ScriptContext,
		private readonly first: Envelope<ParentMessage> | null
	) {
		super(context)
		this.channel = new FrameChannel({
			onPing: () => this.sendTime(),
			onConfig: (config) => this.applyConfig(config),
			onSeek: (time) => this.seekPlayer(time),
			onReview: (start, end) => this.startReview(start, end),
		})
	}

	override onEnable(): void {
		this.scope.add(this.channel.start(this.first))
		this.scope.interval(() => {
			this.sendTime()
			this.evaluate()
		}, 1_000)
		for (const type of ['fullscreenchange', 'webkitfullscreenchange']) this.scope.listen(document, type, () => this.overlay?.attach())
		this.scope.add(() => {
			this.videoScope.dispose()
			this.stopCountdown()
			this.overlay?.destroy()
			this.overlay = null
			this.video = null
		})
	}

	run(): void {
		const video = pickVideo()
		if (video !== this.video) this.bind(video)
		this.overlay?.attach()
		this.evaluate()
	}

	private getOverlay(): Overlay {
		const overlay =
			this.overlay ??
			(this.overlay = new Overlay({
				skip: () => this.skipActive(),
				cancel: () => this.cancel(),
				playNow: () => this.fire()
			}))
		overlay.attach()
		return overlay
	}

	private applyConfig(config: PlayerConfig): void {
		const changed = this.config?.episode !== config.episode
		this.config = config
		if (changed) this.resetState()
		this.context.requestUpdate()
		this.evaluate()
	}

	private resetState(): void {
		this.skipped.clear()
		this.activeSegment = null
		this.stopCountdown()
		this.nextState = 'idle'
		this.overlay?.showCountdown(null)
		this.overlay?.showSkip(null)
	}

	private bind(video: HTMLVideoElement | null): void {
		this.videoScope.dispose()
		this.video = video
		this.resetState()
		if (!video) return
		const guard = (action: () => void): (() => void) => () => {
			if (this.video === video) action()
		}
		this.videoScope.listen(
			video,
			'timeupdate',
			guard(() => {
				this.evaluate()
				if (Date.now() - this.lastSent >= 400) this.sendTime()
			})
		)
		for (const type of ['play', 'pause', 'seeked', 'ended', 'loadedmetadata', 'durationchange']) {
			this.videoScope.listen(
				video,
				type,
				guard(() => {
					this.evaluate()
					this.sendTime()
				})
			)
		}
		this.sendTime()
	}

	private sendTime(): void {
		const video = this.video
		if (!video) return
		this.lastSent = Date.now()
		this.channel.send({
			type: 'TIME',
			episode: this.config?.episode ?? 0,
			time: finite(video.currentTime),
			duration: finite(video.duration),
			paused: video.paused,
			ended: video.ended
		})
	}

	private seekPlayer(time: number): void {
		const video = this.video
		if (!video) return
		video.currentTime = time
		void video.play().catch(() => undefined)
	}

	private seekTo(video: HTMLVideoElement, item: ResolvedSegment): void {
		const duration = video.duration
		const atEnd = Number.isFinite(duration) && item.end >= duration - 1
		video.currentTime = atEnd ? duration : item.end
	}

	private skipActive(): void {
		if (this.video && this.activeSegment) {
			this.skipped.add(this.activeSegment.segment.id)
			this.seekTo(this.video, this.activeSegment)
		}
	}

	private autoSkip(video: HTMLVideoElement, item: ResolvedSegment): void {
		this.skipped.add(item.segment.id)
		this.seekTo(video, item)
		this.getOverlay().showToast(
			`Skipped ${SEGMENT_LABELS[item.segment.category]}`,
			() => {
				video.currentTime = item.start
			},
			() => {
				this.hidden.add(item.segment.id)
				this.channel.send({ type: 'HIDE', id: item.segment.id })
				video.currentTime = item.start
			}
		)
	}

		private startReview(start: number, end: number): void {
		if (!this.video) return
		this.review = { start, end, phase: 'lead', startedAt: Date.now() }
		this.seekPlayer(Math.max(0, start - 3))
	}

	private runReview(video: HTMLVideoElement): boolean {
		const review = this.review
		if (!review) return false
		if (Date.now() - review.startedAt > 60_000) {
			this.review = null
			return false
		}
		const time = video.currentTime
		if (review.phase === 'lead') {
			if (time >= review.start - 0.2) {
				review.phase = 'after'
				const atEnd = Number.isFinite(video.duration) && review.end >= video.duration - 1
				video.currentTime = atEnd ? video.duration : review.end
			}
			return true
		}
		if (video.ended || time >= review.end + 3) {
			video.pause()
			this.channel.send({ type: 'REVIEWED', start: review.start, end: review.end })
			this.review = null
		}
		return true
	}

	private evaluate(): void {
		const video = this.video
		const config = this.config
		if (!video || !config) {
			this.overlay?.showSkip(null)
			return
		}
		if (this.runReview(video)) return
		const duration = video.duration
		const time = video.currentTime
		const all = resolveAll(config.segments.filter((segment) => !this.hidden.has(segment.id)), duration)
		const visible = all.filter((item) => config.modes[item.segment.category] !== 'off')
		const overlay = this.getOverlay()
		overlay.drawBar(duration, visible)
		const active =
			visible.find((item) => {
				const mode = config.modes[item.segment.category]
				return (mode === 'auto' || mode === 'manual') && time >= item.start && time < item.end
			}) ?? null
		this.activeSegment = active
		if (active && config.modes[active.segment.category] === 'auto' && !this.skipped.has(active.segment.id)) {
			this.autoSkip(video, active)
			return
		}
		if (this.nextState !== 'counting') overlay.showSkip(active ? active.segment.category : null)
		const outro = all.find((item) => item.segment.category === 'outro')
		const credits = all.find((item) => item.segment.category === 'post_credits')
		const reached = video.ended || (credits ? time >= credits.end : outro !== undefined && time >= outro.start)
		if (config.autoNext && config.hasNext && this.nextState === 'idle' && reached) this.startCountdown(config)
	}

	private startCountdown(config: PlayerConfig): void {
		this.nextState = 'counting'
		this.countdownEnd = Date.now() + config.countdownSeconds * 1_000
		this.stopCountdown()
		this.countdownTimer = window.setInterval(() => this.tickCountdown(), 200)
		this.tickCountdown()
	}

	private tickCountdown(): void {
		const remaining = Math.ceil((this.countdownEnd - Date.now()) / 1_000)
		if (remaining <= 0) {
			this.fire()
			return
		}
		this.getOverlay().showCountdown(remaining)
	}

	private stopCountdown(): void {
		if (this.countdownTimer === null) return
		window.clearInterval(this.countdownTimer)
		this.countdownTimer = null
	}

	private cancel(): void {
		this.stopCountdown()
		this.nextState = 'cancelled'
		this.overlay?.showCountdown(null)
	}

	private fire(): void {
		this.stopCountdown()
		this.nextState = 'sent'
		this.overlay?.showCountdown(null)
		this.channel.send({ type: 'NEXT', skipFillers: this.config?.autoSkipFillers ?? false })
	}
}
