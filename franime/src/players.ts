import { queryAll } from '@nolly/core'
import { CONFIG } from './config'
import type { PlayerPrefs } from './settings'
import type { AnimeData, Lang } from './types/db'

export interface Recommendation {
	readonly host: string
	readonly reason: string
	readonly source: 'community' | 'local'
}

export const hostId = (label: string): string =>
	label
		.replace(/^\s*lecteur\s+/i, '')
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, '')

export const findPlayerButton = (): HTMLButtonElement | null =>
	queryAll<HTMLButtonElement>(CONFIG.playerButtonSelector).find((button) => /lecteur/i.test(button.textContent ?? '')) ?? null

export const readCurrentHost = (): string | null => {
	const button = findPlayerButton()
	const host = button ? hostId(button.textContent ?? '') : ''
	return host === '' ? null : host
}

export const listOptions = (): HTMLElement[] => queryAll<HTMLElement>('[role="listbox"] [role="option"]')

export const recommend = (available: readonly string[] | null, lang: Lang, data: AnimeData | null, prefs: PlayerPrefs, preferLocal: boolean): Recommendation | null => {
	const community = (data?.players[lang] ?? []).map(
		(entry): Recommendation => ({ host: entry.host, source: 'community', reason: [`#${entry.rank}`, entry.quality, entry.note].filter((part) => part !== '').join(' · ') })
	)
	const local = prefs[lang].map((host): Recommendation => ({ host, source: 'local', reason: 'Your pick' }))
	const ordered = preferLocal ? [...local, ...community] : [...community, ...local]
	return ordered.find((entry) => available === null || available.includes(entry.host)) ?? null
}
