import { Feature, type FeatureCommand, type MenuEntry, type ScriptContext } from '@nolly/core'
import { readPage } from '../page'
import { readCurrentHost } from '../players'
import type { Session } from '../session'
import { Launcher } from '../ui/launcher'
import { Modal } from '../ui/modal'

export class ContributeFeature extends Feature {
	readonly id = 'contribute'
	readonly name = 'Contribute and settings'
	readonly description = 'Submit data to the community database and tune the script.'
	private readonly modal: Modal
	private launcher: Launcher | null = null

	constructor(
		context: ScriptContext,
		private readonly session: Session
	) {
		super(context)
		this.modal = new Modal({
			page: () => readPage(),
			data: () => session.data(),
			snapshot: () => session.bridge.snapshot(),
			settings: () => session.settings(),
			patchSettings: (patch) => session.patchSettings(patch),
			syncLabel: () => session.syncLabel(),
			refresh: () => session.refresh(),
			currentHost: readCurrentHost,
			submit: (submission) => session.submit(submission),
			pending: (animeId) => session.pending(animeId),
			react: (issue, content) => session.react(issue, content),
			token: () => session.token(),
			setToken: (value) => session.setToken(value),
			segments: () => {
				const page = readPage()
				return page && page.episode !== null ? session.segmentsFor(page, page.episode) : []
			},
			addLocal: (segment) => {
				const page = readPage()
				if (page && page.episode !== null) session.addLocalSegment(page.animeId, page.episode, segment)
			},
			hideSegment: (id) => session.hideSegment(id),
			seek: (time) => session.bridge.seek(time),
			review: (start, end) => session.bridge.review(start, end),
			reviewed: () => session.bridge.reviewed(),
			clearReview: () => session.bridge.clearReview(),
			addLocalFiller: (type) => {
				const page = readPage()
				if (page && page.episode !== null) session.addLocalFiller(page.animeId, page.episode, type)
			},
			watchedCount: (animeId) => session.watchedCount(animeId),
			clearWatched: (animeId) => session.clearWatched(animeId),
		})
	}

	override onEnable(): void {
		this.scope.add(() => {
			this.modal.close()
			this.launcher?.detach()
			this.launcher = null
		})
	}

	override menuEntries(): MenuEntry[] {
		return [
			{ id: 'contribute', label: 'Contribute / Submit data', action: () => this.modal.open('contribute') },
			{ id: 'settings', label: 'Settings', action: () => this.modal.open('settings') },
			{ id: 'refresh', label: 'Force refresh database', action: () => void this.session.refresh() }
		]
	}

	override commands(): FeatureCommand[] {
		return [{ id: 'refresh', title: 'Force refresh the community database', run: () => this.session.refresh() }]
	}

	run(): void {
		const page = readPage()
		if (page && page.episode !== null) {
			const launcher = this.launcher ?? (this.launcher = new Launcher(() => this.modal.open('contribute')))
			launcher.attach()
		} else {
			this.launcher?.detach()
		}
	}
}
