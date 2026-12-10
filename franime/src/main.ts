import { Userscript } from '@nolly/core'
import { CONFIG } from './config'
import { ContributeFeature } from './features/contribute'
import { EngineFeature } from './features/engine'
import { FillerFeature } from './features/fillers'
import { LinkFeature } from './features/link'
import { PlayerFeature } from './features/players'
import { acceptParentEnvelope } from './frame/channel'
import { Relay } from './frame/relay'
import type { Envelope, ParentMessage } from './protocol'
import { installRouter } from './router'
import { Session } from './session'
import { UI } from './ui'

const startParent = (): void => {
	const script = new Userscript({ id: 'franime', name: 'FRAnime Companion', version: __VERSION__, ui: UI })
	const session = new Session(script)
	script
		.register((context) => new FillerFeature(context, session))
		.register((context) => new PlayerFeature(context, session))
		.register((context) => new LinkFeature(context, session))
		.register((context) => new ContributeFeature(context, session))
		.start()
	installRouter(script.requestUpdate)
}

const startPlayer = (first: Envelope<ParentMessage>): void => {
	new Userscript({ id: 'franime-player', name: 'FRAnime Companion (player)', version: __VERSION__, ui: UI, safetyInterval: 1_000, initializationDelay: 100 })
		.register((context) => new EngineFeature(context, first))
		.start()
}

const waitForParent = (onReady: (first: Envelope<ParentMessage>) => void): void => {
	const listener = (event: MessageEvent): void => {
		const data = acceptParentEnvelope(event)
		if (!data || data.message.type !== 'PING') return
		window.removeEventListener('message', listener)
		onReady(data)
	}
	window.addEventListener('message', listener)
}

const onFranime = location.origin === CONFIG.origin

if (window === window.top) {
	if (onFranime) startParent()
} else if (onFranime) {
	if (location.pathname.startsWith(CONFIG.playerFramePath)) new Relay().start()
} else {
	waitForParent(startPlayer)
}
