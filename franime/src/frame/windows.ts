import type { Segment } from '../types/db'

export interface ResolvedSegment {
	readonly segment: Segment
	readonly start: number
	readonly end: number
}

export const resolveSegment = (segment: Segment, duration: number): ResolvedSegment | null => {
	const hasDuration = Number.isFinite(duration) && duration > 0
	if (segment.start < 0 && !hasDuration) return null
	const start = segment.start < 0 ? duration + segment.start : segment.start
	const rawEnd = segment.end ?? (hasDuration ? duration : Number.NaN)
	if (!Number.isFinite(rawEnd)) return null
	const end = hasDuration ? Math.min(rawEnd, duration) : rawEnd
	return end > start ? { segment, start: Math.max(0, start), end } : null
}

export const resolveAll = (segments: readonly Segment[], duration: number): ResolvedSegment[] =>
	segments.flatMap((segment) => {
		const resolved = resolveSegment(segment, duration)
		return resolved ? [resolved] : []
	})
