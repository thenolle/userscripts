import { createHeader as render } from '@nolly/core/build'
import { URLS } from '../src/repo'

export const createHeader = ({ version }: { version: string }): string =>
	render({
		name: 'LinkedIn Unfollow',
		namespace: URLS.namespace,
		version,
		description: 'Unfollows your 1st-degree connections one by one (keeps the connection) with human-like pacing.',
		author: 'Nolly',
		license: 'PolyForm-Strict-1.0.0',
		homepageURL: URLS.home,
		supportURL: URLS.issues,
		updateURL: URLS.meta,
		downloadURL: URLS.install,
		icon: 'https://www.google.com/s2/favicons?sz=64&domain=linkedin.com',
		match: ['https://www.linkedin.com/*'],
		noframes: true,
		grant: ['GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_registerMenuCommand', 'GM_unregisterMenuCommand', 'GM_xmlhttpRequest', 'unsafeWindow']
	})
