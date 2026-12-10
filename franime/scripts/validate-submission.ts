import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isRecord, validateAnimeDoc, validateIndexDoc, validateSubmission, validateNewAnime } from '../src/validation'
import { spamProblems } from './spam'
import { POLICY } from './policy'
import { join } from 'node:path'

const DB_DIR = 'franime/db'
const FILE_RE = /^animes\/\d+\.json$/

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const readJson = (path: string, errs: string[]): unknown => {
	try {
		return JSON.parse(readFileSync(path, 'utf8')) as unknown
	} catch (error) {
		errs.push(`${path}: cannot read JSON (${describe(error)})`)
		return null
	}
}

const checkDatabase = (errs: string[]): unknown => {
	const index = readJson(join(DB_DIR, 'index.json'), errs)
	if (index === null) return null
	errs.push(...validateIndexDoc(index))
	const animes = isRecord(index) ? index['animes'] : null
	if (!isRecord(animes)) return index
	for (const entry of Object.values(animes)) {
		const file = isRecord(entry) ? entry['file'] : null
		if (typeof file !== 'string' || !FILE_RE.test(file)) continue
		const path = join(DB_DIR, file)
		if (!existsSync(path)) {
			errs.push(`index.json: ${file} does not exist.`)
			continue
		}
		const doc = readJson(path, errs)
		if (doc === null) continue
		errs.push(...validateAnimeDoc(doc, file))
		if (isRecord(doc) && isRecord(entry) && doc['episode_count'] !== entry['episode_count']) errs.push(`index.json: episode_count for ${file} differs from the file itself.`)
	}
	return index
}

const knownCount = (index: unknown, payload: unknown): number | null => {
	const id = isRecord(payload) ? payload['anime_id'] : null
	const animes = isRecord(index) ? index['animes'] : null
	if (typeof id !== 'number' || !isRecord(animes)) return null
	const entry = animes[String(id)]
	const count = isRecord(entry) ? entry['episode_count'] : null
	return typeof count === 'number' ? count : null
}

const setOutput = (key: string, value: string): void => {
	const target = process.env['GITHUB_OUTPUT']
	if (target) appendFileSync(target, `${key}=${value}\n`)
}

const runDb = (): void => {
	const errs: string[] = []
	checkDatabase(errs)
	if (errs.length) {
		console.error(errs.map((error) => `- ${error}`).join('\n'))
		process.exit(1)
	}
	console.log('Database is valid.')
}

const runIssue = (): void => {
	const errs: string[] = []
	const eventPath = process.env['GITHUB_EVENT_PATH']
	const event = eventPath ? (JSON.parse(readFileSync(eventPath, 'utf8')) as { issue?: { body?: string | null; number?: number; user?: { login?: string }; author_association?: string } }) : {}
	const body = String(event.issue?.body ?? '')
	const match = /###\s*Submission payload\s*```(?:json)?\s*([\s\S]*?)```/i.exec(body)
	let payload: unknown = null
	if (!match) {
		errs.push('Could not find the "Submission payload" section.')
	} else if ((match[1] ?? '').length > 20_000) {
		errs.push('Payload is too large.')
	} else {
		try {
			payload = JSON.parse(match[1] ?? '') as unknown
		} catch (error) {
			errs.push(`Payload is not valid JSON (${describe(error)}).`)
		}
	}
	let isNew = false
	if (payload !== null) {
		const index = readJson(join(DB_DIR, 'index.json'), [])
		const known = knownCount(index, payload)
		isNew = known === null
		errs.push(...validateSubmission(payload, known))
		if (isNew) errs.push(...validateNewAnime(payload))
		const issue = event.issue
		if (!errs.length && issue?.user?.login && typeof issue.number === 'number') errs.push(...spamProblems(payload, issue.user.login, issue.author_association ?? '', issue.number))
	}
	const ok = errs.length === 0
	const type = isRecord(payload) ? payload['type'] : null
	const needsApproval = isNew || type === 'segment' || type === 'filler' || type === 'timestamps'
	const passed = needsApproval
		? `**Validation passed.** ${isNew ? 'This anime is not in the database yet and will be created when approved. ' : ''}React with 👍 to approve. At ${POLICY.approvals} net approvals from people other than the author, it is applied automatically.`
		: '**Validation passed.** This vote is counted automatically (one per GitHub account).'
	const lines = ok ? [passed] : ['**Validation failed.** Please edit the issue to fix the following:', '', ...errs.map((error) => `- ${error}`)]
	writeFileSync('validation-result.md', `${lines.join('\n')}\n`)
	setOutput('valid', String(ok))
}

const mode = process.argv[2]
if (mode === 'db') runDb()
else if (mode === 'issue') runIssue()
else {
	console.error('Usage: bun franime/scripts/validate-submission.ts <db|issue>')
	process.exit(1)
}
