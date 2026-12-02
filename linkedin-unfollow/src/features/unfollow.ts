import { Feature, type MenuEntry } from '@nolly/core'
import { CONFIG } from '../config'
import { DEFAULT_LAYOUT, Hud, type Layout } from '../hud'
import { isActive, isAlive, isResumable, Store } from '../state'
import { isWorkerWindow, UnfollowWorker } from '../worker'

export class UnfollowFeature extends Feature {
	readonly id = 'unfollow'
	readonly name = 'Unfollow connections'
	readonly description = 'Unfollows 1st-degree connections one by one with human-like pacing.'

	private readonly isWorker = isWorkerWindow()
	private readonly store = new Store(this.context.storage, this.isWorker)
	private readonly runner = new UnfollowWorker(this.store, this.context.logger)
	private hud: Hud | null = null

	override onEnable(): void {
		const layout = this.context.storage.bucket<Layout>('hud-layout', DEFAULT_LAYOUT)
		const hud = new Hud({ start: this.start, pause: this.pause, reset: this.reset, setBatchLimit: this.setBatchLimit }, layout)
		hud.mount()
		this.hud = hud
		this.scope.add(() => {
			this.runner.stop()
			hud.destroy()
			this.hud = null
		})
		this.scope.interval(this.tick, 1_000)
		this.tick()
	}

	override menuEntries(): MenuEntry[] {
		return [
			{ label: 'Unfollow: start / resume', action: this.start },
			{ label: 'Unfollow: pause', action: this.pause }
		]
	}

	run(): void {
		if (this.isWorker) this.runner.ensure()
	}

	private readonly tick = (): void => {
		if (this.isWorker && this.runner.running) this.store.touch()
		this.hud?.update(this.store.get())
	}

	private readonly start = (): void => {
		const state = this.store.get()
		if (isActive(state) && isAlive(state)) return
		const resumable = isResumable(state)
		this.store.clearPause()
		this.store.patch({ status: resumable ? 'PROCESSING' : 'COLLECTING', message: 'Starting…', beat: Date.now(), nextAt: resumable ? state.nextAt : 0 })
		this.store.log('info', resumable ? 'Resumed.' : 'Started a new batch.')

		if (this.isWorker) {
			this.runner.ensure()
			this.tick()
			return
		}
		const popup = window.open(CONFIG.connectionsUrl, CONFIG.workerName, CONFIG.workerFeatures)
		if (!popup) {
			this.store.patch({ status: 'PAUSED', message: 'Popup blocked. Allow popups for linkedin.com, then press Start.' })
			this.tick()
		}
	}

	private readonly pause = (): void => {
		this.store.requestPause()
		this.store.log('info', 'Pause requested.')
	}

	private readonly reset = (): void => {
		if (!window.confirm('Reset all history (processed, skipped, failed, queue)?')) return
		this.store.reset()
		this.tick()
	}

	private readonly setBatchLimit = (value: number): void => {
		const limit = Number.isFinite(value) ? Math.max(0, Math.min(500, Math.floor(value))) : CONFIG.defaultBatchLimit
		this.store.patch({ batchLimit: limit })
		this.tick()
	}
}