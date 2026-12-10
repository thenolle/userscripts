import { createHeader as render } from '@nolly/core/build'
import { URLS } from '../src/repo'

export const createHeader = ({ version }: { version: string }): string =>
	render({
		name: 'FRAnime Companion',
		namespace: URLS.namespace,
		version,
		description: 'Filler badges, best-player recommendations, skip buttons and cancellable auto-next for franime.fr, backed by a community database on GitHub.',
		author: 'Nolly',
		license: 'PolyForm-Strict-1.0.0',
		homepageURL: URLS.home,
		supportURL: URLS.issues,
		updateURL: URLS.meta,
		downloadURL: URLS.install,
		icon: 'https://www.google.com/s2/favicons?sz=64&domain=franime.fr',
		match: ['https://franime.fr/*', 'https://*/*'],
		runAt: 'document-idle',
		connect: ['raw.githubusercontent.com', 'api.github.com'],
		grant: ['GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_registerMenuCommand', 'GM_unregisterMenuCommand', 'GM_xmlhttpRequest', 'unsafeWindow']
	})
