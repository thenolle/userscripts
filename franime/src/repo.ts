import { repoUrls } from '@nolly/core'

export const SLUG = 'franime'

export const URLS = repoUrls({ owner: 'thenolle', repo: 'userscripts', branch: 'master', slug: SLUG, dir: 'franime' })

export const DB_URLS = {
	index: URLS.rawFile('db/index.json'),
	anime: (file: string): string => URLS.rawFile(`db/${file}`)
} as const

export const API_URL = 'https://api.github.com/repos/thenolle/userscripts'
