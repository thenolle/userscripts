import { queryAll } from '@nolly/core'
import { LANGS, type Lang } from './types/db'
import { safeUrl } from './util'

export interface PageState {
	readonly animeId: number
	readonly slug: string
	readonly season: number
	readonly episode: number | null
	readonly lang: Lang
}

const toInt = (value: string | null): number | null => (value !== null && /^\d+$/.test(value) ? Number(value) : null)

const decode = (value: string): string => {
	try {
		return decodeURIComponent(value)
	} catch {
		return value
	}
}

export const parseLang = (value: string | null): Lang => {
	const lower = value?.toLowerCase()
	return LANGS.find((lang) => lang === lower) ?? 'vf'
}

export const readPage = (href: string = location.href): PageState | null => {
	const url = safeUrl(href)
	if (!url) return null
	const match = /^\/anime\/([^/]+)\/?$/.exec(url.pathname)
	const animeId = toInt(url.searchParams.get('anime_id'))
	if (!match || animeId === null) return null
	return {
		animeId,
		slug: decode(match[1] ?? ''),
		season: toInt(url.searchParams.get('s')) ?? 1,
		episode: toInt(url.searchParams.get('ep')),
		lang: parseLang(url.searchParams.get('lang'))
	}
}

export const episodeUrl = (page: PageState, episode: number, lang: Lang = page.lang): string =>
	`/anime/${encodeURIComponent(page.slug)}?s=${page.season}&ep=${episode}&lang=${lang}&anime_id=${page.animeId}`

export const readEpisodeSelect = (): HTMLSelectElement | null =>
	queryAll<HTMLSelectElement>('select').find((select) => select.options.length > 1 && [...select.options].every((option) => /^\d+$/.test(option.value))) ?? null

export const lastSelectEpisode = (): number | null => {
	const select = readEpisodeSelect()
	if (!select) return null
	return Math.max(...[...select.options].map((option) => Number(option.value)))
}

export const findButton = (pattern: RegExp): HTMLButtonElement | null =>
	queryAll<HTMLButtonElement>('button').find((button) => pattern.test(button.textContent ?? '')) ?? null
