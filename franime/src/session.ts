import { Emitter, type Bucket, type ScriptContext } from '@nolly/core'
import { Bridge } from './bridge'
import { openIssue } from './contribution'
import { Database, nextEpisode } from './database'
import { navigateToEpisode } from './navigation'
import { lastSelectEpisode, readPage, type PageState } from './page'
import { collectSegments } from './segments'
import { DEFAULT_SETTINGS, type PlayerPrefs, type Settings } from './settings'
import { CONFIG } from './config'
import type { AnimeData, Lang, Submission, Segment, EpisodeType } from './types/db'
import { addReaction, createIssue, listPending, type PendingItem } from './github'
import { validateNewAnime, validateSubmission, fingerprint } from './validation'

export type DataStatus = 'idle' | 'loading' | 'ready' | 'missing'

export interface SessionEvents {
	[key: string]: unknown
	data: AnimeData | null
}

export interface SubmitResult {
	readonly ok: boolean
	readonly message: string
}

const pushFront = (list: readonly string[], host: string): string[] => [host, ...list.filter((entry) => entry !== host)].slice(0, 5)

export class Session {
	readonly events = new Emitter<SessionEvents>()
	readonly bridge: Bridge
	readonly database: Database
	private readonly settingsBucket: Bucket<Partial<Settings>>
	private readonly prefsBucket: Bucket<Record<string, string[]>>
	private readonly fillerBucket: Bucket<Record<string, EpisodeType>>
	private readonly sentBucket: Bucket<{ at: number[]; prints: string[] }>
	private readonly localBucket: Bucket<Record<string, Segment[]>>
	private readonly hiddenBucket: Bucket<string[]>
	private readonly watchedBucket: Bucket<Record<string, number[]>>
	private merged: AnimeData | null = null
	private mergedKey = ''
	private loadedId: number | null = null
	private current: AnimeData | null = null
	private state: DataStatus = 'idle'
	private lastNavAt = 0

	constructor(private readonly context: ScriptContext) {
		this.settingsBucket = context.storage.bucket<Partial<Settings>>('settings', {})
		this.prefsBucket = context.storage.bucket<Record<string, string[]>>('player-prefs-v2', {})
		this.fillerBucket = context.storage.bucket<Record<string, EpisodeType>>('local-fillers', {})
		this.sentBucket = context.storage.bucket<{ at: number[]; prints: string[] }>('sent-log', { at: [], prints: [] })
		this.localBucket = context.storage.bucket<Record<string, Segment[]>>('local-segments', {})
		this.hiddenBucket = context.storage.bucket<string[]>('hidden-segments', [])
		this.watchedBucket = context.storage.bucket<Record<string, number[]>>('watched', {})
		this.database = new Database(context.storage, context.logger, () => this.settings().ttlHours * 3_600_000)
		this.bridge = new Bridge(context.logger, (skipFillers) => { this.goNext(skipFillers) }, (id) => this.hideSegment(id))
	}

	watched(animeId: number): ReadonlySet<number> {
		return new Set(this.watchedBucket.get()[String(animeId)] ?? [])
	}

	watchedCount(animeId: number): number {
		return this.watched(animeId).size
	}

	clearWatched(animeId: number): void {
		this.watchedBucket.update((all) => {
			const next = { ...all }
			delete next[String(animeId)]
			return next
		})
		this.context.requestUpdate()
	}

	trackProgress(page: PageState, episode: number): void {
		const snapshot = this.bridge.snapshot()
		if (!snapshot.connected || snapshot.episode !== episode || snapshot.duration < 60 || snapshot.time / snapshot.duration < 0.9) return
		const key = String(page.animeId)
		if ((this.watchedBucket.get()[key] ?? []).includes(episode)) return
		this.watchedBucket.update((all) => ({ ...all, [key]: [...(all[key] ?? []), episode].sort((a, b) => a - b) }))
		this.context.requestUpdate()
	}

	segmentsFor(page: PageState, episode: number): Segment[] {
		const local = this.localBucket.get()[`${page.animeId}:${episode}`] ?? []
		return collectSegments(this.current, episode, local, new Set(this.hiddenBucket.get()))
	}

	addLocalSegment(animeId: number, episode: number, segment: Segment): void {
		const key = `${animeId}:${episode}`
		this.localBucket.update((all) => ({ ...all, [key]: [...(all[key] ?? []).filter((entry) => entry.id !== segment.id), segment] }))
		this.context.requestUpdate()
	}

	hideSegment(id: string): void {
		this.hiddenBucket.update((ids) => (ids.includes(id) ? ids : [...ids, id].slice(-500)))
		this.context.requestUpdate()
	}

	settings(): Settings {
		const merged = { ...DEFAULT_SETTINGS, ...this.settingsBucket.get() }
		return { ...merged, ttlHours: Math.min(168, Math.max(1, Math.round(merged.ttlHours) || DEFAULT_SETTINGS.ttlHours)) }
	}

	patchSettings(patch: Partial<Settings>): void {
		this.settingsBucket.update((current) => ({ ...current, ...patch }))
		this.context.requestUpdate()
	}

	prefs(animeId: number): PlayerPrefs {
		const all = this.prefsBucket.get()
		return { vf: all[`${animeId}:vf`] ?? [], vostfr: all[`${animeId}:vostfr`] ?? [] }
	}

	rememberPlayer(animeId: number, lang: Lang, host: string): void {
		const key = `${animeId}:${lang}`
		this.prefsBucket.update((all) => ({ ...all, [key]: pushFront(all[key] ?? [], host) }))
		this.context.requestUpdate()
	}

	addLocalFiller(animeId: number, episode: number, type: EpisodeType): void {
		this.fillerBucket.update((all) => ({ ...all, [`${animeId}:${episode}`]: type }))
		this.context.requestUpdate()
	}

	data(): AnimeData | null {
		const base = this.current
		if (!base) return null
		const prefix = `${base.animeId}:`
		const entries = Object.entries(this.fillerBucket.get()).filter(([key]) => key.startsWith(prefix))
		if (!entries.length) return base
		const key = `${base.animeId}|${JSON.stringify(entries)}`
		if (this.merged && this.mergedKey === key) return this.merged
		const types = new Map(base.types)
		for (const [entryKey, type] of entries) {
			const episode = Number(entryKey.slice(prefix.length))
			if (type === base.defaultType) types.delete(episode)
			else types.set(episode, type)
		}
		this.merged = { ...base, types }
		this.mergedKey = key
		return this.merged
	}

	status(): DataStatus {
		return this.state
	}

	sync(): void {
		const id = readPage()?.animeId ?? null
		if (id === this.loadedId) return
		this.loadedId = id
		this.current = null
		this.state = id === null ? 'idle' : 'loading'
		this.events.emit('data', null)
		if (id !== null) void this.fetch(id, false)
	}

	async refresh(): Promise<void> {
		if (this.loadedId !== null) await this.fetch(this.loadedId, true)
	}

	syncLabel(): string {
		if (this.loadedId === null) return 'Open an anime page to see sync status.'
		const at = this.database.syncedAt(this.loadedId)
		const missing = this.state === 'missing' ? 'No community data for this anime yet. ' : ''
		return `${missing}${at === null ? 'Never synced.' : `Last sync ${new Date(at).toLocaleString()}.`}`
	}

	nextTarget(skipFillers: boolean): number | null {
		const episode = readPage()?.episode ?? null
		if (episode === null) return null
		const last = this.data()?.episodeCount ?? lastSelectEpisode() ?? episode
		return nextEpisode(this.data(), episode, skipFillers, last)
	}

	goNext(skipFillers: boolean): boolean {
		const page = readPage()
		if (!page || page.episode === null || Date.now() - this.lastNavAt < 3_000) return false
		const target = this.nextTarget(skipFillers)
		if (target === null) return false
		this.lastNavAt = Date.now()
		void navigateToEpisode(page, target)
		return true
	}

	token(): string {
		return this.context.storage.get<string>('github-token', '')
	}

	setToken(value: string): void {
		this.context.storage.set('github-token', value.trim())
	}

	private gate(submission: Submission): string | null {
		const log = this.sentBucket.get()
		const now = Date.now()
		const recent = log.at.filter((time) => now - time < 86_400_000)
		if (now - (recent.at(-1) ?? 0) < CONFIG.minSubmitGapMs) return 'Please wait a few seconds between submissions.'
		if (recent.length >= CONFIG.maxSubmitsPerDay) return 'Daily submission limit reached. Try again tomorrow.'
		if (log.prints.includes(fingerprint(submission))) return 'You already sent this submission.'
		return null
	}

	async submit(submission: Submission): Promise<SubmitResult> {
		const blocked = this.gate(submission)
		if (blocked) return { ok: false, message: blocked }
		const newAnime = this.state === 'missing' ? validateNewAnime(submission) : []
		if (newAnime.length) return { ok: false, message: newAnime.join(' ') }
		const token = this.token()
		if (!token) {
			const errors = openIssue(submission, this.current)
			if (errors.length) return { ok: false, message: errors.join(' ') }
			this.afterSubmit(submission)
			return { ok: true, message: 'Opened a pre-filled GitHub issue in a new tab. Press "Submit new issue" there, or add a token in Settings to submit from this panel.' }
		}
		const errors = validateSubmission(submission, this.current?.episodeCount ?? null)
		if (errors.length) return { ok: false, message: errors.join(' ') }
		try {
			const number = await createIssue(token, submission)
			this.afterSubmit(submission)
			return { ok: true, message: `Submitted as issue #${number}. It is validated automatically.` }
		} catch (error) {
			return { ok: false, message: `GitHub rejected the request (${error instanceof Error ? error.message : 'error'}). Check your token.` }
		}
	}

	pending(animeId: number): Promise<PendingItem[]> {
		return listPending(this.token(), animeId)
	}

	async react(issue: number, content: '+1' | '-1'): Promise<string> {
		const token = this.token()
		if (!token) return 'Add a GitHub token in Settings to react from this panel.'
		try {
			await addReaction(token, issue, content)
			return 'Reaction sent.'
		} catch (error) {
			return `Could not react (${error instanceof Error ? error.message : 'error'}).`
		}
	}

	private afterSubmit(submission: Submission): void {
		if (submission.type === 'best_player') this.rememberPlayer(submission.anime_id, submission.lang, submission.data.host)
		this.sentBucket.update((log) => ({
			at: [...log.at.filter((time) => Date.now() - time < 86_400_000), Date.now()].slice(-100),
			prints: [...log.prints, fingerprint(submission)].slice(-300)
		}))
	}

	private async fetch(id: number, force: boolean): Promise<void> {
		this.state = 'loading'
		const data = await this.database.load(id, force)
		if (this.loadedId !== id) return
		this.current = data
		this.state = data ? 'ready' : 'missing'
		this.events.emit('data', data)
		this.context.requestUpdate()
	}
}
