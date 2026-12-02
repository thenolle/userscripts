/** Returns a random integer between `min` and `max`. */
export const between = (min: number, max: number): number => Math.round(min + Math.random() * (max - min))

/** Returns a random delay in milliseconds, weighted toward the middle of the range. */
export const humanDelay = (min: number, max: number): number => {
	const t = (Math.random() + Math.random()) / 2
	return Math.round(min + t * (max - min))
}

/** Formats milliseconds as `1h 05m`, `4m 07s` or `12s`. */
export const formatDuration = (ms: number): string => {
	const total = Math.max(0, Math.round(ms / 1000))
	const hours = Math.floor(total / 3600)
	const minutes = Math.floor((total % 3600) / 60)
	const seconds = total % 60
	if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`
	if (minutes) return `${minutes}m ${String(seconds).padStart(2, '0')}s`
	return `${seconds}s`
}

/** Dispatches pointer and mouse events in the order a real click produces. */
export const humanClick = (element: HTMLElement): void => {
	const init = { bubbles: true, cancelable: true, composed: true, view: window }
	for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
		element.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, init) : new MouseEvent(type, init))
	}
}
