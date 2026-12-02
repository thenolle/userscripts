import { Userscript } from '@nolly/core'
import { UnfollowFeature } from './features/unfollow'

new Userscript({ id: 'linkedin-unfollow', name: 'LinkedIn Unfollow', version: __VERSION__ })
	.register((context) => new UnfollowFeature(context))
	.start()
