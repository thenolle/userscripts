import { getJson, type Logger, type ScriptStorage } from '@nolly/core'
import { DB_URLS } from './repo'
import {
	EPISODE_TYPES,
	WINDOW_KINDS,
	SEGMENT_CATEGORIES,
	type AnimeData,
	type EpisodeType,
	type Lang,
	type PlayerRank,
	type TimeWindow,
	type WindowKind,
	type WindowOverrides,
	type WindowSet,
	type Segment
} from './types/db'
import { isInt, isNum, isOneOf, isRecord } from './validation'

interface CacheEntry {
	readonly fetchedAt: number
	readonly raw: unknown
}

const EMPTY_WINDOWS: WindowSet = { recap: null, intro: null, outro: null }

const expandRanges = (value: unknown, total: number): number[] => {
	if (!Array.isArray(value)) return []
	const out: number[] = []
	for (const item of value as unknown[]) {
		const match = typeof item === 'string' ? /^(\d+)(?:-(\d+))?$/.exec(item) : null
		if (!match) continue
		const a = Number(match[1])
		const b = match[2] === undefined ? a : Number(match[2])
		for (let n = Math.max(1, a); n <= Math.min(b, total); n++) out.push(n)
	}
	return out
}

const parseWindow = (value: unknown): TimeWindow | null => {
	if (!isRecord(value)) return null
	const start = value['start']
	const end = value['end']
	return isNum(start) ? { start, end: isNum(end) ? end : null } : null
}

const parseWindowSet = (value: unknown): WindowSet => {
	const record: Record<string, unknown> = isRecord(value) ? value : {}
	return { recap: parseWindow(record['recap']), intro: parseWindow(record['intro']), outro: parseWindow(record['outro']) }
}

const parsePlayers = (value: unknown): Record<Lang, readonly PlayerRank[]> => {
	const record: Record<string, unknown> = isRecord(value) ? value : {}
	const read = (lang: Lang): PlayerRank[] => {
		const list = record[lang]
		if (!Array.isArray(list)) return []
		const out: PlayerRank[] = []
		for (const item of list as unknown[]) {
			const host = isRecord(item) ? item['host'] : null
			const rank = isRecord(item) ? item['rank'] : null
			const quality = isRecord(item) ? item['quality'] : null
			const note = isRecord(item) ? item['note'] : null
			if (typeof host !== 'string' || !isInt(rank, 1, 99)) continue
			out.push({ host, rank, quality: typeof quality === 'string' ? quality : 'unknown', note: typeof note === 'string' ? note : '' })
		}
		return out.sort((a, b) => a.rank - b.rank)
	}
	return { vf: read('vf'), vostfr: read('vostfr') }
}

const parseSegments = (value: unknown, total: number): Map<string, Segment[]> => {
	const out = new Map<string, Segment[]>()
	if (!isRecord(value)) return out
	for (const [key, list] of Object.entries(value)) {
		if (!(key === '*' || isInt(Number(key), 1, total)) || !Array.isArray(list)) continue
		const segments: Segment[] = []
		for (const item of list as unknown[]) {
			if (!isRecord(item)) continue
			const id = item['id']
			const category = item['category']
			const votes = item['votes']
			const window = parseWindow(item)
			if (typeof id !== 'string' || !isOneOf(SEGMENT_CATEGORIES, category) || !window) continue
			segments.push({ id, category, start: window.start, end: window.end, votes: isNum(votes) ? votes : 0, source: 'community' })
		}
		out.set(key, segments)
	}
	return out
}

export const parseAnime = (raw: unknown): AnimeData | null => {
	if (!isRecord(raw) || raw['schema_version'] !== 1) return null
	const animeId = raw['anime_id']
	const total = raw['episode_count']
	const title = raw['title']
	if (!isInt(animeId, 1, 99_999_999) || !isInt(total, 1, 5_000) || typeof title !== 'string') return null
	const defaultRaw = raw['default_type']
	const defaultType: EpisodeType = isOneOf(EPISODE_TYPES, defaultRaw) ? defaultRaw : 'manga_canon'
	const groups: Record<string, unknown> = isRecord(raw['episode_types']) ? raw['episode_types'] : {}
	const types = new Map<number, EpisodeType>()
	for (const type of ['filler', 'mixed', 'anime_canon'] as const) {
		for (const n of expandRanges(groups[type], total)) types.set(n, type)
	}
	const timestamps: Record<string, unknown> = isRecord(raw['timestamps']) ? raw['timestamps'] : {}
	const episodes: Record<string, unknown> = isRecord(timestamps['episodes']) ? timestamps['episodes'] : {}
	const overrides = new Map<number, WindowOverrides>()
	for (const [key, entry] of Object.entries(episodes)) {
		const episode = Number(key)
		if (!isInt(episode, 1, total) || !isRecord(entry)) continue
		const out: Partial<Record<WindowKind, TimeWindow | null>> = {}
		for (const kind of WINDOW_KINDS) {
			if (kind in entry) out[kind] = parseWindow(entry[kind])
		}
		overrides.set(episode, out)
	}
	return {
		animeId,
		title,
		episodeCount: total,
		updatedAt: typeof raw['updated_at'] === 'string' ? raw['updated_at'] : '',
		defaultType,
		types,
		defaults: parseWindowSet(timestamps['defaults']),
		overrides,
		segments: parseSegments(raw['segments'], total),
		players: parsePlayers(raw['best_players'])
	}
}

export const episodeType = (data: AnimeData | null, episode: number): EpisodeType | null => {
	if (!data || episode < 1 || episode > data.episodeCount) return null
	return data.types.get(episode) ?? data.defaultType
}

export const windowsFor = (data: AnimeData | null, episode: number): WindowSet => {
	const base = data?.defaults ?? EMPTY_WINDOWS
	const override = data?.overrides.get(episode)
	if (!override) return base
	const pick = (kind: WindowKind): TimeWindow | null => (kind in override ? (override[kind] ?? null) : base[kind])
	return { recap: pick('recap'), intro: pick('intro'), outro: pick('outro') }
}

export const nextEpisode = (data: AnimeData | null, from: number, skipFillers: boolean, last: number): number | null => {
	for (let n = from + 1; n <= last; n++) {
		if (!skipFillers || episodeType(data, n) !== 'filler') return n
	}
	return null
}

const indexFile = (index: unknown, animeId: number): string | null => {
	const animes = isRecord(index) ? index['animes'] : null
	if (!isRecord(animes)) return null
	const entry = animes[String(animeId)]
	const file = isRecord(entry) ? entry['file'] : null
	return typeof file === 'string' && /^animes\/\d+\.json$/.test(file) ? file : null
}

export class Database {
	private readonly pending = new Map<string, Promise<unknown>>()

	constructor(
		private readonly storage: ScriptStorage,
		private readonly logger: Logger,
		private readonly ttlMs: () => number
	) {}

	async load(animeId: number, force = false): Promise<AnimeData | null> {
		try {
			const index = await this.fetchCached('db:index', DB_URLS.index, force)
			const file = indexFile(index, animeId)
			if (!file) return null
			return parseAnime(await this.fetchCached(`db:anime:${animeId}`, DB_URLS.anime(file), force))
		} catch (error) {
			this.logger.errorOnce('Community database unavailable.', error)
			return null
		}
	}

	syncedAt(animeId: number): number | null {
		return this.storage.get<CacheEntry | null>(`db:anime:${animeId}`, null)?.fetchedAt ?? null
	}

	private fetchCached(key: string, url: string, force: boolean): Promise<unknown> {
		const cached = this.storage.get<CacheEntry | null>(key, null)
		if (cached !== null && !force && Date.now() - cached.fetchedAt < this.ttlMs()) return Promise.resolve(cached.raw)
		const running = this.pending.get(key)
		if (running) return running
		const task = (async (): Promise<unknown> => {
			try {
				const raw = await getJson<unknown>(force ? `${url}?t=${Date.now()}` : url)
				this.storage.set<CacheEntry>(key, { fetchedAt: Date.now(), raw })
				return raw
			} catch (error) {
				if (cached === null) throw error
				this.logger.warning(`Could not refresh ${key}; using the cached copy.`, error)
				return cached.raw
			} finally {
				this.pending.delete(key)
			}
		})()
		this.pending.set(key, task)
		return task
	}
}
