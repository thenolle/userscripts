import { EPISODE_TYPES, LANGS, QUALITIES, SUBMISSION_TYPES, WINDOW_KINDS, SEGMENT_CATEGORIES, SEGMENT_LIMITS } from './types/db'

export const HOST_RE = /^[a-z0-9][a-z0-9._-]{1,39}$/
export const SEGMENT_ID_RE = /^[a-z0-9-]{4,40}$/
export const MAX_SECONDS = 21_600

const SUBMISSION_KEYS: readonly string[] = [
	'schema_version',
	'type',
	'anime_id',
	'title',
	'episode',
	'lang',
	'source_url',
	'slug',
	'episode_count',
	'data'
]

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export const isInt = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

export const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value)

const checkRanges = (list: unknown, total: number, label: string, errs: string[]): Set<number> => {
	const seen = new Set<number>()
	if (!Array.isArray(list)) {
		errs.push(`${label}: must be an array of "n" or "a-b" strings.`)
		return seen
	}
	for (const item of list as unknown[]) {
		const match = typeof item === 'string' ? /^(\d+)(?:-(\d+))?$/.exec(item) : null
		if (!match) {
			errs.push(`${label}: invalid range entry.`)
			continue
		}
		const a = Number(match[1])
		const b = match[2] === undefined ? a : Number(match[2])
		if (a < 1 || b < a || b > total) {
			errs.push(`${label}: range "${String(item)}" is outside 1-${total} or reversed.`)
			continue
		}
		for (let n = a; n <= b; n++) {
			if (seen.has(n)) errs.push(`${label}: episode ${n} is listed twice.`)
			seen.add(n)
		}
	}
	return seen
}

const checkDbWindow = (value: unknown, label: string, errs: string[]): void => {
	if (value === null) return
	const start = isRecord(value) ? value['start'] : undefined
	const end = isRecord(value) ? value['end'] : undefined
	if (!isNum(start) || !(end === null || isNum(end))) {
		errs.push(`${label}: must be { start, end } with numbers (end may be null).`)
		return
	}
	if (Math.abs(start) > MAX_SECONDS || (end !== null && (end < 0 || end > MAX_SECONDS))) {
		errs.push(`${label}: value out of range.`)
		return
	}
	if (start >= 0 && end !== null && end <= start) errs.push(`${label}: end must be greater than start.`)
	if (start < 0 && end !== null) errs.push(`${label}: a negative start (from end) requires end to be null.`)
}

const checkSegments = (value: unknown, total: number, label: string, errs: string[]): void => {
	if (!isRecord(value)) {
		errs.push(`${label}: segments must be an object.`)
		return
	}
	const ids = new Set<string>()
	for (const [key, list] of Object.entries(value)) {
		if (!(key === '*' || isInt(Number(key), 1, total)) || !Array.isArray(list)) {
			errs.push(`${label}: segments key "${key}" must be "*" or an episode, with an array value.`)
			continue
		}
		for (const item of list as unknown[]) {
			const id = isRecord(item) ? item['id'] : null
			const category = isRecord(item) ? item['category'] : null
			if (typeof id !== 'string' || !SEGMENT_ID_RE.test(id) || !isOneOf(SEGMENT_CATEGORIES, category)) {
				errs.push(`${label}: segments.${key} has an entry with an invalid id or category.`)
				continue
			}
			if (ids.has(id)) errs.push(`${label}: segment id "${id}" is used twice.`)
			ids.add(id)
			checkDbWindow(item, `${label} segments.${key}.${id}`, errs)
			const votes = isRecord(item) ? item['votes'] : undefined
			if (votes !== undefined && !isInt(votes, -100, 100_000)) errs.push(`${label}: segment "${id}" has invalid votes.`)
			const duration = isRecord(item) ? item['duration'] : undefined
			if (duration !== undefined && !(isNum(duration) && duration >= 30 && duration <= MAX_SECONDS)) errs.push(`${label}: segment "${id}" has an invalid duration.`)
		}
	}
}

export const validateAnimeDoc = (doc: unknown, fileName: string): string[] => {
	const errs: string[] = []
	const label = fileName.split('/').pop() ?? fileName
	if (!isRecord(doc)) return [`${label}: must be an object.`]
	if (doc['schema_version'] !== 1) errs.push(`${label}: schema_version must be 1.`)
	const animeId = doc['anime_id']
	if (!isInt(animeId, 1, 99_999_999) || `${animeId}.json` !== label) errs.push(`${label}: anime_id must match the file name.`)
	if (typeof doc['title'] !== 'string' || !doc['title'].trim()) errs.push(`${label}: title is required.`)
	const total = doc['episode_count']
	if (!isInt(total, 1, 5_000)) {
		errs.push(`${label}: episode_count must be an integer 1-5000.`)
		return errs
	}
	if (!isOneOf(EPISODE_TYPES, doc['default_type'])) errs.push(`${label}: default_type is invalid.`)
	const types: Record<string, unknown> = isRecord(doc['episode_types']) ? doc['episode_types'] : {}
	if (!isRecord(doc['episode_types'])) errs.push(`${label}: episode_types is required.`)
	const all = new Set<number>()
	for (const key of ['filler', 'mixed', 'anime_canon']) {
		for (const n of checkRanges(types[key] ?? [], total, `${label} episode_types.${key}`, errs)) {
			if (all.has(n)) errs.push(`${label}: episode ${n} appears in more than one category.`)
			all.add(n)
		}
	}
	const timestamps = doc['timestamps']
	const defaults = isRecord(timestamps) ? timestamps['defaults'] : null
	const episodes = isRecord(timestamps) ? timestamps['episodes'] : null
	if (!isRecord(defaults) || !isRecord(episodes)) {
		errs.push(`${label}: timestamps.defaults and timestamps.episodes are required.`)
	} else {
		for (const kind of WINDOW_KINDS) {
			if (kind in defaults) checkDbWindow(defaults[kind], `${label} defaults.${kind}`, errs)
		}
		for (const [episode, entry] of Object.entries(episodes)) {
			if (!/^\d+$/.test(episode) || !isInt(Number(episode), 1, total)) {
				errs.push(`${label}: timestamps.episodes key "${episode}" is not a valid episode.`)
				continue
			}
			if (!isRecord(entry)) {
				errs.push(`${label}: timestamps.episodes.${episode} must be an object.`)
				continue
			}
			for (const kind of WINDOW_KINDS) {
				if (kind in entry) checkDbWindow(entry[kind], `${label} episodes.${episode}.${kind}`, errs)
			}
		}
	}
	if (doc['segments'] !== undefined) checkSegments(doc['segments'], total, label, errs)
	const players = doc['best_players']
	if (!isRecord(players)) {
		errs.push(`${label}: best_players is required.`)
		return errs
	}
	for (const lang of LANGS) {
		const list = players[lang]
		if (!Array.isArray(list)) {
			errs.push(`${label}: best_players.${lang} must be an array.`)
			continue
		}
		const ranks = new Set<number>()
		for (const entry of list as unknown[]) {
			const host = isRecord(entry) ? entry['host'] : null
			const rank = isRecord(entry) ? entry['rank'] : null
			const quality = isRecord(entry) ? entry['quality'] : null
			const note = isRecord(entry) ? entry['note'] : undefined
			if (typeof host !== 'string' || !HOST_RE.test(host) || !isInt(rank, 1, 99) || !isOneOf(QUALITIES, quality)) {
				errs.push(`${label}: best_players.${lang} has an invalid entry.`)
				continue
			}
			if (note !== undefined && (typeof note !== 'string' || note.length > 120)) errs.push(`${label}: note must be a string of at most 120 characters.`)
			if (ranks.has(rank)) errs.push(`${label}: best_players.${lang} repeats rank ${rank}.`)
			ranks.add(rank)
		}
	}
	return errs
}

export const validateIndexDoc = (doc: unknown): string[] => {
	const errs: string[] = []
	if (!isRecord(doc)) return ['index.json: must be an object.']
	if (doc['schema_version'] !== 1) errs.push('index.json: schema_version must be 1.')
	const animes = doc['animes']
	if (!isRecord(animes)) return [...errs, 'index.json: animes must be an object.']
	for (const [id, entry] of Object.entries(animes)) {
		const title = isRecord(entry) ? entry['title'] : null
		const count = isRecord(entry) ? entry['episode_count'] : null
		const file = isRecord(entry) ? entry['file'] : null
		if (!/^\d+$/.test(id) || typeof title !== 'string' || !isInt(count, 1, 5_000) || file !== `animes/${id}.json`) {
			errs.push(`index.json: entry "${id}" is invalid (file must be animes/${id}.json).`)
		}
	}
	return errs
}

const checkSubmissionWindow = (value: unknown, label: string, errs: string[]): void => {
	const start = isRecord(value) ? value['start'] : null
	const end = isRecord(value) ? value['end'] : null
	if (!isNum(start) || !isNum(end) || start < 0 || end <= start || end > MAX_SECONDS) {
		errs.push(`data.${label}: needs numbers with 0 <= start < end <= ${MAX_SECONDS}.`)
	}
}

export const validateSubmission = (payload: unknown, knownEpisodeCount: number | null): string[] => {
	const errs: string[] = []
	if (!isRecord(payload)) return ['Payload must be a JSON object.']
	for (const key of Object.keys(payload)) {
		if (!SUBMISSION_KEYS.includes(key)) errs.push(`Unknown top-level field "${key}".`)
	}
	if (payload['schema_version'] !== 1) errs.push('schema_version must be 1.')
	const type = payload['type']
	if (!isOneOf(SUBMISSION_TYPES, type)) errs.push(`type must be one of: ${SUBMISSION_TYPES.join(', ')}.`)
	if (!isInt(payload['anime_id'], 1, 99_999_999)) errs.push('anime_id must be a positive integer.')
	const title = payload['title']
	if (typeof title !== 'string' || !title.trim() || title.length > 120) errs.push('title is required (max 120 characters).')
	const episode = payload['episode']
	if (!isInt(episode, 1, 5_000)) errs.push('episode must be an integer 1-5000.')
	const source = payload['source_url']
	if (source !== undefined && (typeof source !== 'string' || !/^https:\/\/franime\.fr\/\S*$/.test(source) || source.length > 300)) {
		errs.push('source_url must be an https://franime.fr/ URL.')
	}
	const declared = payload['episode_count']
	if (declared !== undefined && !isInt(declared, 1, 5_000)) errs.push('episode_count must be an integer 1-5000.')
	const slug = payload['slug']
	if (slug !== undefined && (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9._~-]{0,99}$/.test(slug))) errs.push('slug is invalid.')
	const limit = Math.max(knownEpisodeCount ?? 0, isInt(declared, 1, 5_000) ? declared : 0)
	if (limit > 0 && isInt(episode, 1, 5_000) && episode > limit) errs.push(`episode ${episode} exceeds the episode count (${limit}); send episode_count to declare a longer series.`)
	const data = payload['data']
	if (!isRecord(data)) return [...errs, 'data must be an object.']
	if (type === 'timestamps') {
		const keys = Object.keys(data)
		if (!keys.length) errs.push('data must contain at least one of recap, intro, outro.')
		for (const key of keys) {
			if (!isOneOf(WINDOW_KINDS, key)) errs.push(`data.${key} is not a valid timestamp window.`)
			else checkSubmissionWindow(data[key], key, errs)
		}
	} else if (type === 'filler') {
		if (!isOneOf(EPISODE_TYPES, data['type'])) errs.push(`data.type must be one of: ${EPISODE_TYPES.join(', ')}.`)
	} else if (type === 'best_player') {
		if (!isOneOf(LANGS, payload['lang'])) errs.push('lang must be "vf" or "vostfr" for best_player.')
		const host = data['host']
		if (typeof host !== 'string' || !HOST_RE.test(host)) errs.push('data.host must be a lowercase host id (letters, digits, . _ -).')
		if (!isOneOf(QUALITIES, data['quality'])) errs.push(`data.quality must be one of: ${QUALITIES.join(', ')}.`)
		const note = data['note']
		if (note !== undefined && (typeof note !== 'string' || note.length > 120)) errs.push('data.note must be at most 120 characters.')
	} else if (type === 'segment') {
		const id = data['id']
		if (typeof id !== 'string' || !SEGMENT_ID_RE.test(id)) errs.push('data.id must be 4-40 lowercase letters, digits or dashes.')
		if (!isOneOf(SEGMENT_CATEGORIES, data['category'])) errs.push(`data.category must be one of: ${SEGMENT_CATEGORIES.join(', ')}.`)
		checkSubmissionWindow(data, 'segment', errs)
		const duration = data['duration']
		if (duration !== undefined && !(isNum(duration) && duration >= 30 && duration <= MAX_SECONDS)) errs.push('data.duration must be between 30 and 21600 seconds.')
		const category = data['category']
		const start = data['start']
		const end = data['end']
		if (isOneOf(SEGMENT_CATEGORIES, category) && isNum(start) && isNum(end)) {
			const limits = SEGMENT_LIMITS[category]
			if (end - start < limits.min || end - start > limits.max) errs.push(`A ${category} segment must last between ${limits.min} and ${limits.max} seconds.`)
		}
	} else if (type === 'segment_vote') {
		const id = data['segment_id']
		if (typeof id !== 'string' || !SEGMENT_ID_RE.test(id)) errs.push('data.segment_id is invalid.')
		if (data['vote'] !== 1 && data['vote'] !== -1) errs.push('data.vote must be 1 or -1.')
		const reason = data['reason']
		if (reason !== undefined && (typeof reason !== 'string' || reason.length > 120)) errs.push('data.reason must be at most 120 characters.')
	}
	return errs
}

export const validateNewAnime = (payload: unknown): string[] => {
	if (!isRecord(payload)) return ['Payload must be a JSON object.']
	const errs: string[] = []
	if (!isInt(payload['episode_count'], 1, 5_000)) errs.push('A new anime needs episode_count.')
	if (typeof payload['slug'] !== 'string') errs.push('A new anime needs slug.')
	const source = payload['source_url']
	if (typeof source !== 'string' || !source.includes(`anime_id=${String(payload['anime_id'])}`)) errs.push('A new anime needs a source_url that contains its anime_id.')
	return errs
}

export const fingerprint = (payload: unknown): string => {
	if (!isRecord(payload) || !isRecord(payload['data'])) return ''
	const data = payload['data']
	const core = [payload['type'], payload['anime_id'], payload['episode'], payload['lang'] ?? null]
	switch (payload['type']) {
		case 'segment':
			return [...core, data['category'], Math.round(Number(data['start'])), Math.round(Number(data['end']))].join('|')
		case 'segment_vote':
			return [...core, data['segment_id'], data['vote']].join('|')
		case 'filler':
			return [...core, data['type']].join('|')
		case 'best_player':
			return [...core, data['host']].join('|')
		default:
			return JSON.stringify([...core, data])
	}
}
