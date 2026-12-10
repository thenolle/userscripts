import { Feature, type ScriptContext } from '@nolly/core'
import { CONFIG } from '../config'
import { readPage } from '../page'
import type { PlayerConfig } from '../protocol'
import type { Session } from '../session'

export class LinkFeature extends Feature {
	readonly id = 'player-link'
	readonly name = 'Player bridge'
	readonly description = 'Connects franime.fr to the embedded player for segments, skip buttons and auto-next.'
	private last = ''

	constructor(
		context: ScriptContext,
		private readonly session: Session
	) {
		super(context)
	}

	override onEnable(): void {
		this.scope.add(this.session.bridge.start())
		this.scope.add(() => {
			this.last = ''
			this.session.bridge.setConfig(null)
		})
		this.scope.add(this.session.events.on('data', this.context.requestUpdate))
	}

	run(): void {
		this.session.sync()
		const page = readPage()
		if (!page || page.episode === null) {
			if (this.last !== '') {
				this.last = ''
				this.session.bridge.setConfig(null)
			}
			return
		}
		const settings = this.session.settings()
		if (settings.trackWatched) this.session.trackProgress(page, page.episode)
		const config: PlayerConfig = {
			episode: page.episode,
			lang: page.lang,
			segments: this.session.segmentsFor(page, page.episode),
			modes: settings.modes,
			autoNext: settings.autoNext,
			autoSkipFillers: settings.autoSkipFillers,
			countdownSeconds: CONFIG.countdownSeconds,
			hasNext: this.session.nextTarget(false) !== null
		}
		const serialized = JSON.stringify(config)
		if (serialized === this.last) return
		this.last = serialized
		this.session.bridge.setConfig(config)
	}
}
