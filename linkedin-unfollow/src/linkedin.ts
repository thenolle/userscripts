import { humanClick, humanDelay, query, queryAll, sleep, waitFor } from '@nolly/core'
import { CONFIG } from './config'

export type ProfileResult =
	| { readonly kind: 'unfollowed' }
	| { readonly kind: 'already_unfollowed' }
	| { readonly kind: 'skipped'; readonly reason: string }
	| { readonly kind: 'failed'; readonly reason: string }

const CARD = '[componentkey^="ConnectionCard_"]'
const MORE_LABEL = /^(plus|more)(\s+(d[’']actions|actions))?$/i
const UNFOLLOW = /ne plus suivre|unfollow/i
const CONFIRM = /^(ne plus suivre|unfollow)$/i
const FOLLOW = /^(suivre|follow)(\s|$)/i
const LOAD_MORE = /^(afficher plus|voir plus|charger plus|show more|load more)/i

const text = (element: Element): string => (element.textContent ?? '').replace(/\s+/g, ' ').trim()

const label = (element: Element): string => element.getAttribute('aria-label')?.trim() || text(element)

const visible = (element: Element): boolean => {
	const rect = element.getBoundingClientRect()
	return rect.width > 0 && rect.height > 0
}

export const profileUrl = (href: string): string | null => {
	try {
		const match = /^\/in\/([^/]+)/.exec(new URL(href, location.origin).pathname)
		const slug = match?.[1]
		return slug ? `https://www.linkedin.com/in/${slug}/` : null
	} catch {
		return null
	}
}

export const slugOf = (url: string): string => {
	const slug = /\/in\/([^/]+)/.exec(url)?.[1] ?? url
	try {
		return decodeURIComponent(slug)
	} catch {
		return slug
	}
}

export const collectProfileLinks = (): string[] => {
	const urls = new Set<string>()
	for (const card of queryAll(CARD)) {
		const anchor = query<HTMLAnchorElement>('a[href*="/in/"]', card)
		const url = anchor ? profileUrl(anchor.href) : null
		if (url) urls.add(url)
	}
	return [...urls]
}

export const scrollForMore = (): void => {
	const loadMore = queryAll<HTMLElement>('main button').find((button) => LOAD_MORE.test(text(button)) && visible(button))
	if (loadMore) {
		humanClick(loadMore)
		return
	}
	queryAll(CARD).at(-1)?.scrollIntoView({ block: 'end', behavior: 'smooth' })
}

const pressEscape = (): void => {
	const target = document.activeElement ?? document
	target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }))
}

const findMoreButton = (): HTMLElement | null =>
	queryAll<HTMLElement>('button[aria-expanded][aria-label]').find((button) => MORE_LABEL.test(label(button)) && visible(button)) ?? null

const findMenu = (): HTMLElement | null =>
	queryAll<HTMLElement>('[role="menu"]').filter((menu) => visible(menu) && menu.querySelector('[role="menuitem"]')).at(-1) ?? null

const findUnfollowDialog = (): HTMLElement | null =>
	queryAll<HTMLElement>('[data-testid="dialog-content"], [role="dialog"], [role="alertdialog"]').find((dialog) => visible(dialog) && UNFOLLOW.test(text(dialog))) ?? null

const closeMenu = async (button: HTMLElement): Promise<void> => {
	pressEscape()
	await sleep(300)
	if (button.getAttribute('aria-expanded') === 'true') humanClick(button)
}

export const unfollowCurrentProfile = async (signal: AbortSignal): Promise<ProfileResult> => {
	if (!location.pathname.startsWith('/in/')) return { kind: 'skipped', reason: `Unexpected page ${location.pathname}` }

	const button = await waitFor(findMoreButton, { timeout: CONFIG.timeouts.moreButton, signal })
	if (!button) return { kind: 'failed', reason: '"Plus" button not found' }

	await sleep(humanDelay(CONFIG.settle.min, CONFIG.settle.max), signal)
	humanClick(button)

	const menu = await waitFor(findMenu, { timeout: CONFIG.timeouts.menu, signal })
	if (!menu) return { kind: 'failed', reason: 'Actions menu did not open' }
	await sleep(humanDelay(400, 900), signal)

	const items = queryAll<HTMLElement>('[role="menuitem"]', menu)
	const unfollow = items.find((item) => UNFOLLOW.test(label(item)))
	if (!unfollow) {
		const following = items.some((item) => FOLLOW.test(label(item)))
		await closeMenu(button)
		return following ? { kind: 'already_unfollowed' } : { kind: 'failed', reason: 'No follow/unfollow entry in menu' }
	}

	humanClick(unfollow)
	const dialog = await waitFor(findUnfollowDialog, { timeout: CONFIG.timeouts.dialog, signal })
	if (!dialog) return { kind: 'failed', reason: 'Confirmation dialog not found' }

	const confirm = queryAll<HTMLElement>('button', dialog).find((candidate) => CONFIRM.test(text(candidate)))
	if (!confirm) {
		pressEscape()
		return { kind: 'failed', reason: 'Confirm button not found in dialog' }
	}

	await sleep(humanDelay(500, 1_100), signal)
	humanClick(confirm)
	const closed = await waitFor(() => !findUnfollowDialog(), { timeout: CONFIG.timeouts.dialog, signal })
	return closed ? { kind: 'unfollowed' } : { kind: 'failed', reason: 'Dialog still open after confirming' }
}
