import { h } from '@nolly/core'
import type { PlayerSnapshot } from '../bridge'
import { baseSubmission } from '../contribution'
import { episodeType } from '../database'
import type { PageState } from '../page'
import { SEGMENT_COLORS, SEGMENT_LABELS } from '../segments'
import type { BooleanSettingKey, Settings } from '../settings'
import { EPISODE_TYPES, QUALITIES, SEGMENT_CATEGORIES, SEGMENT_MODES, SEGMENT_LIMITS, type AnimeData, type EpisodeType, type Segment, type SegmentCategory, type SegmentMode, type Submission } from '../types/db'
import { CONTROLS_CSS, createShadow, type ShadowMount } from '../ui'
import { formatClock } from '../util'
import type { PendingItem } from '../github'
import type { SubmitResult } from '../session'

export type ModalTab = 'contribute' | 'settings'

export interface ModalActions {
	readonly page: () => PageState | null
	readonly data: () => AnimeData | null
	readonly snapshot: () => PlayerSnapshot
	readonly settings: () => Settings
	readonly patchSettings: (patch: Partial<Settings>) => void
	readonly syncLabel: () => string
	readonly refresh: () => Promise<void>
	readonly currentHost: () => string | null
	readonly submit: (submission: Submission) => Promise<SubmitResult>
	readonly pending: (animeId: number) => Promise<readonly PendingItem[]>
	readonly react: (issue: number, content: '+1' | '-1') => Promise<string>
	readonly token: () => string
	readonly setToken: (value: string) => void
	readonly segments: () => readonly Segment[]
	readonly addLocal: (segment: Segment) => void
	readonly hideSegment: (id: string) => void
	readonly seek: (time: number) => void
	readonly review: (start: number, end: number) => void
	readonly reviewed: () => { start: number; end: number } | null
	readonly clearReview: () => void
	readonly addLocalFiller: (type: EpisodeType) => void
	readonly watchedCount: (animeId: number) => number
	readonly clearWatched: (animeId: number) => void
}

interface Pane {
	readonly element: HTMLElement
	readonly tick: () => void
}

const CSS = `${CONTROLS_CSS}
.overlay{position:fixed;inset:0;z-index:2147483600;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#e5e7eb}
.dialog{width:min(560px,94vw);max-height:90vh;overflow:auto;background:#111827;border:1px solid #374151;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.5)}
.head{display:flex;align-items:center;gap:6px;padding:10px 12px;border-bottom:1px solid #1f2937}
.title{font-weight:600;flex:1}
.tab.on{background:#374151}
.pane{display:grid;gap:10px;padding:12px}
fieldset{border:1px solid #1f2937;border-radius:8px;padding:8px 10px;display:grid;gap:6px;margin:0}
legend{color:#9ca3af;padding:0 4px}
.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.lbl{width:100px;color:#9ca3af}
input,select{padding:4px 6px;border-radius:6px;border:1px solid #374151;background:#0b1220;color:inherit;font:inherit}
input[type=number]{width:90px}
.muted,.live,.status{color:#9ca3af}
.status{min-height:18px}
label.opt{display:flex;align-items:center;gap:8px}
.swatch{width:10px;height:10px;border-radius:2px;flex:none}
`

const BOOLEANS: readonly (readonly [BooleanSettingKey, string])[] = [
	['showBadges', 'Badge episodes in lists'],
	['badgeSelect', 'Badge episodes in the episode picker'],
	['showBanner', 'Show the filler banner'],
	['autoSwitchPlayer', 'Auto-select the best player'],
	['autoNext', 'Auto-next with a cancellable countdown'],
	['autoSkipFillers', 'Skip filler episodes when going to the next one'],
	['trackWatched', 'Mark episodes as watched at 90% (this device only)'],
]

const TYPE_LABELS: Readonly<Record<EpisodeType, string>> = {
	filler: 'Filler',
	mixed: 'Mixed canon/filler',
	anime_canon: 'Anime canon',
	manga_canon: 'Manga canon'
}

const MODE_LABELS: Readonly<Record<SegmentMode, string>> = { auto: 'Auto skip', manual: 'Show skip button', seekbar: 'Seek bar only', off: 'Off' }

const newId = (): string => `s-${(typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`).replace(/[^a-z0-9]/g, '').slice(0, 10)}`

export class Modal {
	private mount: ShadowMount | null = null
	private timer: number | null = null

	constructor(private readonly actions: ModalActions) { }

	get isOpen(): boolean {
		return this.mount !== null
	}

	open(tab: ModalTab = 'contribute'): void {
		this.close()
		const mount = createShadow('franime-companion-modal', CSS)
		const pane = tab === 'contribute' ? this.contributePane() : this.settingsPane()
		const tabs = (['contribute', 'settings'] as const).map((id) =>
			h('button', { class: id === tab ? 'tab on' : 'tab', text: id === 'contribute' ? 'Contribute' : 'Settings', on: { click: () => this.open(id) } })
		)
		const head = h(
			'div',
			{ class: 'head' },
			h('span', { class: 'title', text: 'FRAnime Companion' }),
			...tabs,
			h('button', { text: '×', attrs: { 'aria-label': 'Close' }, on: { click: () => this.close() } })
		)
		const dialog = h('div', { class: 'dialog', attrs: { role: 'dialog', 'aria-modal': 'true' } }, head, pane.element)
		const overlay = h(
			'div',
			{
				class: 'overlay',
				on: {
					click: (event) => {
						if (event.target === event.currentTarget) this.close()
					}
				}
			},
			dialog
		)
		mount.root.append(overlay)
		document.body.append(mount.host)
		document.addEventListener('keydown', this.onKey)
		this.mount = mount
		pane.tick()
		this.timer = window.setInterval(pane.tick, 500)
	}

	close(): void {
		if (this.timer !== null) {
			window.clearInterval(this.timer)
			this.timer = null
		}
		document.removeEventListener('keydown', this.onKey)
		this.mount?.host.remove()
		this.mount = null
	}

	private readonly onKey = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') this.close()
	}

	private contributePane(): Pane {
		const { actions } = this
		const page = actions.page()
		const element = h('div', { class: 'pane' })
		if (!page || page.episode === null) {
			element.append(h('p', { class: 'muted', text: 'Open an episode on franime.fr to contribute.' }))
			return { element, tick: () => undefined }
		}
		const episode = page.episode
		const status = h('div', { class: 'status' })
		const live = h('div', { class: 'live' })
		const show = (text: string): void => {
			status.textContent = text
		}
		const send = (submission: Submission, after?: () => void): void => {
			show('Sending…')
			void actions.submit(submission).then((result) => {
				show(result.message)
				if (result.ok) after?.()
			})
		}
		const base = () => baseSubmission(page, episode, actions.data())
		const clock = (value: number): string => (value < 0 ? `-${formatClock(-value)} from end` : formatClock(value))

		const category = h('select', {}, ...SEGMENT_CATEGORIES.map((id) => h('option', { text: SEGMENT_LABELS[id], attrs: { value: id } })))
		const startInput = h('input', { attrs: { type: 'number', min: '0', step: '0.1', placeholder: 'start (s)' } })
		const endInput = h('input', { attrs: { type: 'number', min: '0', step: '0.1', placeholder: 'end (s)' } })
		const setStart = h('button', { text: 'Set Start' })
		setStart.addEventListener('click', () => {
			startInput.value = actions.snapshot().time.toFixed(1)
		})
		const setEnd = h('button', { text: 'Set End' })
		setEnd.addEventListener('click', () => {
			endInput.value = actions.snapshot().time.toFixed(1)
		})
		const videoEnd = h('button', { text: 'Video end' })
		videoEnd.addEventListener('click', () => {
			endInput.value = actions.snapshot().duration.toFixed(1)
		})
		const preview = h('button', { text: 'Preview' })
		preview.addEventListener('click', () => {
			if (startInput.value.trim() !== '' && Number.isFinite(Number(startInput.value))) actions.seek(Math.max(0, Number(startInput.value) - 2))
		})

		const reviewRow = h('div', { class: 'row' })
		reviewRow.hidden = true
		let confirmed = ''
		const keyOf = (): string => `${episode}|${category.value}|${Number(startInput.value)}|${Number(endInput.value)}`
		const problem = (): string | null => {
			const chosen = SEGMENT_CATEGORIES.find((id) => id === category.value)
			const start = Number(startInput.value)
			const end = Number(endInput.value)
			if (!chosen || startInput.value.trim() === '' || endInput.value.trim() === '' || !Number.isFinite(start) || !Number.isFinite(end)) return 'Set a start and an end first.'
			const limits = SEGMENT_LIMITS[chosen]
			if (end - start < limits.min || end - start > limits.max) return `${SEGMENT_LABELS[chosen]} segments last ${limits.min}-${limits.max} seconds.`
			return null
		}
		const review = h('button', { text: 'Review' })
		review.addEventListener('click', () => {
			const issue = problem()
			if (issue) return show(issue)
			if (!actions.snapshot().connected) return show('Connect the player first: it must play the segment so you can check it.')
			confirmed = ''
			actions.clearReview()
			actions.review(Number(startInput.value), Number(endInput.value))
			show('Reviewing: the player jumps to just before the start and skips the segment. Watch where it lands.')
		})
		const approve = h('button', { class: 'primary', text: '✔ It skipped correctly' })
		approve.addEventListener('click', () => {
			confirmed = keyOf()
			actions.clearReview()
			show('Review passed. You can submit this segment.')
		})
		const reject = h('button', { text: '✖ Not right' })
		reject.addEventListener('click', () => {
			confirmed = ''
			actions.clearReview()
			show('Adjust the start and end, then review again.')
		})
		reviewRow.append(h('span', { text: 'Did it skip the whole segment and nothing else?' }), approve, reject)
		const submitButton = h('button', { class: 'primary', text: 'Submit to community' })
		submitButton.disabled = true

		const readSegment = (): Segment | null => {
			const issue = problem()
			const chosen = SEGMENT_CATEGORIES.find((id) => id === category.value)
			if (issue || !chosen) {
				show(issue ?? 'Pick a category.')
				return null
			}
			return { id: newId(), category: chosen, start: Number(startInput.value), end: Number(endInput.value), votes: 0, source: 'local' }
		}

		const list = h('div', { class: 'pane' })
		const renderList = (): void => {
			const items = actions.segments()
			list.replaceChildren(
				...(items.length
					? items.map((item) => {
						const swatch = h('span', { class: 'swatch' })
						swatch.style.background = SEGMENT_COLORS[item.category]
						const range = `${clock(item.start)} → ${item.end === null ? 'end' : clock(item.end)}`
						const votes = item.source === 'community' ? ` · ${item.votes} votes` : ''
						const buttons: HTMLElement[] = [
							h('button', { text: 'Preview', on: { click: () => actions.seek(Math.max(0, (item.start < 0 ? actions.snapshot().duration + item.start : item.start) - 2)) } }),
							h('button', {
								text: 'Hide',
								on: {
									click: () => {
										actions.hideSegment(item.id)
										renderList()
									}
								}
							})
						]
						if (item.source === 'community') {
							for (const vote of [1, -1] as const) {
								buttons.push(h('button', { text: vote === 1 ? '👍' : '👎', attrs: { title: 'Send this vote to the community' }, on: { click: () => send({ ...base(), type: 'segment_vote', data: { segment_id: item.id, vote } }) } }))
							}
						}
						return h('div', { class: 'row' }, swatch, h('span', { text: `${SEGMENT_LABELS[item.category]} ${range} · ${item.source}${votes}` }), ...buttons)
					})
					: [h('div', { class: 'muted', text: 'No segments for this episode yet.' })])
			)
		}
		renderList()

		const saveLocal = (): void => {
			const segment = readSegment()
			if (!segment) return
			actions.addLocal(segment)
			renderList()
			show('Saved on this device. It applies right away.')
		}
		const submitSegment = (): void => {
			if (confirmed !== keyOf()) return show('Review this segment before submitting it.')
			const segment = readSegment()
			if (!segment) return
			const duration = actions.snapshot().duration
			send(
				{
					...base(),
					type: 'segment',
					data: { id: segment.id, category: segment.category, start: segment.start, end: segment.end ?? 0, ...(duration >= 30 ? { duration: Math.round(duration * 10) / 10 } : {}) }
				},
				() => {
					actions.addLocal(segment)
					renderList()
				}
			)
		}
		submitButton.addEventListener('click', submitSegment)

		const typeSelect = h('select', {}, ...EPISODE_TYPES.map((type) => h('option', { text: TYPE_LABELS[type], attrs: { value: type } })))
		typeSelect.value = episodeType(actions.data(), episode) ?? 'manga_canon'
		const submitFiller = (): void => {
			const type = EPISODE_TYPES.find((candidate) => candidate === typeSelect.value)
			if (!type) return show('Pick a type first.')
			send({ ...base(), type: 'filler', data: { type } }, () => actions.addLocalFiller(type))
		}

		const hostInput = h('input', { attrs: { type: 'text', maxlength: '40', placeholder: 'uqload' } })
		hostInput.value = actions.currentHost() ?? ''
		const qualitySelect = h('select', {}, ...QUALITIES.map((quality) => h('option', { text: quality, attrs: { value: quality } })))
		qualitySelect.value = '720p'
		const noteInput = h('input', { attrs: { type: 'text', maxlength: '120', placeholder: 'Optional note' } })
		const submitPlayer = (): void => {
			const quality = QUALITIES.find((candidate) => candidate === qualitySelect.value) ?? 'unknown'
			const host = hostInput.value.trim().toLowerCase()
			const note = noteInput.value.trim()
			send({ ...base(), type: 'best_player', lang: page.lang, data: { host, quality, ...(note ? { note } : {}) } })
		}

		const pendingBox = h('div', { class: 'pane' })
		const loadPending = (): void => {
			pendingBox.replaceChildren(h('div', { class: 'muted', text: 'Loading…' }))
			actions.pending(page.animeId).then(
				(items) => {
					pendingBox.replaceChildren(...(items.length ? items.map((item) =>
						h(
							'div',
							{ class: 'row' },
							h('span', { text: `#${item.number} · ${item.summary} · 👍 ${item.up} · 👎 ${item.down}` }),
							h('button', {
								text: 'Preview',
								on: {
									click: () => {
										if (item.start !== null && item.episode === episode) actions.seek(Math.max(0, item.start - 2))
									}
								}
							}),
							h('button', { text: '👍 Approve', on: { click: () => void actions.react(item.number, '+1').then(show) } }),
							h('button', { text: '👎', on: { click: () => void actions.react(item.number, '-1').then(show) } })
						)
					) : [h('div', { class: 'muted', text: 'Nothing pending for this anime.' })]))
				},
				(error: unknown) => {
					pendingBox.replaceChildren(h('div', { class: 'muted', text: `Could not load submissions (${error instanceof Error ? error.message : 'error'}).` }))
				}
			)
		}

		element.append(
			h('div', { class: 'muted', text: `${actions.data()?.title ?? page.slug} · episode ${episode} · ${page.lang.toUpperCase()}` }),
			live,
			h(
				'fieldset',
				{},
				h('legend', { text: 'Segments on this episode' }),
				h('fieldset', {}, h('legend', { text: 'Pending community submissions' }), h('div', { class: 'row' }, h('button', { text: 'Load pending', on: { click: loadPending } })), pendingBox),
				list
			),
			h(
				'fieldset',
				{},
				h('legend', { text: 'Add a segment' }),
				h('div', { class: 'row' }, category),
				h('div', { class: 'row' }, startInput, setStart),
				h('div', { class: 'row' }, endInput, setEnd, videoEnd),
				h(
					'div',
					{ class: 'row' },
					preview,
					h('button', { text: 'Save locally', on: { click: saveLocal } }),
					h('button', { class: 'primary', text: 'Submit to community', on: { click: submitSegment } })
				),
				h('div', { class: 'row' }, preview, review, h('button', { text: 'Save locally', on: { click: saveLocal } }), submitButton),
				reviewRow
			),
			h(
				'fieldset',
				{},
				h('legend', { text: 'Filler status' }),
				h('div', { class: 'row' }, typeSelect, h('button', { class: 'primary', text: 'Submit filler flag', on: { click: submitFiller } }))
			),
			h(
				'fieldset',
				{},
				h('legend', { text: `Best player (${page.lang.toUpperCase()})` }),
				h('div', { class: 'row' }, hostInput, qualitySelect),
				h('div', { class: 'row' }, noteInput, h('button', { class: 'primary', text: 'Vote best player', on: { click: submitPlayer } }))
			),
			status
		)

		const tick = (): void => {
			const snapshot = actions.snapshot()
			live.textContent = snapshot.connected ? `Player connected · ${formatClock(snapshot.time)} / ${formatClock(snapshot.duration)}${snapshot.paused ? ' (paused)' : ''}` : 'Player not connected. You can still type timestamps by hand.'
			const done = actions.reviewed()
			const match = done !== null && Math.abs(done.start - Number(startInput.value)) < 0.05 && Math.abs(done.end - Number(endInput.value)) < 0.05
			reviewRow.hidden = !match || confirmed === keyOf()
			submitButton.disabled = confirmed !== keyOf()
		}
		return { element, tick }
	}

	private settingsPane(): Pane {
		const { actions } = this
		const settings = actions.settings()
		const element = h('div', { class: 'pane' })
		for (const [key, label] of BOOLEANS) {
			const box = h('input', { attrs: { type: 'checkbox' } })
			box.checked = settings[key]
			box.addEventListener('change', () => {
				const patch: Partial<Record<BooleanSettingKey, boolean>> = {}
				patch[key] = box.checked
				actions.patchSettings(patch)
			})
			element.append(h('label', { class: 'opt' }, box, h('span', { text: label })))
		}
		element.append(h('div', { class: 'muted', text: 'Segment behavior' }))
		for (const id of SEGMENT_CATEGORIES) {
			const select = h('select', {}, ...SEGMENT_MODES.map((mode) => h('option', { text: MODE_LABELS[mode], attrs: { value: mode } })))
			select.value = settings.modes[id]
			select.addEventListener('change', () => {
				const mode = SEGMENT_MODES.find((candidate) => candidate === select.value)
				if (!mode) return
				const modes: Record<SegmentCategory, SegmentMode> = { ...actions.settings().modes }
				modes[id] = mode
				actions.patchSettings({ modes })
			})
			element.append(h('div', { class: 'row' }, h('span', { class: 'lbl', text: SEGMENT_LABELS[id] }), select))
		}
		const watchedPage = actions.page()
		if (watchedPage) {
			const count = h('span', { class: 'muted', text: `Watched on this device: ${actions.watchedCount(watchedPage.animeId)} episode(s) of this anime` })
			const clear = h('button', { text: 'Clear watched' })
			clear.addEventListener('click', () => {
				actions.clearWatched(watchedPage.animeId)
				count.textContent = 'Watched on this device: 0 episode(s) of this anime'
			})
			element.append(h('div', { class: 'row' }, count, clear))
		}
		const token = h('input', { attrs: { type: 'password', placeholder: 'ghp_… (optional)', autocomplete: 'off' } })
		token.value = actions.token()
		token.addEventListener('change', () => actions.setToken(token.value))
		element.append(
			h('div', { class: 'muted', text: 'GitHub token (classic, scope public_repo) lets you submit and react from this panel. It stays in your userscript manager storage and is only sent to api.github.com. Without it, submissions open a pre-filled issue tab.' }),
			token
		)
		const ttl = h('input', { attrs: { type: 'number', min: '1', max: '168', step: '1' } })
		ttl.value = String(settings.ttlHours)
		ttl.addEventListener('change', () => actions.patchSettings({ ttlHours: Number(ttl.value) }))
		const sync = h('div', { class: 'muted', text: actions.syncLabel() })
		const refresh = h('button', { text: 'Force refresh database' })
		refresh.addEventListener('click', () => {
			refresh.disabled = true
			sync.textContent = 'Refreshing…'
			void actions.refresh().finally(() => {
				refresh.disabled = false
				sync.textContent = actions.syncLabel()
			})
		})
		element.append(h('label', { class: 'opt' }, h('span', { text: 'Cache lifetime (hours)' }), ttl), h('div', { class: 'row' }, refresh), sync)
		return { element, tick: () => undefined }
	}
}
