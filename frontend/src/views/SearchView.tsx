import {useCallback, useEffect, useRef, useState} from 'react'
import {search, type main} from '../api'
import {t, type Lang} from '../i18n'
import {formatDuration, formatViews} from '../lib/format'
import {channelIdFromUrl, playlistIdFromUrl, videoIdFromUrl} from '../lib/ids'

export interface SearchViewProps {
    query: string
    lang: Lang
    onOpen: (videoId: string) => void
    onChannel: (channelId: string) => void
    onPlaylist: (playlistId: string) => void
}

const FILTERS = ['all', 'videos', 'channels', 'playlists'] as const

export default function SearchView({query, lang, onOpen, onChannel, onPlaylist}: SearchViewProps) {
    const [filter, setFilter] = useState<string>('all')
    const [items, setItems] = useState<main.SearchItem[]>([])
    const [nextpage, setNextpage] = useState('')
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const sentinelRef = useRef<HTMLDivElement>(null)
    const reqRef = useRef(0)
    const stateRef = useRef({nextpage, loadingMore})
    stateRef.current = {nextpage, loadingMore}

    const loadInitial = useCallback(async () => {
        const req = ++reqRef.current
        setLoading(true)
        setError(null)
        try {
            const page = await search(query, filter, '')
            if (req !== reqRef.current) return
            setItems(page.items || [])
            setNextpage(page.nextpage || '')
        } catch (e: any) {
            if (req === reqRef.current) setError(String(e?.message ?? e))
        } finally {
            if (req === reqRef.current) setLoading(false)
        }
    }, [query, filter])

    useEffect(() => {
        loadInitial()
    }, [loadInitial])

    const loadMore = useCallback(async () => {
        const {nextpage: np, loadingMore: lm} = stateRef.current
        if (!np || lm) return
        setLoadingMore(true)
        try {
            const page = await search(query, filter, np)
            setItems(prev => [...prev, ...(page.items || [])])
            setNextpage(page.nextpage || '')
        } catch (e: any) {
            setError(String(e?.message ?? e))
        } finally {
            setLoadingMore(false)
        }
    }, [query, filter])

    useEffect(() => {
        const el = sentinelRef.current
        if (!el) return
        const obs = new IntersectionObserver(entries => {
            if (entries[0]?.isIntersecting) loadMore()
        }, {rootMargin: '400px'})
        obs.observe(el)
        return () => obs.disconnect()
    }, [loadMore])

    return (
        <div>
            <div className="chips-row">
                {FILTERS.map(f => (
                    <button key={f} className={f === filter ? 'chip active' : 'chip'} onClick={() => setFilter(f)}>
                        {t(lang, f)}
                    </button>
                ))}
            </div>
            {error && (
                <div className="error-banner">
                    <span>⚠ {t(lang, 'failedToLoad')} <span className="error-detail">{error}</span></span>
                    <button onClick={loadInitial}>{t(lang, 'retry')}</button>
                </div>
            )}
            {loading ? (
                <div className="loading-text">{t(lang, 'loading')}</div>
            ) : (
                <>
                    <div className="search-results">
                        {items.map((item, i) => {
                            const key = `${item.type}-${item.url}-${i}`
                            if (item.type === 'channel') {
                                const cid = channelIdFromUrl(item.url) || item.url
                                return (
                                    <div className="search-row channel-row" key={key} onClick={() => onChannel(cid)}>
                                        {item.thumbnail && <img className="channel-row-avatar" src={item.thumbnail} alt="" loading="lazy"/>}
                                        <div>
                                            <div className="search-row-title">{item.title} {item.uploaderVerified ? '✓' : ''}</div>
                                            <div className="video-stats">
                                                {formatViews(item.subscriberCount)} {t(lang, 'subscribers')}
                                                {item.videos > 0 ? ` • ${formatViews(item.videos)} ${t(lang, 'videos').toLowerCase()}` : ''}
                                            </div>
                                        </div>
                                    </div>
                                )
                            }
                            if (item.type === 'playlist') {
                                const pid = playlistIdFromUrl(item.url) || item.url
                                return (
                                    <div className="search-row" key={key} onClick={() => onPlaylist(pid)}>
                                        <div className="search-thumb-wrap">
                                            {item.thumbnail && <img className="search-thumb" src={item.thumbnail} alt="" loading="lazy"/>}
                                        </div>
                                        <div>
                                            <div className="search-row-title">{item.title}</div>
                                            <div className="video-stats">
                                                {item.uploaderName}{item.videos > 0 ? ` • ${formatViews(item.videos)} ${t(lang, 'videos').toLowerCase()}` : ''}
                                            </div>
                                        </div>
                                    </div>
                                )
                            }
                            const vid = videoIdFromUrl(item.url)
                            return (
                                <div className="search-row" key={key} onClick={() => vid && onOpen(vid)}>
                                    <div className="search-thumb-wrap">
                                        {item.thumbnail && <img className="search-thumb" src={item.thumbnail} alt="" loading="lazy"/>}
                                        <span className="duration-badge">{formatDuration(item.duration)}</span>
                                    </div>
                                    <div>
                                        <div className="search-row-title">{item.title}</div>
                                        <div className="video-stats">
                                            {formatViews(item.views)}{item.uploadedDate ? ` • ${item.uploadedDate}` : ''}
                                        </div>
                                        {item.uploaderName && (
                                            <div
                                                className="video-channel"
                                                onClick={e => {
                                                    e.stopPropagation()
                                                    const cid = channelIdFromUrl(item.uploaderUrl)
                                                    if (cid) onChannel(cid)
                                                }}
                                            >
                                                {item.uploaderAvatar && <img className="channel-avatar small" src={item.uploaderAvatar} alt="" loading="lazy"/>}
                                                {item.uploaderName}{item.uploaderVerified ? ' ✓' : ''}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                    {items.length === 0 && !error && <div className="loading-text">{t(lang, 'noResults')}</div>}
                    <div ref={sentinelRef}/>
                    {loadingMore && <div className="loading-text">{t(lang, 'loading')}</div>}
                </>
            )}
        </div>
    )
}
