import { request } from '@nolly/core'
import { issueTitle } from './contribution'
import { API_URL } from './repo'
import type { Submission } from './types/db'
import { isRecord } from './validation'

export interface PendingItem {
	readonly number: number
	readonly summary: string
	readonly up: number
	readonly down: number
	readonly episode: number
	readonly start: number | null
}

const headers = (token: string, json = false): Record<string, string> => ({
	Accept: 'application/vnd.github+json',
	'X-GitHub-Api-Version': '2022-11-28',
	...(token ? { Authorization: `Bearer ${token}` } : {}),
	...(json ? { 'Content-Type': 'application/json' } : {})
})

const payloadOf = (body: string): unknown => {
	const match = /###\s*Submission payload\s*```(?:json)?\s*([\s\S]*?)```/i.exec(body)
	try {
		return match ? (JSON.parse(match[1] ?? '') as unknown) : null
	} catch {
		return null
	}
}

const describe = (payload: unknown): string => {
	if (!isRecord(payload) || !isRecord(payload['data'])) return 'Unknown submission'
	const data = payload['data']
	const episode = `ep ${String(payload['episode'])}`
	switch (payload['type']) {
		case 'segment':
			return `${episode} · ${String(data['category'])} ${String(data['start'])}s → ${String(data['end'])}s`
		case 'filler':
			return `${episode} · ${String(data['type'])}`
		case 'segment_vote':
			return `${episode} · vote ${String(data['vote'])} on ${String(data['segment_id'])}`
		case 'best_player':
			return `${episode} · ${String(payload['lang'])} best player ${String(data['host'])}`
		default:
			return `${episode} · ${String(payload['type'])}`
	}
}

export const issueBody = (submission: Submission): string => `### Submission payload\n\n\`\`\`json\n${JSON.stringify(submission, null, 2)}\n\`\`\`\n`

export const createIssue = async (token: string, submission: Submission): Promise<number> => {
	const text = await request(`${API_URL}/issues`, {
		method: 'POST',
		headers: headers(token, true),
		body: JSON.stringify({ title: issueTitle(submission), body: issueBody(submission) })
	})
	const parsed: unknown = JSON.parse(text)
	const number = isRecord(parsed) ? parsed['number'] : null
	if (typeof number !== 'number') throw new Error('Unexpected response')
	return number
}

export const listPending = async (token: string, animeId: number): Promise<PendingItem[]> => {
	const text = await request(`${API_URL}/issues?state=open&labels=anime-data,data-valid&per_page=100`, { headers: headers(token) })
	const issues: unknown = JSON.parse(text)
	if (!Array.isArray(issues)) return []
	const out: PendingItem[] = []
	for (const issue of issues as unknown[]) {
		if (!isRecord(issue) || 'pull_request' in issue) continue
		const number = issue['number']
		const payload = payloadOf(String(issue['body'] ?? ''))
		if (typeof number !== 'number' || !isRecord(payload) || payload['anime_id'] !== animeId) continue
		const reactions: Record<string, unknown> = isRecord(issue['reactions']) ? issue['reactions'] : {}
		const data: Record<string, unknown> = isRecord(payload['data']) ? payload['data'] : {}
		out.push({ number, summary: describe(payload), up: Number(reactions['+1'] ?? 0), down: Number(reactions['-1'] ?? 0), episode: Number(payload['episode']), start: typeof data['start'] === 'number' ? data['start'] : null })
	}
	out.sort((a, b) => a.episode - b.episode || a.number - b.number)
	return out
}

export const addReaction = async (token: string, issue: number, content: '+1' | '-1'): Promise<void> => {
	await request(`${API_URL}/issues/${issue}/reactions`, { method: 'POST', headers: headers(token, true), body: JSON.stringify({ content }) })
}
