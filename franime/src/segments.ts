import { windowsFor } from './database'
import { WINDOW_KINDS, type AnimeData, type Segment, type SegmentCategory, type SegmentMode } from './types/db'

export const SEGMENT_LABELS: Readonly<Record<SegmentCategory, string>> = {
	recap: 'Recap',
	intro: 'Intro',
	outro: 'Outro',
	preview: 'Preview',
	eyecatch: 'Eyecatch',
	post_credits: 'Post-credits scene'
}

export const SEGMENT_COLORS: Readonly<Record<SegmentCategory, string>> = {
	recap: '#a855f7',
	intro: '#22c55e',
	outro: '#3b82f6',
	preview: '#f59e0b',
	eyecatch: '#ec4899',
	post_credits: '#94a3b8'
}

export const DEFAULT_MODES: Readonly<Record<SegmentCategory, SegmentMode>> = {
	recap: 'manual',
	intro: 'manual',
	outro: 'manual',
	preview: 'manual',
	eyecatch: 'seekbar',
	post_credits: 'seekbar'
}

const overlaps = (a: Segment, b: Segment): boolean => a.start >= 0 && b.start >= 0 && a.end !== null && b.end !== null && a.start < b.end && b.start < a.end

const weight = (segment: Segment): number => (segment.source === 'local' ? 1_000_000 : segment.votes)

export const collectSegments = (data: AnimeData | null, episode: number, local: readonly Segment[], hidden: ReadonlySet<string>): Segment[] => {
	const specific = [...(data?.segments.get(String(episode)) ?? []), ...local]
	const specificCategories = new Set(specific.map((segment) => segment.category))
	const explicit = [...(data?.segments.get('*') ?? []).filter((segment) => !specificCategories.has(segment.category)), ...specific]
	const covered = new Set(explicit.map((segment) => segment.category))
	const windows = windowsFor(data, episode)
	const defaults = WINDOW_KINDS.flatMap((kind): Segment[] => {
		const window = windows[kind]
		return window && !covered.has(kind) ? [{ id: `default:${kind}`, category: kind, start: window.start, end: window.end, votes: 0, source: 'default' }] : []
	})
	const kept: Segment[] = []
	const candidates = [...explicit, ...defaults].filter((segment) => !hidden.has(segment.id) && segment.votes > -2).sort((a, b) => weight(b) - weight(a))
	for (const segment of candidates) {
		if (!kept.some((other) => other.category === segment.category && overlaps(other, segment))) kept.push(segment)
	}
	return kept.sort((a, b) => a.start - b.start)
}
