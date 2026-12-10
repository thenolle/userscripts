import { Feature, humanClick, injectStyle, removeStyle, waitForElement, type ScriptContext } from '@nolly/core'
import { baseSubmission } from '../contribution'
import { findPlayerButton, hostId, listOptions, readCurrentHost, recommend, type Recommendation } from '../players'
import { readPage, type PageState } from '../page'
import type { Session } from '../session'
import { QUALITIES } from '../types/db'
import { PlayerChip } from '../ui/chip'
import { delay } from '../util'

const PROBE_ATTR = 'data-fc-probing'
const STYLE_ID = 'franime-companion-players'

const CSS = `
html[${PROBE_ATTR}] [role="listbox"]{visibility:hidden!important}
[role="option"][data-fc-best]{display:flex;justify-content:space-between;align-items:center}
[role="option"][data-fc-best]::after{content:"★ Best";padding:0 10px;font-size:11px;font-weight:700;color:#fbbf24}
`

export class PlayerFeature extends Feature {
	readonly id = 'best-player'
	readonly name = 'Best player'
	readonly description = 'Recommends the best player for each language and can switch to it automatically.'
	private chip: PlayerChip | null = null
	private rec: Recommendation | null = null
	private busy = false
	private readonly done = new Set<string>()
	private readonly available = new Map<string, string[]>()

	constructor(
		context: ScriptContext,
		private readonly session: Session
	) {
		super(context)
	}

	override onEnable(): void {
		injectStyle(STYLE_ID, CSS)
		this.scope.add(this.session.events.on('data', this.context.requestUpdate))
		this.scope.add(() => {
			removeStyle(STYLE_ID)
			document.documentElement.removeAttribute(PROBE_ATTR)
			this.dropChip()
			for (const option of listOptions()) option.removeAttribute('data-fc-best')
		})
	}

	run(): void {
		this.session.sync()
		const page = readPage()
		const button = findPlayerButton()
		if (!page || page.episode === null || !button) {
			this.dropChip()
			return
		}
		const settings = this.session.settings()
		const key = `${page.animeId}:${page.episode}:${page.lang}`
		const current = hostId(button.textContent ?? '')
		const open = listOptions()
		if (open.length) this.available.set(key, open.map((option) => hostId(option.textContent ?? '')))
		const rec = recommend(this.available.get(key) ?? null, page.lang, this.session.data(), this.session.prefs(), settings.preferLocalPlayer)
		this.rec = rec
		for (const option of open) {
			const isBest = rec !== null && hostId(option.textContent ?? '') === rec.host
			if (isBest !== option.hasAttribute('data-fc-best')) option.toggleAttribute('data-fc-best', isBest)
		}
		this.updateChip(button, rec, current)
		if (settings.autoSwitchPlayer && rec && this.session.status() !== 'loading' && !this.done.has(key) && !this.busy) {
			void this.autoSwitch(key, page, button)
		}
	}

	private updateChip(button: HTMLButtonElement, rec: Recommendation | null, current: string): void {
		if (!rec) {
			this.dropChip()
			return
		}
		const chip =
			this.chip ??
			(this.chip = new PlayerChip({
				use: () => {
					void this.useBest()
				},
				vote: () => this.vote()
			}))
		chip.update({
			best: rec.host,
			reason: rec.source === 'community' ? `Community ${rec.reason}` : rec.reason,
			inUse: current === rec.host,
			current: current === '' ? null : current
		})
		if (button.parentElement) chip.attach(button.parentElement)
	}

	private dropChip(): void {
		this.chip?.destroy()
		this.chip = null
		this.rec = null
	}

	private async openOptions(button: HTMLButtonElement): Promise<HTMLElement[]> {
		document.documentElement.setAttribute(PROBE_ATTR, '')
		if (button.getAttribute('aria-expanded') !== 'true') await humanClick(button)
		await waitForElement('[role="listbox"] [role="option"]', { timeout: 2_000 })
		return listOptions()
	}

	private async closeList(button: HTMLButtonElement): Promise<void> {
		if (button.getAttribute('aria-expanded') === 'true') await humanClick(button)
	}

	private async guarded(task: () => Promise<void>): Promise<void> {
		if (this.busy) return
		this.busy = true
		try {
			await task()
		} catch (error) {
			this.context.logger.errorOnce('Player switch failed.', error)
		} finally {
			await delay(250)
			document.documentElement.removeAttribute(PROBE_ATTR)
			this.busy = false
		}
	}

	private autoSwitch(key: string, page: PageState, button: HTMLButtonElement): Promise<void> {
		this.done.add(key)
		return this.guarded(async () => {
			await delay(400)
			if (readPage()?.episode !== page.episode) return
			const options = await this.openOptions(button)
			const hosts = options.map((option) => hostId(option.textContent ?? ''))
			if (!hosts.length) return
			this.available.set(key, hosts)
			const rec = recommend(hosts, page.lang, this.session.data(), this.session.prefs(), this.session.settings().preferLocalPlayer)
			const target = rec ? options.find((option) => hostId(option.textContent ?? '') === rec.host) : undefined
			if (target && rec && rec.host !== hostId(button.textContent ?? '')) await humanClick(target)
			else await this.closeList(button)
		})
	}

	private useBest(): Promise<void> {
		const rec = this.rec
		const button = findPlayerButton()
		if (!rec || !button) return Promise.resolve()
		return this.guarded(async () => {
			const options = await this.openOptions(button)
			const target = options.find((option) => hostId(option.textContent ?? '') === rec.host)
			if (target) await humanClick(target)
			else await this.closeList(button)
		})
	}

	private vote(): void {
		const page = readPage()
		const host = readCurrentHost()
		if (!page || page.episode === null || !host) return
		const data = this.session.data()
		const known = data?.players[page.lang].find((entry) => entry.host === host)
		const quality = QUALITIES.find((candidate) => candidate === known?.quality) ?? 'unknown'
		void this.session
			.submit({ ...baseSubmission(page, page.episode, data), type: 'best_player', lang: page.lang, data: { host, quality } })
			.then((result) => {
				if (!result.ok) this.context.logger.warning(`Vote not sent: ${result.message}`)
			})
	}
}
