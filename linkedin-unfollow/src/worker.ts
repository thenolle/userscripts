import { between, humanDelay, isAbort, sleep, waitFor, type Logger } from '@nolly/core'
import { CONFIG } from './config'
import { collectProfileLinks, scrollForMore, slugOf, unfollowCurrentProfile, type ProfileResult } from './linkedin'
import { bumpDaily, emptyBatch, type State, type Store } from './state'

type Step = 'continue' | 'stop'

export const isWorkerWindow = (): boolean => window.name === CONFIG.workerName

export class UnfollowWorker {
	private controller: AbortController | null = null
	private navigating = false

	constructor(private readonly store: Store, private readonly logger: Logger) {}

	get running(): boolean {
		return this.controller !== null
	}

	ensure(): void {
		if (this.controller || this.navigating) return
		const { status } = this.store.get()
		if (status !== 'COLLECTING' && status !== 'PROCESSING') return
		const controller = new AbortController()
		this.controller = controller
		void this.loop(controller.signal).finally(() => {
			if (this.controller === controller) this.controller = null
		})
	}

	stop(): void {
		this.controller?.abort()
	}

	private async loop(signal: AbortSignal): Promise<void> {
		try {
			for (;;) {
				if (this.guard()) return
				const { status } = this.store.get()
				const step: Step = status === 'COLLECTING' ? await this.collect(signal) : status === 'PROCESSING' ? await this.processNext(signal) : 'stop'
				if (step === 'stop') return
			}
		} catch (error) {
			if (isAbort(error)) return
			this.logger.errorOnce('Worker crashed.', error)
			this.halt(`Unexpected error: ${error instanceof Error ? error.message : String(error)}`)
		}
	}

	private guard(): boolean {
		if (CONFIG.fatalPaths.some((path) => location.pathname.startsWith(path))) {
			this.halt('Login wall or security checkpoint detected. Paused.', true)
			return true
		}
		if (this.store.takePauseRequest()) {
			this.halt('Paused by user.')
			return true
		}
		return false
	}

	private halt(message: string, alert = false): void {
		this.store.patch({ status: 'PAUSED', message })
		this.store.log('warn', message)
		this.controller?.abort()
		if (alert) window.setTimeout(() => window.alert(`LinkedIn Unfollow: ${message}`), 50)
	}

	private finish(message: string): void {
		this.store.patch({ status: 'COMPLETED', queue: [], opened: '', nextAt: 0, message })
		this.store.log('info', message)
	}

	private go(url: string): void {
		this.navigating = true
		location.assign(url)
	}

	private async collect(signal: AbortSignal): Promise<Step> {
		if (!location.pathname.startsWith(CONFIG.connectionsPath)) {
			this.go(CONFIG.connectionsUrl)
			return 'stop'
		}

		const state = this.store.get()
		const known = new Set([...state.processed, ...state.skipped])
		const limit = state.batchLimit
		const seen = new Set<string>()
		const queue: string[] = []

		this.store.patch({ message: 'Loading connections…' })
		const first = await waitFor(() => collectProfileLinks().length > 0, { timeout: CONFIG.collect.firstRenderTimeout, signal })
		if (!first) {
			this.halt('No connection cards found. Selectors may have changed.')
			return 'stop'
		}

		let idle = 0
		while (!limit || queue.length < limit) {
			if (this.guard()) return 'stop'
			const before = seen.size
			for (const url of collectProfileLinks()) {
				if (seen.has(url)) continue
				seen.add(url)
				if (!known.has(url) && (!limit || queue.length < limit)) queue.push(url)
			}
			this.store.patch({ message: `Collecting connections… ${queue.length}${limit ? ` / ${limit}` : ''}` })
			idle = seen.size === before ? idle + 1 : 0
			if (idle >= CONFIG.collect.maxIdleRounds) break
			scrollForMore()
			await sleep(humanDelay(CONFIG.collect.pause.min, CONFIG.collect.pause.max), signal)
		}

		if (queue.length === 0) {
			this.finish('Nothing new to unfollow.')
			return 'stop'
		}

		this.store.patch({
			status: 'PROCESSING',
			queue,
			batch: { ...emptyBatch(), total: queue.length },
			consecutiveFailures: 0,
			sinceBreak: 0,
			breakAfter: between(CONFIG.longBreak.every.min, CONFIG.longBreak.every.max),
			nextAt: Date.now() + between(2_000, 4_000),
			nextLabel: 'Starting',
			opened: '',
			cycleMs: [],
			message: `Queued ${queue.length} profiles.`
		})
		this.store.log('info', `Queued ${queue.length} profiles.`)
		return 'continue'
	}

	private async waitUntil(at: number, label: string, signal: AbortSignal): Promise<boolean> {
		while (Date.now() < at) {
			if (this.guard()) return false
			this.store.patch({ message: `${label}: ${Math.ceil((at - Date.now()) / 1000)}s remaining...` })
			await sleep(Math.min(1_000, Math.max(50, at - Date.now())), signal)
		}
		return true
	}

	private async processNext(signal: AbortSignal): Promise<Step> {
		const state = this.store.get()
		const target = state.queue[0]
		if (!target) {
			this.finish(this.summary(state))
			return 'stop'
		}
		if (this.store.todayCount() >= CONFIG.dailyCap) {
			this.halt(`Daily cap of ${CONFIG.dailyCap} reached. Paused.`)
			return 'stop'
		}

		const arrived = state.opened === target && !location.pathname.startsWith(CONFIG.connectionsPath)
		if (!arrived) {
			if (!(await this.waitUntil(state.nextAt, state.nextLabel, signal))) return 'stop'
			this.store.patch({ opened: target, nextAt: 0, message: `Opening ${slugOf(target)}…` })
			this.go(target)
			return 'stop'
		}

		const started = Date.now()
		this.store.patch({ message: `Processing ${slugOf(target)}…` })
		const result = await unfollowCurrentProfile(signal)
		if (this.guard()) return 'stop'
		return this.record(target, result, started)
	}

	private record(target: string, result: ProfileResult, started: number): Step {
		const after = this.store.update((state): State => {
			const base: State = {
				...state,
				queue: state.queue.filter((url) => url !== target),
				opened: '',
				batch: { ...state.batch, done: state.batch.done + 1 }
			}
			switch (result.kind) {
				case 'unfollowed':
					return { ...base, processed: [...state.processed, target], daily: bumpDaily(state.daily), consecutiveFailures: 0, batch: { ...base.batch, unfollowed: base.batch.unfollowed + 1 } }
				case 'already_unfollowed':
					return { ...base, processed: [...state.processed, target], consecutiveFailures: 0, batch: { ...base.batch, already: base.batch.already + 1 } }
				case 'skipped':
					return { ...base, skipped: [...state.skipped, target], batch: { ...base.batch, skipped: base.batch.skipped + 1 } }
				case 'failed':
					return { ...base, failed: [...state.failed, target], consecutiveFailures: state.consecutiveFailures + 1, batch: { ...base.batch, failed: base.batch.failed + 1 } }
			}
		})

		const detail = 'reason' in result ? ` (${result.reason})` : ''
		this.store.log(result.kind === 'failed' ? 'error' : 'info', `${slugOf(target)}: ${result.kind}${detail}`)

		if (result.kind === 'failed' && after.consecutiveFailures >= CONFIG.maxConsecutiveFailures) {
			this.halt(`${after.consecutiveFailures} consecutive failures. Paused.`, true)
			return 'stop'
		}
		if (after.queue.length === 0) {
			this.finish(this.summary(after))
			return 'stop'
		}

		const longBreak = after.sinceBreak + 1 >= after.breakAfter
		const delay = longBreak
			? humanDelay(CONFIG.longBreak.duration.min, CONFIG.longBreak.duration.max)
			: humanDelay(CONFIG.cooldown.min, CONFIG.cooldown.max)
		this.store.update((state) => ({
			...state,
			nextAt: Date.now() + delay,
			nextLabel: longBreak ? 'Long break' : 'Cooldown',
			sinceBreak: longBreak ? 0 : state.sinceBreak + 1,
			breakAfter: longBreak ? between(CONFIG.longBreak.every.min, CONFIG.longBreak.every.max) : state.breakAfter,
			cycleMs: [...state.cycleMs, Date.now() - started + delay].slice(-15)
		}))
		if (longBreak) this.store.log('info', `Long break of ${Math.round(delay / 1000)}s.`)
		return 'continue'
	}

	private summary(state: State): string {
		const { batch } = state
		return `Done: ${batch.unfollowed} unfollowed, ${batch.already} already unfollowed, ${batch.skipped} skipped, ${batch.failed} failed.`
	}
}
