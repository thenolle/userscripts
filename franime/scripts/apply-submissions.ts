import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isRecord, validateAnimeDoc, validateNewAnime, validateSubmission } from '../src/validation'
import { SEGMENT_CATEGORIES } from '../src/types/db'
import { POLICY } from './policy'
import { join } from 'node:path'

type Json = Record<string, unknown>

interface Ledger {
	submitters: Record<string, string>
	base: Record<string, number>
	segmentVotes: Record<string, Record<string, number>>
	playerVotes: Record<string, Record<string, Record<string, string>>>
}

interface Candidate {
	readonly number: number
	readonly body: string
	readonly author: string
	readonly labels: readonly string[]
}

interface Eligible {
	readonly issue: Candidate
	readonly payload: Json
	readonly state: State
	readonly score: number
	readonly approved: boolean
	readonly grows: boolean
	readonly declared: unknown
	readonly needsApproval: boolean
	readonly slot: string | null
}

interface State {
	readonly isNew: boolean
	doc: Json
	ledger: Ledger
	readonly file: string
	readonly path: string
	readonly ledgerPath: string
	dirty: boolean
}

const DB_DIR = 'franime/db'
const CONTENT_TYPES = ['segment', 'filler', 'timestamps']
const today = new Date().toISOString().slice(0, 10)

const gh = (args: string[]): string => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const obj = (parent: Json, key: string): Json => {
	const existing = parent[key]
	if (isRecord(existing)) return existing
	const created: Json = {}
	parent[key] = created
	return created
}

const arr = (parent: Json, key: string): unknown[] => {
	const existing = parent[key]
	if (Array.isArray(existing)) return existing as unknown[]
	const created: unknown[] = []
	parent[key] = created
	return created
}

const expand = (list: unknown): number[] => {
	const out: number[] = []
	for (const item of Array.isArray(list) ? (list as unknown[]) : []) {
		const match = typeof item === 'string' ? /^(\d+)(?:-(\d+))?$/.exec(item) : null
		if (!match) continue
		const a = Number(match[1])
		const b = match[2] === undefined ? a : Number(match[2])
		for (let n = a; n <= b; n++) out.push(n)
	}
	return out
}

const compress = (numbers: readonly number[]): string[] => {
	const sorted = [...new Set(numbers)].sort((a, b) => a - b)
	const out: string[] = []
	for (let i = 0; i < sorted.length;) {
		let j = i
		while (j + 1 < sorted.length && (sorted[j + 1] ?? 0) === (sorted[j] ?? 0) + 1) j++
		out.push(i === j ? String(sorted[i]) : `${sorted[i]}-${sorted[j]}`)
		i = j + 1
	}
	return out
}

const candidates = (): Candidate[] => {
	const raw = gh(['issue', 'list', '--state', 'open', '--label', 'anime-data', '--label', 'data-valid', '--limit', '200', '--json', 'number,body,author,labels'])
	const list = JSON.parse(raw) as { number: number; body: string; author: { login: string }; labels: { name: string }[] }[]
	return list.map((issue) => ({ number: issue.number, body: issue.body, author: issue.author.login, labels: issue.labels.map((label) => label.name) })).sort((a, b) => a.number - b.number)
}

const ages = new Map<string, boolean>()

const oldEnough = (login: string): boolean => {
	const known = ages.get(login)
	if (known !== undefined) return known
	let ok = false
	try {
		ok = (Date.now() - Date.parse(gh(['api', `users/${login}`, '--jq', '.created_at']).trim())) / 86_400_000 >= POLICY.minVoterDays
	} catch {
		ok = false
	}
	ages.set(login, ok)
	return ok
}

const netApprovals = (number: number, author: string): number => {
	const out = gh(['api', '--paginate', `repos/{owner}/{repo}/issues/${number}/reactions`, '--jq', '.[] | [.user.login, .content] | @tsv'])
	const byUser = new Map<string, string>()
	for (const line of out.split('\n')) {
		const [login, content] = line.split('\t')
		if (login && content && login !== author && oldEnough(login)) byUser.set(login, content)
	}
	let score = 0
	for (const content of byUser.values()) score += content === '+1' ? 1 : content === '-1' ? -1 : 0
	return score
}

const payloadOf = (body: string): unknown => {
	const match = /###\s*Submission payload\s*```(?:json)?\s*([\s\S]*?)```/i.exec(body)
	try {
		return match ? (JSON.parse(match[1] ?? '') as unknown) : null
	} catch {
		return null
	}
}

const emptyLedger = (): Ledger => ({ submitters: {}, base: {}, segmentVotes: {}, playerVotes: {} })

const loadState = (animeId: number, states: Map<number, State>): State | null => {
	const cached = states.get(animeId)
	if (cached) return cached
	const file = `animes/${animeId}.json`
	const path = join(DB_DIR, file)
	if (!existsSync(path)) return null
	const ledgerPath = join(DB_DIR, 'ledger', `${animeId}.json`)
	const ledger = existsSync(ledgerPath) ? ({ ...emptyLedger(), ...(JSON.parse(readFileSync(ledgerPath, 'utf8')) as Partial<Ledger>) } as Ledger) : emptyLedger()
	const state: State = { doc: JSON.parse(readFileSync(path, 'utf8')) as Json, ledger, file, path, ledgerPath, dirty: false, isNew: false }
	states.set(animeId, state)
	return state
}

const createState = (animeId: number, payload: Json, states: Map<number, State>): State | null => {
	if (!Number.isInteger(animeId) || validateNewAnime(payload).length) return null
	const doc: Json = {
		schema_version: 1,
		anime_id: animeId,
		title: String(payload['title']).slice(0, 120),
		slug: payload['slug'],
		episode_count: payload['episode_count'],
		updated_at: today,
		default_type: 'manga_canon',
		episode_types: { filler: [], mixed: [], anime_canon: [] },
		segments: {},
		timestamps: { defaults: {}, episodes: {} },
		best_players: { vf: [], vostfr: [] }
	}
	const state: State = {
		doc,
		ledger: emptyLedger(),
		file: `animes/${animeId}.json`,
		path: join(DB_DIR, 'animes', `${animeId}.json`),
		ledgerPath: join(DB_DIR, 'ledger', `${animeId}.json`),
		dirty: false,
		isNew: true
	}
	states.set(animeId, state)
	return state
}

const allSegments = (doc: Json): Json[] => {
	const segments = isRecord(doc['segments']) ? doc['segments'] : {}
	return Object.values(segments).flatMap((list) => (Array.isArray(list) ? (list as unknown[]).filter(isRecord) : []))
}

const addSegment = (doc: Json, ledger: Ledger, episode: number, segment: { id: string; category: string; start: number; end: number; duration?: number }, votes: number, author: string, force: boolean): string | null => {
	if (allSegments(doc).some((entry) => entry['id'] === segment.id)) return 'a segment with this id already exists'
	const current = arr(obj(doc, 'segments'), String(episode))
	const incumbent = current.findIndex((entry) => isRecord(entry) && entry['category'] === segment.category && !String(entry['id']).startsWith('auto-'))
	if (incumbent >= 0) {
		const existing = current[incumbent] as Json
		if (!force && votes <= Number(existing['votes'] ?? 0)) return 'the current segment has more votes'
		current.splice(incumbent, 1)
	}
	const list = arr(obj(doc, 'segments'), String(episode))
	list.push({ id: segment.id, category: segment.category, start: segment.start, end: segment.end, votes, ...(segment.duration ? { duration: segment.duration } : {}) })
	list.sort((a, b) => Number((a as Json)['start']) - Number((b as Json)['start']))
	ledger.submitters[segment.id] = author
	ledger.base[segment.id] = votes
	return null
}

const applyOne = (doc: Json, ledger: Ledger, payload: Json, number: number, author: string, score: number, force: boolean): string | null => {
	const data = payload['data'] as Json
	const episode = payload['episode'] as number
	switch (payload['type']) {
		case 'segment': {
			const duration = Number(data['duration'])
			return addSegment(doc, ledger, episode, { id: String(data['id']), category: String(data['category']), start: Number(data['start']), end: Number(data['end']), ...(Number.isFinite(duration) ? { duration } : {}) }, Math.max(1, score), author, force)
		}
		case 'timestamps': {
			for (const kind of Object.keys(data)) {
				const window = data[kind] as Json
				const error = addSegment(doc, ledger, episode, { id: `ts-${episode}-${kind}-${number}`, category: kind, start: Number(window['start']), end: Number(window['end']) }, Math.max(1, score), author, force)
				if (error) return error
			}
			return null
		}
		case 'segment_vote': {
			const id = String(data['segment_id'])
			const target = allSegments(doc).find((entry) => entry['id'] === id)
			if (!target) return 'segment not found'
			ledger.base[id] ??= Number(target['votes'] ?? 0)
			const votes = (ledger.segmentVotes[id] ??= {})
			votes[author] = Number(data['vote'])
			target['votes'] = (ledger.base[id] ?? 0) + Object.values(votes).reduce((sum, value) => sum + value, 0)
			return null
		}
		case 'filler': {
			if (doc['default_type'] !== 'manga_canon') return 'default_type is not manga_canon'
			const types = obj(doc, 'episode_types')
			const target = String(data['type'])
			for (const key of ['filler', 'mixed', 'anime_canon']) {
				const kept = expand(types[key]).filter((n) => n !== episode)
				types[key] = compress(key === target ? [...kept, episode] : kept)
			}
			return null
		}
		case 'best_player': {
			const lang = String(payload['lang'])
			const host = String(data['host'])
			const byHost = ((ledger.playerVotes[lang] ??= {})[host] ??= {})
			byHost[author] = String(data['quality'])
			const players = arr(obj(doc, 'best_players'), lang) as Json[]
			const hosts = new Set([...players.map((entry) => String(entry['host'])), ...Object.keys(ledger.playerVotes[lang] ?? {})])
			const entries = [...hosts].map((name) => {
				const existing = players.find((entry) => entry['host'] === name)
				const count = Object.keys((ledger.playerVotes[lang] ?? {})[name] ?? {}).length
				const entry: Json = existing ? { ...existing } : { host: name, quality: name === host ? String(data['quality']) : 'unknown', note: name === host ? String(data['note'] ?? '') : '' }
				return { entry, count, rank: Number(existing?.['rank'] ?? 999) }
			})
			entries.sort((a, b) => b.count - a.count || a.rank - b.rank || String(a.entry['host']).localeCompare(String(b.entry['host'])))
			doc['best_players'] = { ...obj(doc, 'best_players'), [lang]: entries.map((item, index) => ({ ...item.entry, rank: index + 1 })) }
			return null
		}
		default:
			return 'unsupported type'
	}
}

interface Sample {
	readonly start: number
	readonly end: number
	readonly duration: number | null
	readonly votes: number
}

const round1 = (value: number): number => Math.round(value * 10) / 10

const median = (values: readonly number[]): number => {
	const sorted = [...values].sort((a, b) => a - b)
	const middle = Math.floor(sorted.length / 2)
	return sorted.length % 2 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

const reachesEnd = (sample: Sample): boolean => sample.duration !== null && sample.end >= sample.duration - 1.5

const deriveDefaults = (doc: Json): void => {
	const segments = obj(doc, 'segments')
	const star = (arr(segments, '*') as Json[]).filter((entry) => !String(entry['id']).startsWith('auto-'))
	for (const category of SEGMENT_CATEGORIES) {
		const byEpisode = new Map<string, Sample>()
		for (const [episode, list] of Object.entries(segments)) {
			if (episode === '*' || !Array.isArray(list)) continue
			for (const entry of list as Json[]) {
				const votes = Number(entry['votes'] ?? 0)
				const end = entry['end']
				if (entry['category'] !== category || votes <= -2 || typeof end !== 'number' || Number(entry['start']) < 0) continue
				const known = byEpisode.get(episode)
				if (known && known.votes >= votes) continue
				byEpisode.set(episode, { start: Number(entry['start']), end, duration: typeof entry['duration'] === 'number' ? entry['duration'] : null, votes })
			}
		}
		const samples = [...byEpisode.values()]
		if (samples.length < POLICY.minEpisodes) continue
		const tail = samples.filter(reachesEnd)
		const fromEnd = tail.length * 2 > samples.length
		const used = (fromEnd ? tail : samples.filter((sample) => !reachesEnd(sample))).map((sample) => ({ start: fromEnd ? sample.start - (sample.duration ?? 0) : sample.start, end: sample.end }))
		if (used.length < POLICY.minEpisodes) continue
		const mStart = median(used.map((entry) => entry.start))
		const mEnd = median(used.map((entry) => entry.end))
		const supporting = used.filter((entry) => Math.abs(entry.start - mStart) <= POLICY.spreadSeconds && (fromEnd || Math.abs(entry.end - mEnd) <= POLICY.spreadSeconds))
		if (supporting.length < POLICY.minEpisodes) continue
		star.push({
			id: `auto-${category.replace(/_/g, '-')}`,
			category,
			start: round1(median(supporting.map((entry) => entry.start))),
			end: fromEnd ? null : round1(median(supporting.map((entry) => entry.end))),
			votes: supporting.length,
			derived: true
		})
	}
	segments['*'] = star
}

const run = (): void => {
	const index = JSON.parse(readFileSync(join(DB_DIR, 'index.json'), 'utf8')) as Json
	const states = new Map<number, State>()
	const results: { number: number; status: 'applied' | 'superseded'; message: string }[] = []
	const eligible: Eligible[] = []
	for (const issue of candidates()) {
		const approved = issue.labels.includes('data-approved')
		if (issue.labels.includes('data-rejected') || (issue.labels.includes('data-edited') && !approved)) continue
		const payload = payloadOf(issue.body)
		if (!isRecord(payload) || !isRecord(payload['data'])) continue
		const animeId = Number(payload['anime_id'])
		const state = loadState(animeId, states) ?? createState(animeId, payload, states)
		if (!state) continue
		const count = typeof state.doc['episode_count'] === 'number' ? state.doc['episode_count'] : null
		if (validateSubmission(payload, count).length) continue
		const declared = payload['episode_count']
		const grows = typeof declared === 'number' && count !== null && declared > count && declared <= count + 50
		const isContent = CONTENT_TYPES.includes(String(payload['type']))
		const needsApproval = isContent || state.isNew || grows
		const score = needsApproval ? netApprovals(issue.number, issue.author) : 0
		if (needsApproval && !approved && score < POLICY.approvals) continue
		const data = payload['data'] as Json
		const slot = payload['type'] === 'segment' ? `${animeId}|${String(payload['episode'])}|${String(data['category'])}` : payload['type'] === 'filler' ? `${animeId}|${String(payload['episode'])}|filler` : null
		eligible.push({ issue, payload, state, score, approved, grows, declared, needsApproval, slot })
	}
	eligible.sort((a, b) => b.score - a.score || a.issue.number - b.issue.number)
	const won = new Set<string>()
	for (const item of eligible) {
		const { issue, payload, state, score, approved, grows, declared, needsApproval, slot } = item
		if (slot && won.has(slot)) {
			results.push({ number: issue.number, status: 'superseded', message: 'Another submission for the same segment received more approvals and was applied.' })
			continue
		}
		const draft = structuredClone(state.doc)
		const ledger = structuredClone(state.ledger)
		const error = applyOne(draft, ledger, payload, issue.number, issue.author, score, approved)
		if (error) {
			console.log(`Skipping #${issue.number}: ${error}.`)
			continue
		}
		if (grows && typeof declared === 'number') draft['episode_count'] = declared
		draft['updated_at'] = today
		const problems = validateAnimeDoc(draft, state.file)
		if (problems.length) {
			console.log(`Skipping #${issue.number}: ${problems.join(' ')}`)
			continue
		}
		state.doc = draft
		state.ledger = ledger
		state.dirty = true
		if (slot) won.add(slot)
		const message = state.isNew
			? `Approved with a net score of ${score}. The anime entry was created and the submission applied.`
			: needsApproval
				? `Approved with a net score of ${score} and applied to the database.`
				: 'Vote counted and applied to the database.'
		results.push({ number: issue.number, status: 'applied', message })
	}
	for (const [animeId, state] of states) {
		if (!state.dirty) continue
		const derived = structuredClone(state.doc)
		deriveDefaults(derived)
		if (!validateAnimeDoc(derived, state.file).length) state.doc = derived
		writeFileSync(state.path, `${JSON.stringify(state.doc, null, 2)}\n`)
		mkdirSync(join(DB_DIR, 'ledger'), { recursive: true })
		writeFileSync(state.ledgerPath, `${JSON.stringify(state.ledger, null, 2)}\n`)
		const animes = obj(index, 'animes')
		const previous = animes[String(animeId)]
		animes[String(animeId)] = {
			...(isRecord(previous) ? previous : {}),
			title: state.doc['title'],
			file: state.file,
			episode_count: state.doc['episode_count'],
			...(typeof state.doc['slug'] === 'string' ? { slug: state.doc['slug'] } : {})
		}
		index['updated_at'] = today
	}
	if (results.length) writeFileSync(join(DB_DIR, 'index.json'), `${JSON.stringify(index, null, 2)}\n`)
	writeFileSync('applied.json', JSON.stringify(results))
	writeFileSync('applied.md', `Applies ${results.length} community submission(s): ${results.map((entry) => `#${entry.number}`).join(', ')}.\n`)
	if (process.env['GITHUB_OUTPUT']) appendFileSync(process.env['GITHUB_OUTPUT'], `count=${results.length}\n`)
	console.log(`Processed ${results.length} submission(s).`)
}

run()
