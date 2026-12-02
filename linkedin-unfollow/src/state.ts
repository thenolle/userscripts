import type { Bucket, ScriptStorage } from '@nolly/core'
import { CONFIG } from './config'
import { today } from './humanize'

export type Status = 'IDLE' | 'COLLECTING' | 'PROCESSING' | 'PAUSED' | 'COMPLETED'
export type LogLevel = 'info' | 'warn' | 'error'

export interface LogEntry {
	readonly at: number
	readonly level: LogLevel
	readonly message: string
}

export interface Batch {
	total: number
	done: number
	unfollowed: number
	already: number
	skipped: number
	failed: number
}

export interface Daily {
	date: string
	count: number
}

export interface State {
	status: Status
	queue: string[]
	processed: string[]
	skipped: string[]
	failed: string[]
	batch: Batch
	batchLimit: number
	daily: Daily
	consecutiveFailures: number
	sinceBreak: number
	breakAfter: number
	nextAt: number
	nextLabel: string
	opened: string
	cycleMs: number[]
	message: string
	beat: number
	log: LogEntry[]
}

export const emptyBatch = (): Batch => ({ total: 0, done: 0, unfollowed: 0, already: 0, skipped: 0, failed: 0 })

export const defaultState = (): State => ({
	status: 'IDLE',
	queue: [],
	processed: [],
	skipped: [],
	failed: [],
	batch: emptyBatch(),
	batchLimit: CONFIG.defaultBatchLimit,
	daily: { date: '', count: 0 },
	consecutiveFailures: 0,
	sinceBreak: 0,
	breakAfter: 10,
	nextAt: 0,
	nextLabel: 'Cooldown',
	opened: '',
	cycleMs: [],
	message: 'Idle',
	beat: 0,
	log: []
})

export const isActive = (state: State): boolean => state.status === 'COLLECTING' || state.status === 'PROCESSING'

export const isAlive = (state: State): boolean => isActive(state) && Date.now() - state.beat < CONFIG.staleAfter

export const isResumable = (state: State): boolean => state.queue.length > 0 && state.status !== 'COMPLETED'

export const estimateRemainingMs = (state: State): number => {
	const remaining = state.queue.length
	if (!remaining) return 0
	const samples = state.cycleMs
	const average = samples.length
		? samples.reduce((sum, value) => sum + value, 0) / samples.length
		: (CONFIG.cooldown.min + CONFIG.cooldown.max) / 2 + CONFIG.etaOverhead
	return remaining * average
}

export const bumpDaily = (daily: Daily): Daily => {
	const date = today()
	return { date, count: (daily.date === date ? daily.count : 0) + 1 }
}

export class Store {
	private readonly state: Bucket<State>
	private readonly pause: Bucket<boolean>

	constructor(storage: ScriptStorage, private readonly worker: boolean) {
		this.state = storage.bucket('state', defaultState())
		this.pause = storage.bucket('pause-requested', false)
	}

	get(): State {
		return { ...defaultState(), ...this.state.get() }
	}

	update(updater: (state: State) => State): State {
		const next = updater(this.get())
		const stamped = this.worker ? { ...next, beat: Date.now() } : next
		this.state.set(stamped)
		return stamped
	}

	patch(partial: Partial<State>): State {
		return this.update((state) => ({ ...state, ...partial }))
	}

	touch(): void {
		this.update((state) => state)
	}

	log(level: LogLevel, message: string): void {
		this.update((state) => ({ ...state, log: [...state.log, { at: Date.now(), level, message }].slice(-CONFIG.logSize) }))
	}

	reset(): void {
		this.state.set({ ...defaultState(), batchLimit: this.get().batchLimit })
		this.pause.set(false)
	}

	requestPause(): void {
		this.pause.set(true)
	}

	clearPause(): void {
		this.pause.set(false)
	}

	takePauseRequest(): boolean {
		if (!this.pause.get()) return false
		this.pause.set(false)
		return true
	}

	todayCount(): number {
		const { daily } = this.get()
		return daily.date === today() ? daily.count : 0
	}
}
