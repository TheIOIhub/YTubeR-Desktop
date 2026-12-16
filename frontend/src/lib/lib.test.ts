import {describe, expect, it} from 'vitest'
import {generateDashManifest} from './dash'
import {formatDuration, formatViews} from './format'
import {channelIdFromUrl, nextInQueue, playlistIdFromUrl, videoIdFromUrl} from './ids'
import {segmentAt, skipTarget} from './sponsor'
import {dict, t} from '../i18n'

const fixtureStreams: any = {
    title: 'Fixture',
    duration: 100,
    videoStreams: [
        {url: 'https://example.com/v720', quality: '720p', format: 'MPEG_4', mimeType: 'video/mp4', codec: 'avc1.64001f', videoOnly: true, bitrate: 2000000, width: 1280, height: 720, fps: 30, initStart: 0, initEnd: 740, indexStart: 741, indexEnd: 1000},
        {url: 'https://example.com/v360', quality: '360p', format: 'MPEG_4', mimeType: 'video/mp4', codec: 'avc1.64001e', videoOnly: true, bitrate: 800000, width: 640, height: 360, fps: 30, initStart: 0, initEnd: 740, indexStart: 741, indexEnd: 1000},
        {url: 'https://example.com/vhdr', quality: '1080p HDR', format: 'MPEG_4', mimeType: 'video/mp4', codec: 'avc1.640028', videoOnly: true, bitrate: 5000000, width: 1920, height: 1080, fps: 30, initStart: 0, initEnd: 740, indexStart: 741, indexEnd: 1000},
        {url: 'https://example.com/progressive', quality: '360p', format: 'MPEG_4', mimeType: 'video/mp4', codec: 'avc1', videoOnly: false, bitrate: 800000, width: 640, height: 360, fps: 30, initStart: 0, initEnd: 740, indexStart: 741, indexEnd: 1000},
    ],
    audioStreams: [
        {url: 'https://example.com/a1', quality: '128 kbps', format: 'M4A', mimeType: 'audio/mp4', codec: 'mp4a.40.2', videoOnly: false, bitrate: 128000, initStart: 0, initEnd: 100, indexStart: 101, indexEnd: 200, audioTrackId: 'en.1'},
    ],
}

describe('generateDashManifest', () => {
    it('groups video/audio into 2 adaptation sets with range-based SegmentBase', () => {
        const xml = generateDashManifest(fixtureStreams, false)
        expect(xml).not.toBeNull()
        expect(xml!.match(/<AdaptationSet/g)).toHaveLength(2)
        // 2 usable video (HDR skipped, progressive skipped) + 1 audio = 3 representations
        expect(xml!.match(/<Representation/g)).toHaveLength(3)
        expect(xml).toContain('mediaPresentationDuration="PT100S"')
        expect(xml).toContain('indexRange="741-1000"')
        expect(xml).toContain('<Initialization range="bytes=0-740"/>')
        expect(xml).toContain('codecs="avc1.64001f"')
        expect(xml).toContain('width="1280"')
        expect(xml).not.toContain('vhdr')
        expect(xml).not.toContain('progressive')
    })

    it('includes HDR when supportsHdr is true', () => {
        const xml = generateDashManifest(fixtureStreams, true)
        expect(xml!.match(/<Representation/g)).toHaveLength(4)
    })

    it('returns null when no usable streams', () => {
        const empty: any = {
            duration: 10,
            videoStreams: [{url: 'https://x/v', mimeType: 'video/mp4', videoOnly: true, indexEnd: 0, initEnd: 0}],
            audioStreams: [],
        }
        expect(generateDashManifest(empty, false)).toBeNull()
    })

    it('escapes ampersands in BaseURL', () => {
        const xml = generateDashManifest(fixtureStreams, false)!
        const withAmp: any = JSON.parse(JSON.stringify(fixtureStreams))
        withAmp.videoStreams[0].url = 'https://example.com/v?a=1&b=2'
        const out = generateDashManifest(withAmp, false)!
        expect(out).toContain('https://example.com/v?a=1&amp;b=2')
        expect(out).not.toContain('https://example.com/v?a=1&b=2')
    })
})

describe('sponsor segments', () => {
    const segs: any[] = [
        {segment: [10, 20], actionType: 'skip', category: 'sponsor'},
        {segment: [30, 35], actionType: 'mute', category: 'intro'},
    ]
    it('finds skip segment containing t', () => {
        expect(segmentAt(segs, 15)?.segment).toEqual([10, 20])
        expect(segmentAt(segs, 20)).toBeNull()
        expect(segmentAt(segs, 9)).toBeNull()
    })
    it('ignores non-skip action types', () => {
        expect(segmentAt(segs, 32)).toBeNull()
    })
    it('skipTarget is end + 0.05', () => {
        expect(skipTarget(segs[0])).toBeCloseTo(20.05)
    })
})

describe('ids', () => {
    it('parses video ids', () => {
        expect(videoIdFromUrl('/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
        expect(videoIdFromUrl('/watch?v=abc&list=PL1')).toBe('abc')
        expect(videoIdFromUrl('/shorts/abc123')).toBe('abc123')
        expect(videoIdFromUrl('https://www.youtube.com/watch?v=xyz789')).toBe('xyz789')
        expect(videoIdFromUrl('garbage')).toBeNull()
        expect(videoIdFromUrl('/channel/UC123')).toBeNull()
    })
    it('parses channel ids', () => {
        expect(channelIdFromUrl('/channel/UCuAXFkgsw1L7xaCfnd5JJOw')).toBe('UCuAXFkgsw1L7xaCfnd5JJOw')
        expect(channelIdFromUrl('/watch?v=x')).toBeNull()
    })
    it('parses playlist ids', () => {
        expect(playlistIdFromUrl('/playlist?list=PLAID2')).toBe('PLAID2')
        expect(playlistIdFromUrl('/watch?v=x&list=PL9')).toBe('PL9')
    })
})

describe('format', () => {
    it('formats durations', () => {
        expect(formatDuration(0)).toBe('LIVE')
        expect(formatDuration(45)).toBe('0:45')
        expect(formatDuration(75)).toBe('1:15')
        expect(formatDuration(3661)).toBe('1:01:01')
    })
    it('formats views', () => {
        expect(formatViews(0)).toBe('0')
        expect(formatViews(999)).toBe('999')
        expect(formatViews(1500)).toBe('1.5K')
        expect(formatViews(3400000)).toBe('3.4M')
        expect(formatViews(1200000000)).toBe('1.2B')
    })
})

describe('nextInQueue', () => {
    it('returns next video or null at end', () => {
        expect(nextInQueue(['a', 'b', 'c'], 'a')).toBe('b')
        expect(nextInQueue(['a', 'b', 'c'], 'c')).toBeNull()
        expect(nextInQueue(undefined, 'a')).toBeNull()
        expect(nextInQueue(['a'], 'zzz')).toBeNull()
    })
})

describe('i18n', () => {
    it('en/ua dictionaries have identical keys', () => {
        expect(Object.keys(dict.en).sort()).toEqual(Object.keys(dict.ua).sort())
    })
    it('t falls back to en then key', () => {
        expect(t('ua', 'home')).toBe(dict.ua.home)
        expect(t('en', 'noSuchKeyXYZ')).toBe('noSuchKeyXYZ')
    })
})
