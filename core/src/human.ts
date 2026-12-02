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
	const rect = element.getBoundingClientRect()
	const clientX = Math.round(rect.left + rect.width / 2)
	const clientY = Math.round(rect.top + rect.height / 2)
	const base = { bubbles: true, cancelable: true, composed: true, clientX, clientY, button: 0 }
	const steps: ReadonlyArray<readonly [string, boolean, number]> = [
		['pointerdown', true, 1],
		['mousedown', false, 1],
		['pointerup', true, 0],
		['mouseup', false, 0],
		['click', false, 0]
	]
	for (const [type, pointer, buttons] of steps) {
		const init = { ...base, buttons }
		element.dispatchEvent(
			pointer
				? new PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true })
				: new MouseEvent(type, init)
		)
	}
}
