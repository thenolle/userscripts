import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fingerprint, isRecord } from '../src/validation'
import { POLICY } from './policy'

const gh = (args: string[]): string => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const payloadOf = (body: string): unknown => {
	const match = /###\s*Submission payload\s*```(?:json)?\s*([\s\S]*?)```/i.exec(body)
	try {
		return match ? (JSON.parse(match[1] ?? '') as unknown) : null
	} catch {
		return null
	}
}

const existingProblems = (payload: unknown): string[] => {
	if (!isRecord(payload) || !isRecord(payload['data']) || payload['type'] !== 'segment') return []
	const path = join('franime/db/animes', `${String(payload['anime_id'])}.json`)
	if (!existsSync(path)) return []
	const doc = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
	const data = payload['data']
	const segments = isRecord(doc['segments']) ? doc['segments'] : {}
	const list = segments[String(payload['episode'])]
	const tolerance = POLICY.duplicateToleranceSeconds
	const clash = (Array.isArray(list) ? (list as unknown[]) : []).some(
		(entry) =>
			isRecord(entry) &&
			entry['category'] === data['category'] &&
			Math.abs(Number(entry['start']) - Number(data['start'])) <= tolerance &&
			Math.abs(Number(entry['end']) - Number(data['end'])) <= tolerance
	)
	return clash ? ['This segment is already in the database.'] : []
}

export const spamProblems = (payload: unknown, author: string, association: string, number: number): string[] => {
	if (['OWNER', 'MEMBER', 'COLLABORATOR'].includes(association)) return []
	const errs: string[] = []
	const age = (Date.now() - Date.parse(gh(['api', `users/${author}`, '--jq', '.created_at']).trim())) / 86_400_000
	if (!(age >= POLICY.minAccountDays)) errs.push(`Your GitHub account must be at least ${POLICY.minAccountDays} days old to submit.`)
	const open = JSON.parse(gh(['issue', 'list', '--state', 'open', '--label', 'anime-data', '--limit', '200', '--json', 'number,author,body'])) as { number: number; author: { login: string }; body: string }[]
	const mine = open.filter((issue) => issue.author.login === author && issue.number !== number).length
	if (mine >= POLICY.maxOpenPerAuthor) errs.push(`You already have ${mine} open submissions. Wait for them to be reviewed.`)
	const print = fingerprint(payload)
	const twin = print === '' ? undefined : open.find((issue) => issue.number < number && fingerprint(payloadOf(issue.body)) === print)
	if (twin) errs.push(`This duplicates #${twin.number}. React 👍 on that one instead.`)
	return [...errs, ...existingProblems(payload)]
}
