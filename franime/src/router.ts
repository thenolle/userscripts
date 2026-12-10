import { getPageWindow } from '@nolly/core'

export const installRouter = (onChange: () => void): void => {
	const page = getPageWindow()
	if (!page) return
	const notify = (): void => {
		try {
			onChange()
		} catch {
			return
		}
	}
	for (const name of ['pushState', 'replaceState'] as const) {
		const original = page.history[name]
		const wrapped = (...args: Parameters<History['pushState']>): void => {
			original.apply(page.history, args)
			notify()
		}
		page.history[name] = typeof exportFunction === 'function' ? exportFunction(wrapped, page) : wrapped
	}
	page.addEventListener('popstate', notify)
	page.addEventListener('hashchange', notify)
}
