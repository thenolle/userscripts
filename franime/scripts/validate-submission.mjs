import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const DB_DIR = 'franime/db'
const LANGS = ['vf', 'vostfr']
const QUALITIES = ['1080p', '720p', '480p', '360p', 'unknown']
const FILLER_TYPES = ['filler', 'mixed', 'anime_canon', 'manga_canon']
const SUB_TYPES = ['timestamps', 'filler', 'best_player']
const WINDOWS = ['recap', 'intro', 'outro']
const HOST_RE = /^[a-z0-9][a-z0-9._-]{1,39}$/
const MAX_SECONDS = 21600
const SUB_KEYS = ['schema_version', 'type', 'anime_id', 'title', 'episode', 'lang', 'source_url', 'data']

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

const readJson = (path, errs) => {
	try {
		return JSON.parse(readFileSync(path, 'utf8'))
	} catch (error) {
		errs.push(`${path}: cannot read JSON (${error.message})`)
		return null
	}
}

const parseRanges = (list, total, label, errs) => {
	const seen = new Set()
	if (!Array.isArray(list)) {
		errs.push(`${label}: must be an array of "n" or "a-b" strings.`)
		return seen
	}
	for (const item of list) {
		const m = typeof item === 'string' ? item.match(/^(\d+)(?:-(\d+))?$/) : null
		if (!m) {
			errs.push(`${label}: invalid range entry.`)
			continue
		}
		const a = Number(m[1])
		const b = m[2] === undefined ? a : Number(m[2])
		if (a < 1 || b < a || b > total) {
			errs.push(`${label}: range "${item}" is outside 1-${total} or reversed.`)
			continue
		}
		for (let n = a; n <= b; n++) {
			if (seen.has(n)) errs.push(`${label}: episode ${n} is listed twice.`)
			seen.add(n)
		}
	}
	return seen
}

const checkDbWindow = (w, label, errs, nullable) => {
	if (w === null && nullable) return
	if (!isObj(w) || !isNum(w.start) || !(w.end === null || isNum(w.end))) {
		errs.push(`${label}: must be { start, end } with numbers (end may be null).`)
		return
	}
	if (Math.abs(w.start) > MAX_SECONDS || (w.end !== null && (w.end < 0 || w.end > MAX_SECONDS))) {
		errs.push(`${label}: value out of range.`)
		return
	}
	if (w.start >= 0 && w.end !== null && w.end <= w.start) errs.push(`${label}: end must be greater than start.`)
	if (w.start < 0 && w.end !== null) errs.push(`${label}: a negative start (from end) requires end to be null.`)
}

const validateAnimeFile = (doc, file, errs) => {
	const label = basename(file)
	if (!isObj(doc)) return errs.push(`${label}: must be an object.`)
	if (doc.schema_version !== 1) errs.push(`${label}: schema_version must be 1.`)
	if (!isInt(doc.anime_id, 1, 99999999) || `${doc.anime_id}.json` !== label) errs.push(`${label}: anime_id must match the file name.`)
	if (typeof doc.title !== 'string' || !doc.title.trim()) errs.push(`${label}: title is required.`)
	if (!isInt(doc.episode_count, 1, 5000)) return errs.push(`${label}: episode_count must be an integer 1-5000.`)
	if (!FILLER_TYPES.includes(doc.default_type)) errs.push(`${label}: default_type is invalid.`)
	const total = doc.episode_count
	const types = isObj(doc.episode_types) ? doc.episode_types : {}
	if (!isObj(doc.episode_types)) errs.push(`${label}: episode_types is required.`)
	const all = new Set()
	for (const key of ['filler', 'mixed', 'anime_canon']) {
		for (const n of parseRanges(types[key] ?? [], total, `${label} episode_types.${key}`, errs)) {
			if (all.has(n)) errs.push(`${label}: episode ${n} appears in more than one category.`)
			all.add(n)
		}
	}
	const ts = doc.timestamps
	if (!isObj(ts) || !isObj(ts.defaults) || !isObj(ts.episodes)) {
		errs.push(`${label}: timestamps.defaults and timestamps.episodes are required.`)
	} else {
		for (const w of WINDOWS) {
			if (w in ts.defaults) checkDbWindow(ts.defaults[w], `${label} defaults.${w}`, errs, true)
		}
		for (const [ep, entry] of Object.entries(ts.episodes)) {
			if (!/^\d+$/.test(ep) || !isInt(Number(ep), 1, total)) {
				errs.push(`${label}: timestamps.episodes key "${ep}" is not a valid episode.`)
				continue
			}
			if (!isObj(entry)) {
				errs.push(`${label}: timestamps.episodes.${ep} must be an object.`)
				continue
			}
			for (const w of WINDOWS) {
				if (w in entry) checkDbWindow(entry[w], `${label} episodes.${ep}.${w}`, errs, true)
			}
		}
	}
	const bp = doc.best_players
	if (!isObj(bp)) return errs.push(`${label}: best_players is required.`)
	for (const lang of LANGS) {
		const list = bp[lang]
		if (!Array.isArray(list)) {
			errs.push(`${label}: best_players.${lang} must be an array.`)
			continue
		}
		const ranks = new Set()
		for (const p of list) {
			if (!isObj(p) || typeof p.host !== 'string' || !HOST_RE.test(p.host) || !isInt(p.rank, 1, 99) || !QUALITIES.includes(p.quality)) {
				errs.push(`${label}: best_players.${lang} has an invalid entry.`)
				continue
			}
			if (p.note !== undefined && (typeof p.note !== 'string' || p.note.length > 120)) errs.push(`${label}: note must be a string of at most 120 characters.`)
			if (ranks.has(p.rank)) errs.push(`${label}: best_players.${lang} repeats rank ${p.rank}.`)
			ranks.add(p.rank)
		}
	}
}

const validateIndex = (errs) => {
	const index = readJson(join(DB_DIR, 'index.json'), errs)
	if (!index) return null
	if (index.schema_version !== 1) errs.push('index.json: schema_version must be 1.')
	if (!isObj(index.animes)) {
		errs.push('index.json: animes must be an object.')
		return index
	}
	for (const [id, entry] of Object.entries(index.animes)) {
		if (!/^\d+$/.test(id) || !isObj(entry) || typeof entry.title !== 'string' || !isInt(entry.episode_count, 1, 5000) || entry.file !== `animes/${id}.json`) {
			errs.push(`index.json: entry "${id}" is invalid (file must be animes/${id}.json).`)
			continue
		}
		const path = join(DB_DIR, entry.file)
		if (!existsSync(path)) {
			errs.push(`index.json: ${entry.file} does not exist.`)
			continue
		}
		const doc = readJson(path, errs)
		if (doc) {
			validateAnimeFile(doc, path, errs)
			if (doc.episode_count !== entry.episode_count) errs.push(`index.json: episode_count for ${id} differs from ${entry.file}.`)
		}
	}
	return index
}

const checkSubWindow = (w, label, errs) => {
	if (!isObj(w) || !isNum(w.start) || !isNum(w.end) || w.start < 0 || w.end <= w.start || w.end > MAX_SECONDS) {
		errs.push(`data.${label}: needs numbers with 0 <= start < end <= ${MAX_SECONDS}.`)
	}
}

const validateSubmission = (p, index, errs) => {
	if (!isObj(p)) return errs.push('Payload must be a JSON object.')
	for (const key of Object.keys(p)) if (!SUB_KEYS.includes(key)) errs.push(`Unknown top-level field "${key}".`)
	if (p.schema_version !== 1) errs.push('schema_version must be 1.')
	if (!SUB_TYPES.includes(p.type)) errs.push(`type must be one of: ${SUB_TYPES.join(', ')}.`)
	if (!isInt(p.anime_id, 1, 99999999)) errs.push('anime_id must be a positive integer.')
	if (typeof p.title !== 'string' || !p.title.trim() || p.title.length > 120) errs.push('title is required (max 120 characters).')
	if (!isInt(p.episode, 1, 5000)) errs.push('episode must be an integer 1-5000.')
	if (p.source_url !== undefined && (typeof p.source_url !== 'string' || !/^https:\/\/franime\.fr\/[^\s]*$/.test(p.source_url) || p.source_url.length > 300)) {
		errs.push('source_url must be an https://franime.fr/ URL.')
	}
	const known = index && isObj(index.animes) ? index.animes[String(p.anime_id)] : null
	if (known && isInt(p.episode, 1, 5000) && p.episode > known.episode_count) errs.push(`episode ${p.episode} exceeds the known episode count (${known.episode_count}).`)
	if (!isObj(p.data)) return errs.push('data must be an object.')
	if (p.type === 'timestamps') {
		const keys = Object.keys(p.data)
		if (!keys.length) errs.push('data must contain at least one of recap, intro, outro.')
		for (const key of keys) {
			if (!WINDOWS.includes(key)) errs.push(`data.${key} is not a valid timestamp window.`)
			else checkSubWindow(p.data[key], key, errs)
		}
	} else if (p.type === 'filler') {
		if (!FILLER_TYPES.includes(p.data.type)) errs.push(`data.type must be one of: ${FILLER_TYPES.join(', ')}.`)
	} else if (p.type === 'best_player') {
		if (!LANGS.includes(p.lang)) errs.push('lang must be "vf" or "vostfr" for best_player.')
		if (typeof p.data.host !== 'string' || !HOST_RE.test(p.data.host)) errs.push('data.host must be a lowercase host id (letters, digits, . _ -).')
		if (!QUALITIES.includes(p.data.quality)) errs.push(`data.quality must be one of: ${QUALITIES.join(', ')}.`)
		if (p.data.note !== undefined && (typeof p.data.note !== 'string' || p.data.note.length > 120)) errs.push('data.note must be at most 120 characters.')
	}
}

const setOutput = (key, value) => {
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`)
}

const runDb = () => {
	const errs = []
	validateIndex(errs)
	if (errs.length) {
		console.error(errs.map((e) => `- ${e}`).join('\n'))
		process.exit(1)
	}
	console.log('Database is valid.')
}

const runIssue = () => {
	const errs = []
	const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
	const body = String(event.issue?.body ?? '')
	const match = body.match(/###\s*Submission payload\s*```(?:json)?\s*([\s\S]*?)```/i)
	let payload = null
	if (!match) {
		errs.push('Could not find the "Submission payload" section.')
	} else if (match[1].length > 20000) {
		errs.push('Payload is too large.')
	} else {
		try {
			payload = JSON.parse(match[1])
		} catch (error) {
			errs.push(`Payload is not valid JSON (${error.message}).`)
		}
	}
	if (payload) {
		const index = readJson(join(DB_DIR, 'index.json'), [])
		validateSubmission(payload, index, errs)
	}
	const ok = errs.length === 0
	const lines = ok
		? ['**Validation passed.** This submission matches the schema and is ready for maintainer review.']
		: ['**Validation failed.** Please edit the issue to fix the following:', '', ...errs.map((e) => `- ${e}`)]
	writeFileSync('validation-result.md', `${lines.join('\n')}\n`)
	setOutput('valid', String(ok))
}

const mode = process.argv[2]
if (mode === 'db') runDb()
else if (mode === 'issue') runIssue()
else {
	console.error('Usage: node franime/scripts/validate-submission.mjs <db|issue>')
	process.exit(1)
}
