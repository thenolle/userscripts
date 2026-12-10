import { CONFIG } from './config'
import { lastSelectEpisode, type PageState } from './page'
import { URLS } from './repo'
import type { AnimeData, Submission, SubmissionBase } from './types/db'
import { validateSubmission } from './validation'

export const issueTitle = (submission: Submission): string => `[Anime data]: ${submission.title} ep ${submission.episode} (${submission.type})`

export const baseSubmission = (page: PageState, episode: number, data: AnimeData | null): SubmissionBase => {
	const source = `${location.origin}${location.pathname}${location.search}`
	const useSource = source.startsWith(`${CONFIG.origin}/`) && source.length <= CONFIG.maxSourceUrlLength
	const count = Math.max(data?.episodeCount ?? 0, lastSelectEpisode() ?? 0)
	return {
		schema_version: 1,
		anime_id: page.animeId,
		title: (data?.title ?? page.slug).slice(0, 120),
		episode,
		slug: page.slug,
		...(count > 0 ? { episode_count: count } : {}),
		...(useSource ? { source_url: source } : {})
	}
}

export const issueUrl = (submission: Submission): string => {
	const params = new URLSearchParams({
		template: CONFIG.issueTemplate,
		title: issueTitle(submission),
		payload: JSON.stringify(submission)
	})
	return `${URLS.issues}/new?${params.toString()}`
}

export const openIssue = (submission: Submission, data: AnimeData | null): string[] => {
	const errors = validateSubmission(submission, data?.episodeCount ?? null)
	if (errors.length) return errors
	const url = issueUrl(submission)
	if (url.length > CONFIG.maxIssueUrlLength) return ['The submission is too large for a pre-filled issue.']
	window.open(url, '_blank', 'noopener,noreferrer')
	return []
}
