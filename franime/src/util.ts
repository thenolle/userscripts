export const delay = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms))

export const formatClock = (seconds: number): string => {
	const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export const safeUrl = (href: string | null): URL | null => {
	if (!href) return null
	try {
		return new URL(href, location.origin)
	} catch {
		return null
	}
}
