import {useCallback, useEffect, useRef, useState} from 'react'
import {getPlaylist, type main} from '../api'
import {t, type Lang} from '../i18n'
import {formatDuration} from '../lib/format'
import {videoIdFromUrl} from '../lib/ids'

export interface PlaylistViewProps {
    playlistId: string
    lang: Lang
    onOpenInPlaylist: (videoId: string, playlistId: string, queue: string[]) => void
}

export default function PlaylistView({playlistId, lang, onOpenInPlaylist}: PlaylistViewProps) {
    const [playlist, setPlaylist] = useState<main.Playlist | null>(null)
    const [items, setItems] = useState<main.StreamItem[]>([])
    const [nextpage, setNextpage] = useState('')
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const sentinelRef = useRef<HTMLDivElement>(null)
    const stateRef = useRef({nextpage, loadingMore})
    stateRef.current = {nextpage, loadingMore}

    const load = useCallback(async (np: string, append: boolean) => {
        if (append) setLoadingMore(true)
        else { setLoading(true); setError(null) }
        try {
            const pl = await getPlaylist(playlistId, np)
            if (!append) setPlaylist(pl)
            setItems(prev => (append ? [...prev, ...(pl.relatedStreams || [])] : (pl.relatedStreams || [])))
            setNextpage(pl.nextpage || '')
        } catch (e: any) {
            if (!append) setError(String(e?.message ?? e))
        } finally {
            setLoading(false)
            setLoadingMore(false)
        }
    }, [playlistId])

    useEffect(() => {
        setItems([])
        load('', false)
    }, [load])

    const loadMore = useCallback(() => {
        const {nextpage: np, loadingMore: lm} = stateRef.current
        if (!np || lm) return
        load(np, true)
    }, [load])

    useEffect(() => {
        const el = sentinelRef.current
        if (!el) return
        const obs = new IntersectionObserver(entries => {
            if (entries[0]?.isIntersecting) loadMore()
        }, {rootMargin: '400px'})
        obs.observe(el)
        return () => obs.disconnect()
    }, [loadMore])

    if (loading) return <div className="loading-text">{t(lang, 'loading')}</div>
    if (error || !playlist) {
        return (
            <div className="error-banner">
                <span>⚠ {t(lang, 'failedToLoad')} {error && <span className="error-detail">{error}</span>}</span>
                <button onClick={() => load('', false)}>{t(lang, 'retry')}</button>
            </div>
        )
    }

    const queue = items.map(i => videoIdFromUrl(i.url) || i.url)

    return (
        <div>
            <div className="playlist-header">
                {playlist.thumbnailUrl && <img className="playlist-thumb-large" src={playlist.thumbnailUrl} alt=""/>}
                <div>
                    <h2>{playlist.name}</h2>
                    {playlist.uploader && <div className="video-stats">{playlist.uploader}</div>}
                    {playlist.videos > 0 && <div className="video-stats">{playlist.videos} {t(lang, 'videos').toLowerCase()}</div>}
                    {playlist.description && <div className="channel-desc">{playlist.description}</div>}
                </div>
            </div>
            <div className="playlist-list">
                {items.map((item, idx) => {
                    const vid = videoIdFromUrl(item.url) || item.url
                    return (
                        <div className="playlist-row" key={`${vid}-${idx}`} onClick={() => onOpenInPlaylist(vid, playlistId, queue)}>
                            <span className="playlist-index">{idx + 1}</span>
                            <div className="search-thumb-wrap small">
                                {item.thumbnail && <img className="search-thumb" src={item.thumbnail} alt="" loading="lazy"/>}
                                <span className="duration-badge">{formatDuration(item.duration)}</span>
                            </div>
                            <div>
                                <div className="search-row-title">{item.title}</div>
                                <div className="video-stats">{item.uploaderName}</div>
                            </div>
                        </div>
                    )
                })}
            </div>
            <div ref={sentinelRef}/>
            {loadingMore && <div className="loading-text">{t(lang, 'loading')}</div>}
        </div>
    )
}
