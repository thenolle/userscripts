export const CONFIG = {
	origin: 'https://franime.fr',
	playerFramePath: '/watch2/',
	playerFrameSelector: 'iframe[src*="/watch2/"]',
	playerButtonSelector: 'button[aria-haspopup="listbox"]',
	cardSelector: 'a[href*="anime_id="][href*="ep="]',
	pingIntervalMs: 1_000,
	staleAfterMs: 5_000,
	countdownSeconds: 5,
	issueTemplate: 'anime-data-submission.yml',
	maxIssueUrlLength: 7_500,
	maxSourceUrlLength: 300
} as const
