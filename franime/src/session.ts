import { Emitter, type Bucket, type ScriptContext } from '@nolly/core'
import { Bridge } from './bridge'
import { openIssue } from './contribution'
import { Database, nextEpisode } from './database'
import { navigateToEpisode } from './navigation'
import { lastSelectEpisode, readPage, type PageState } from './page'
import { collectSegments } from './segments'
import { DEFAULT_PREFS, DEFAULT_SETTINGS, type PlayerPrefs, type Settings } from './settings'
import type { AnimeData, Lang, Submission, Segment } from './types/db'
import { addReaction, createIssue, listPending, type PendingItem } from './github'
import { validateNewAnime, validateSubmission } from './validation'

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
	private readonly prefsBucket: Bucket<PlayerPrefs>
	private readonly localBucket: Bucket<Record<string, Segment[]>>
	private readonly hiddenBucket: Bucket<string[]>
	private loadedId: number | null = null
	private current: AnimeData | null = null
	private state: DataStatus = 'idle'
	private lastNavAt = 0

	constructor(private readonly context: ScriptContext) {
		this.settingsBucket = context.storage.bucket<Partial<Settings>>('settings', {})
		this.prefsBucket = context.storage.bucket<PlayerPrefs>('player-prefs', DEFAULT_PREFS)
		this.localBucket = context.storage.bucket<Record<string, Segment[]>>('local-segments', {})
		this.hiddenBucket = context.storage.bucket<string[]>('hidden-segments', [])
		this.database = new Database(context.storage, context.logger, () => this.settings().ttlHours * 3_600_000)
		this.bridge = new Bridge(context.logger, (skipFillers) => { this.goNext(skipFillers) }, (id) => this.hideSegment(id))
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

	prefs(): PlayerPrefs {
		return this.prefsBucket.get()
	}

	rememberPlayer(lang: Lang, host: string): void {
		this.prefsBucket.update((current) => (lang === 'vf' ? { ...current, vf: pushFront(current.vf, host) } : { ...current, vostfr: pushFront(current.vostfr, host) }))
	}

	data(): AnimeData | null {
		return this.current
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
		const last = this.current?.episodeCount ?? lastSelectEpisode() ?? episode
		return nextEpisode(this.current, episode, skipFillers, last)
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

	async submit(submission: Submission): Promise<SubmitResult> {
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
		if (submission.type === 'best_player') this.rememberPlayer(submission.lang, submission.data.host)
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
