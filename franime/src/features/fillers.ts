import { Feature, h, injectStyle, query, queryAll, removeStyle, type ScriptContext } from '@nolly/core'
import { CONFIG } from '../config'
import { episodeType } from '../database'
import { readEpisodeSelect, readPage } from '../page'
import type { Session } from '../session'
import type { AnimeData, EpisodeType } from '../types/db'
import { UI } from '../ui'
import { Banner } from '../ui/banner'
import { safeUrl } from '../util'

const STYLE_ID = 'franime-companion-fillers'

const CSS = `
.fc-badge{position:absolute;top:8px;left:50%;transform:translateX(-50%);z-index:20;padding:2px 8px;border-radius:999px;font:700 11px/1.4 system-ui,sans-serif;letter-spacing:.03em;pointer-events:none;color:#fff;background:#6b7280}
.fc-badge.fc-filler{background:#dc2626}
.fc-badge.fc-mixed{background:#d97706}
.fc-badge.fc-anime_canon{background:#2563eb}
`

const LABELS: Readonly<Partial<Record<EpisodeType, string>>> = { filler: 'Filler', mixed: 'Mixed', anime_canon: 'Anime Canon' }
const SUFFIXES: Readonly<Partial<Record<EpisodeType, string>>> = { filler: ' · Filler', mixed: ' · Mixed', anime_canon: ' · Anime Canon' }

export class FillerFeature extends Feature {
	readonly id = 'fillers'
	readonly name = 'Filler highlighting'
	readonly description = 'Badges filler episodes and offers a one-click skip to the next canon episode.'
	private banner: Banner | null = null
	private dismissed = ''

	constructor(
		context: ScriptContext,
		private readonly session: Session
	) {
		super(context)
	}

	override onEnable(): void {
		injectStyle(STYLE_ID, CSS)
		this.scope.listen(window, 'scroll', this.context.requestUpdate, { passive: true })
		this.scope.add(this.session.events.on('data', this.context.requestUpdate))
		this.scope.interval(this.context.requestUpdate, 1_500)
		this.scope.add(() => {
			removeStyle(STYLE_ID)
			this.clearCards()
			this.clearSelect()
			this.removeBanner()
		})
	}

	run(): void {
		this.session.sync()
		const data = this.session.data()
		const settings = this.session.settings()
		if (settings.showBadges) this.badgeCards(data)
		else this.clearCards()
		if (settings.badgeSelect) this.badgeSelect(data)
		else this.clearSelect()
		this.syncBanner(data, settings.showBanner)
	}

	private badgeCards(data: AnimeData | null): void {
		for (const anchor of queryAll<HTMLAnchorElement>(CONFIG.cardSelector)) {
			const card = anchor.closest<HTMLElement>('.episode-card, button, li') ?? anchor.parentElement
			if (!card) continue
			const url = safeUrl(anchor.getAttribute('href'))
			const episode = Number(url?.searchParams.get('ep'))
			const sameAnime = data !== null && url?.searchParams.get('anime_id') === String(data.animeId)
			this.applyBadge(card, sameAnime ? episodeType(data, episode) : null)
		}
	}

	private applyBadge(card: HTMLElement, type: EpisodeType | null): void {
		const existing = card.querySelector<HTMLElement>(':scope > .fc-badge')
		const label = type ? LABELS[type] : undefined
		if (!type || !label) {
			existing?.remove()
			return
		}
		if (existing?.getAttribute('data-fc-type') === type) return
		existing?.remove()
		card.append(UI.mark(h('span', { class: `fc-badge fc-${type}`, text: label, attrs: { 'data-fc-type': type } })))
	}

	private clearCards(): void {
		for (const badge of queryAll('.fc-badge')) badge.remove()
	}

	private badgeSelect(data: AnimeData | null): void {
		const select = readEpisodeSelect()
		if (!select) return
		for (const option of select.options) {
			const type = data ? episodeType(data, Number(option.value)) : null
			const suffix = type ? SUFFIXES[type] : undefined
			if (suffix) {
				const label = `${option.value}${suffix}`
				if (option.label !== label) option.label = label
				option.setAttribute('data-fc-label', '')
			} else if (option.hasAttribute('data-fc-label')) {
				option.removeAttribute('label')
				option.removeAttribute('data-fc-label')
			}
		}
	}

	private clearSelect(): void {
		for (const option of queryAll<HTMLOptionElement>('option[data-fc-label]')) {
			option.removeAttribute('label')
			option.removeAttribute('data-fc-label')
		}
	}

	private episodeKey(): string {
		const page = readPage()
		return page && page.episode !== null ? `${page.animeId}:${page.episode}` : ''
	}

	private syncBanner(data: AnimeData | null, enabled: boolean): void {
		const page = readPage()
		const episode = page?.episode ?? null
		const type = data && episode !== null ? episodeType(data, episode) : null
		const anchor = query<HTMLIFrameElement>(CONFIG.playerFrameSelector)?.parentElement ?? null
		if (!enabled || episode === null || type !== 'filler' || !anchor || this.dismissed === this.episodeKey()) {
			this.removeBanner()
			return
		}
		const banner = this.banner ?? (this.banner = this.createBanner())
		banner.update(episode, this.session.nextTarget(true))
		banner.attach(anchor)
	}

	private createBanner(): Banner {
		return new Banner(
			() => {
				this.session.goNext(true)
			},
			() => {
				this.dismissed = this.episodeKey()
				this.removeBanner()
			}
		)
	}

	private removeBanner(): void {
		this.banner?.destroy()
		this.banner = null
	}
}
