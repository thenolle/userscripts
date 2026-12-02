export const CONFIG = {
	connectionsUrl: 'https://www.linkedin.com/mynetwork/invite-connect/connections/',
	connectionsPath: '/mynetwork/invite-connect/connections',
	workerName: 'nolly-linkedin-unfollow-worker',
	workerFeatures: 'popup=yes,width=560,height=820,left=80,top=60',
	fatalPaths: ['/checkpoint', '/authwall', '/login', '/uas/'],
	defaultBatchLimit: 40,
	dailyCap: 500,
	maxConsecutiveFailures: 3,
	staleAfter: 45_000,
	logSize: 60,
	cooldown: { min: 12_000, max: 25_000 },
	longBreak: { every: { min: 8, max: 14 }, duration: { min: 60_000, max: 120_000 } },
	collect: { pause: { min: 1_200, max: 3_000 }, maxIdleRounds: 4, firstRenderTimeout: 15_000 },
	timeouts: { moreButton: 15_000, menu: 5_000, dialog: 5_000 },
	settle: { min: 1_200, max: 3_000 },
	etaOverhead: 9_000
} as const
