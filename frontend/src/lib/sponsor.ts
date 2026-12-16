export interface SponsorSegment {
    segment: [number, number]
    actionType: string
    category?: string
}

export function segmentAt(segments: SponsorSegment[] | null | undefined, t: number): SponsorSegment | null {
    if (!segments) return null
    for (const seg of segments) {
        if (seg.actionType !== 'skip') continue
        const [start, end] = seg.segment
        if (t >= start && t < end) return seg
    }
    return null
}

export function skipTarget(seg: SponsorSegment): number {
    return seg.segment[1] + 0.05
}
