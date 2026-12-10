import { humanClick } from '@nolly/core'
import { episodeUrl, findButton, readPage, type PageState } from './page'
import { delay } from './util'

const waitForEpisode = async (target: number, timeout: number): Promise<boolean> => {
	const end = Date.now() + timeout
	while (Date.now() < end) {
		if (readPage()?.episode === target) return true
		await delay(100)
	}
	return false
}

export const navigateToEpisode = async (page: PageState, target: number): Promise<void> => {
	if (page.episode !== null && target === page.episode + 1) {
		const next = findButton(/épisode suivant/i)
		if (next && !next.disabled) {
			await humanClick(next)
			if (await waitForEpisode(target, 2_500)) return
		}
	}
	location.assign(episodeUrl(page, target))
}
