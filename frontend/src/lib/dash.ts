// Generates a DASH MPD manifest from separate audio/video streams
// (range-based SegmentBase), mirroring the approach of Piped's DashUtils
// (which Android's DashHelper is based on), written fresh for this app.

export interface PipedStreamLike {
    url: string
    mimeType: string
    codec?: string
    quality?: string
    videoOnly?: boolean
    bitrate?: number
    width?: number
    height?: number
    fps?: number
    initStart?: number
    initEnd?: number
    indexStart?: number
    indexEnd?: number
    audioTrackId?: string
    audioTrackLocale?: string
}

export interface StreamsLike {
    duration?: number
    videoStreams?: PipedStreamLike[]
    audioStreams?: PipedStreamLike[]
}

function escapeAttr(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeText(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

interface Group {
    mimeType: string
    contentType: 'video' | 'audio'
    lang?: string
    streams: PipedStreamLike[]
}

export function generateDashManifest(streams: StreamsLike, supportsHdr = false): string | null {
    const groups: Group[] = []
    const groupOf = (mimeType: string, contentType: 'video' | 'audio', lang?: string) => {
        let g = groups.find(x => x.mimeType === mimeType && x.contentType === contentType && x.lang === lang)
        if (!g) {
            g = {mimeType, contentType, lang, streams: []}
            groups.push(g)
        }
        return g
    }

    const usable = (s: PipedStreamLike) =>
        !!s.url && (s.indexEnd ?? 0) > 0 && (s.initEnd ?? 0) >= (s.initStart ?? 0)

    for (const v of streams.videoStreams || []) {
        if (!v.videoOnly || !usable(v)) continue
        if (!supportsHdr && (v.quality || '').toUpperCase().includes('HDR')) continue
        groupOf(v.mimeType, 'video').streams.push(v)
    }
    for (const a of streams.audioStreams || []) {
        if (!usable(a)) continue
        groupOf(a.mimeType, 'audio', a.audioTrackLocale || a.audioTrackId || undefined).streams.push(a)
    }
    if (groups.length === 0) return null

    const durationAttr = streams.duration && streams.duration > 0
        ? ` mediaPresentationDuration="PT${Math.floor(streams.duration)}S"` : ''

    let body = ''
    for (const g of groups) {
        g.streams.sort((x, y) => (y.height || 0) - (x.height || 0) || (y.bitrate || 0) - (x.bitrate || 0))
        body += `<AdaptationSet mimeType="${escapeAttr(g.mimeType)}" contentType="${g.contentType}" segmentAlignment="true"`
        if (g.lang) body += ` lang="${escapeAttr(g.lang)}"`
        body += '>'
        for (const s of g.streams) {
            body += `<Representation id="${escapeAttr(s.url)}" bandwidth="${s.bitrate || 0}" codecs="${escapeAttr(s.codec || '')}"`
            if (g.contentType === 'video') {
                if (s.width) body += ` width="${s.width}"`
                if (s.height) body += ` height="${s.height}"`
                if (s.fps) body += ` frameRate="${s.fps}"`
            }
            body += `><BaseURL>${escapeText(s.url)}</BaseURL>`
            body += `<SegmentBase indexRange="${s.indexStart ?? 0}-${s.indexEnd ?? 0}">`
            body += `<Initialization range="bytes=${s.initStart ?? 0}-${s.initEnd ?? 0}"/></SegmentBase></Representation>`
        }
        body += '</AdaptationSet>'
    }

    return `<?xml version="1.0" encoding="UTF-8"?>` +
        `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:full:2011" minBufferTime="PT1.5S" type="static"${durationAttr}>` +
        `<Period>${body}</Period></MPD>`
}
