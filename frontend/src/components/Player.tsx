import {useEffect, useRef, useState} from 'react'
import shaka from 'shaka-player/dist/shaka-player.compiled-es2021.js'
import {generateDashManifest} from '../lib/dash'
import {segmentAt, skipTarget, type SponsorSegment} from '../lib/sponsor'
import type {main} from '../api'

export interface PlayerProps {
    streams: main.Streams
    autoplay: boolean
    segments: SponsorSegment[]
    muted?: boolean
    onEnded: () => void
    onRetry: () => void
    onFirstPlay?: () => void
}

interface VariantLabels {
    label: string
    track: any
}

export default function Player({streams, autoplay, segments, muted = false, onEnded, onRetry, onFirstPlay}: PlayerProps) {
    const containerRef = useRef<HTMLDivElement>(null)
    const videoRef = useRef<HTMLVideoElement>(null)
    const playerRef = useRef<any>(null)
    const blobUrlRef = useRef<string | null>(null)
    const segmentsRef = useRef<SponsorSegment[]>(segments)
    segmentsRef.current = segments
    const onEndedRef = useRef(onEnded)
    onEndedRef.current = onEnded
    const onFirstPlayRef = useRef(onFirstPlay)
    onFirstPlayRef.current = onFirstPlay
    const lastSkipRef = useRef<string>('')

    const [mode, setMode] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [variants, setVariants] = useState<VariantLabels[]>([])
    const [quality, setQuality] = useState<string>('auto')
    const [textTracks, setTextTracks] = useState<any[]>([])
    const [textLang, setTextLang] = useState<string>('off')
    const [isMuted, setIsMuted] = useState(muted)

    // (Re)load source whenever the streams object changes.
    useEffect(() => {
        let cancelled = false
        let localBlob: string | null = null

        const destroyPlayer = async () => {
            if (playerRef.current) {
                try { await playerRef.current.destroy() } catch { /* ignore */ }
                playerRef.current = null
            }
        }

        const collectTracks = (player: any) => {
            try {
                const tracks = player.getVariantTracks() as any[]
                const labels: VariantLabels[] = []
                const seen = new Set<string>()
                for (const tr of tracks) {
                    const label = `${tr.height}p`
                    if (!seen.has(label)) {
                        seen.add(label)
                        labels.push({label, track: tr})
                    }
                }
                labels.sort((a, b) => parseInt(b.label) - parseInt(a.label))
                if (!cancelled) setVariants(labels)
            } catch { /* progressive mode has no tracks */ }
            try {
                if (!cancelled) setTextTracks(player.getTextTracks() as any[])
            } catch { /* ignore */ }
        }

        const init = async () => {
            setError(null)
            setMode(null)
            setVariants([])
            setQuality('auto')
            setTextLang('off')
            setTextTracks([])
            lastSkipRef.current = ''
            const video = videoRef.current
            if (!video) return
            video.muted = muted
            setIsMuted(muted)
            await destroyPlayer()
            if (blobUrlRef.current) {
                URL.revokeObjectURL(blobUrlRef.current)
                blobUrlRef.current = null
            }

            const attempts: Array<{label: string; uri: () => string}> = []
            if (streams.dash) {
                const dash = streams.dash
                attempts.push({label: 'dash', uri: () => dash})
            }
            const generated = generateDashManifest(streams as any, false)
            if (generated) {
                attempts.push({
                    label: 'generated',
                    uri: () => {
                        localBlob = URL.createObjectURL(new Blob([generated], {type: 'application/dash+xml'}))
                        blobUrlRef.current = localBlob
                        return localBlob
                    },
                })
            }
            if (streams.hls) {
                const hls = streams.hls
                attempts.push({label: 'hls', uri: () => hls})
            }

            let lastErr: any = null
            for (const attempt of attempts) {
                if (cancelled) return
                let player: any = null
                try {
                    ;(shaka as any).polyfill?.installAll?.()
                    player = new (shaka as any).Player()
                    await player.attach(video)
                    playerRef.current = player
                    await player.load(attempt.uri())
                    if (cancelled) return
                    setMode(attempt.label)
                    collectTracks(player)
                    // Subtitles (best-effort)
                    for (const sub of streams.subtitles || []) {
                        try {
                            await player.addTextTrackAsync(sub.url, sub.code || 'und', 'subtitles', sub.mimeType || 'text/vtt', sub.name || sub.code)
                        } catch { /* ignore this track */ }
                    }
                    try { if (!cancelled) setTextTracks(player.getTextTracks() as any[]) } catch { /* ignore */ }
                    if (autoplay || muted) {
                        try { await video.play() } catch { /* autoplay blocked; user can press play */ }
                    }
                    return
                } catch (e: any) {
                    lastErr = e
                    try { await player?.destroy() } catch { /* ignore */ }
                    if (playerRef.current === player) playerRef.current = null
                }
            }
            if (cancelled) return

            // Progressive fallback: first non-video-only stream (streams are proxy URLs from the backend).
            const progressive = [...(streams.videoStreams || [])]
                .filter(s => !s.videoOnly && s.url)
                .sort((a, b) => (b.height || 0) - (a.height || 0))[0]
            if (progressive) {
                video.src = progressive.url
                video.load()
                setMode('progressive')
                if (autoplay || muted) {
                    try { await video.play() } catch { /* ignore */ }
                }
                return
            }
            setError(`Couldn't load media stream for this instance.${lastErr ? ` (${lastErr.code ?? lastErr.message ?? lastErr})` : ''}`)
        }

        init()
        return () => {
            cancelled = true
            destroyPlayer()
            if (blobUrlRef.current) {
                URL.revokeObjectURL(blobUrlRef.current)
                blobUrlRef.current = null
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [streams])

    // Keyboard shortcuts while Watch is mounted.
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null
            const tag = target?.tagName
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
                if (e.key === 'Escape') (target as HTMLElement).blur()
                return
            }
            const video = videoRef.current
            if (!video) return
            if (e.key === '/') {
                e.preventDefault()
                document.getElementById('search-input')?.focus()
            } else if (e.key === 'f') {
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
                else containerRef.current?.requestFullscreen().catch(() => {})
            } else if (e.key === 'm') {
                video.muted = !video.muted
                setIsMuted(video.muted)
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault()
                video.currentTime = Math.max(0, video.currentTime - 5)
            } else if (e.key === 'ArrowRight') {
                e.preventDefault()
                video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 5)
            } else if (e.key === ' ' || e.key === 'k') {
                if (tag !== 'BUTTON') {
                    e.preventDefault()
                    if (video.paused) video.play().catch(() => {})
                    else video.pause()
                }
            }
        }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
    }, [])

    const onTimeUpdate = () => {
        const video = videoRef.current
        if (!video) return
        const t = video.currentTime
        const seg = segmentAt(segmentsRef.current, t)
        if (!seg) return
        const [start, end] = seg.segment
        if (end - t <= 0.1) return
        const key = `${seg.category || ''}:${start}-${end}`
        if (lastSkipRef.current === key) return
        lastSkipRef.current = key
        video.currentTime = skipTarget(seg)
    }

    const onQualityChange = (value: string) => {
        setQuality(value)
        const player = playerRef.current
        if (!player) return
        try {
            if (value === 'auto') {
                player.configure({abr: {enabled: true}})
            } else {
                player.configure({abr: {enabled: false}})
                const v = variants.find(x => x.label === value)
                if (v) player.selectVariantTrack(v.track)
            }
        } catch { /* ignore */ }
    }

    const onTextChange = (value: string) => {
        setTextLang(value)
        const player = playerRef.current
        if (!player) return
        try {
            if (value === 'off') {
                player.selectTextTrack(null)
            } else {
                const track = textTracks.find((t: any) => t.language === value)
                if (track) player.selectTextTrack(track)
            }
        } catch { /* ignore */ }
    }

    return (
        <div className="player-container" ref={containerRef}>
            <video
                ref={videoRef}
                className="player-video"
                controls
                playsInline
                muted={muted}
                onTimeUpdate={onTimeUpdate}
                onPlay={() => onFirstPlayRef.current?.()}
                onEnded={() => onEndedRef.current()}
            />
            {mode && (variants.length > 1 || textTracks.length > 0) && (
                <div className="player-toolbar">
                    {variants.length > 1 && (
                        <label>
                            Quality{' '}
                            <select value={quality} onChange={e => onQualityChange(e.target.value)}>
                                <option value="auto">Auto</option>
                                {variants.map(v => (
                                    <option key={v.label} value={v.label}>{v.label}</option>
                                ))}
                            </select>
                        </label>
                    )}
                    {textTracks.length > 0 && (
                        <label>
                            Captions{' '}
                            <select value={textLang} onChange={e => onTextChange(e.target.value)}>
                                <option value="off">Off</option>
                                {textTracks.map((t: any, i: number) => (
                                    <option key={`${t.language}-${i}`} value={t.language}>{t.name || t.language}</option>
                                ))}
                            </select>
                        </label>
                    )}
                    <span className="player-mode">{mode}</span>
                </div>
            )}
            {error && (
                <div className="player-error">
                    <div>⚠ {error}</div>
                    <button onClick={onRetry}>Retry</button>
                </div>
            )}
            {isMuted && mode && (
                <button className="unmute-hint" onClick={() => { if (videoRef.current) { videoRef.current.muted = false; setIsMuted(false) } }}>
                    🔊 Unmute
                </button>
            )}
        </div>
    )
}
