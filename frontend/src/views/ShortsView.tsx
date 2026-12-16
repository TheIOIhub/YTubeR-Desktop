import {useCallback, useEffect, useRef, useState} from 'react'
import Player from '../components/Player'
import {getChannelShorts, getHome, getStreams, getSubscriptions, isSubscribed, toggleSubscription, type main} from '../api'
import {t, type Lang} from '../i18n'
import {channelIdFromUrl, videoIdFromUrl} from '../lib/ids'

export interface ShortsViewProps {
    initialVideoId?: string
    lang: Lang
    region: string
    onOpenWatch: (videoId: string) => void
    onChannel: (channelId: string) => void
}

function interleave(lists: main.StreamItem[][]): main.StreamItem[] {
    const out: main.StreamItem[] = []
    const seen = new Set<string>()
    const maxLen = Math.max(0, ...lists.map(l => l.length))
    for (let i = 0; i < maxLen; i++) {
        for (const list of lists) {
            const item = list[i]
            if (!item) continue
            const id = videoIdFromUrl(item.url) || item.url
            if (seen.has(id)) continue
            seen.add(id)
            out.push(item)
        }
    }
    return out
}

interface ShortPlayerProps {
    item: main.StreamItem
    nearActive: boolean
    muted: boolean
    lang: Lang
    onToggleMute: () => void
    onOpenWatch: (id: string) => void
    onChannel: (id: string) => void
    onEndedAdvance: () => void
}

function ShortPlayer({item, nearActive, muted, lang, onToggleMute, onOpenWatch, onChannel, onEndedAdvance}: ShortPlayerProps) {
    const [streams, setStreams] = useState<main.Streams | null>(null)
    const [like, setLike] = useState<'like' | 'dislike' | null>(null)
    const [subscribed, setSubscribed] = useState(false)
    const videoId = videoIdFromUrl(item.url) || item.url
    const channelId = channelIdFromUrl(item.uploaderUrl)

    useEffect(() => {
        if (!nearActive || streams || !videoId) return
        let cancelled = false
        getStreams(videoId)
            .then(s => { if (!cancelled) setStreams(s) })
            .catch(() => { if (!cancelled) setStreams(null) })
        return () => { cancelled = true }
    }, [nearActive, streams, videoId])

    useEffect(() => {
        if (!channelId) return
        isSubscribed(channelId).then(v => setSubscribed(!!v)).catch(() => {})
    }, [channelId])

    const toggleSub = async () => {
        if (!channelId) return
        const prev = subscribed
        setSubscribed(!prev)
        try {
            const now = await toggleSubscription({
                channelId,
                name: item.uploaderName || '',
                avatarUrl: item.uploaderAvatar || '',
                url: item.uploaderUrl || '',
            })
            setSubscribed(!!now)
        } catch {
            setSubscribed(prev)
        }
    }

    return (
        <div className="short-card">
            {nearActive && streams ? (
                <Player
                    streams={streams}
                    autoplay
                    muted={muted}
                    segments={[]}
                    onEnded={onEndedAdvance}
                    onRetry={() => setStreams(null)}
                />
            ) : (
                <div className="short-thumb">
                    {item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"/>}
                </div>
            )}
            <div className="short-overlay">
                <div className="short-title">{item.title}</div>
                {item.uploaderName && (
                    <div className="short-channel" onClick={() => channelId && onChannel(channelId)}>
                        {item.uploaderAvatar && <img className="channel-avatar small" src={item.uploaderAvatar} alt=""/>}
                        {item.uploaderName}
                    </div>
                )}
            </div>
            <div className="short-rail">
                <button className={like === 'like' ? 'active' : ''} title={t(lang, 'like')} onClick={() => setLike(like === 'like' ? null : 'like')}>👍</button>
                <button className={like === 'dislike' ? 'active' : ''} title={t(lang, 'dislike')} onClick={() => setLike(like === 'dislike' ? null : 'dislike')}>👎</button>
                {channelId && (
                    <button className="short-subscribe" onClick={toggleSub}>
                        {subscribed ? t(lang, 'subscribed') : t(lang, 'subscribe')}
                    </button>
                )}
                <button title={t(lang, 'open')} onClick={() => onOpenWatch(videoId)}>⤢</button>
                <button title={muted ? t(lang, 'unmute') : t(lang, 'mute')} onClick={onToggleMute}>{muted ? '🔇' : '🔊'}</button>
            </div>
        </div>
    )
}

export default function ShortsView({initialVideoId, lang, region, onOpenWatch, onChannel}: ShortsViewProps) {
    const [items, setItems] = useState<main.StreamItem[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [activeIndex, setActiveIndex] = useState(0)
    const [muted, setMuted] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)
    const continuationsRef = useRef<Map<string, string>>(new Map())
    const channelIdsRef = useRef<string[]>([])

    const fetchBatch = useCallback(async (ids: string[], continuations: Map<string, string>) => {
        const lists: main.StreamItem[][] = []
        // small concurrency batches
        for (let i = 0; i < ids.length; i += 6) {
            const batch = ids.slice(i, i + 6)
            const results = await Promise.allSettled(batch.map(id => getChannelShorts(id, continuations.get(id) || '')))
            results.forEach((res, j) => {
                const id = batch[j]
                if (res.status === 'fulfilled' && res.value) {
                    const page = res.value as unknown as main.ChannelShortsPage
                    const pageItems = page.items || []
                    if (pageItems.length > 0) lists.push(pageItems)
                    if (page.nextpage) continuationsRef.current.set(id, page.nextpage)
                    else continuationsRef.current.delete(id)
                }
            })
        }
        return interleave(lists)
    }, [])

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            setLoading(true)
            setError(null)
            try {
                const channelIds: string[] = []
                const seenChannels = new Set<string>()
                const addChannel = (id: string | null) => {
                    if (id && !seenChannels.has(id) && channelIds.length < 18) {
                        seenChannels.add(id)
                        channelIds.push(id)
                    }
                }
                try {
                    const subs = await getSubscriptions()
                    ;(subs || []).forEach(s => addChannel(s.channelId))
                } catch { /* ignore */ }
                try {
                    const home = (await getHome(region, 'all')) || []
                    home.forEach(it => addChannel(channelIdFromUrl(it.uploaderUrl)))
                } catch { /* ignore */ }

                channelIdsRef.current = channelIds
                const merged = await fetchBatch(channelIds, new Map())
                if (cancelled) return

                let finalItems = merged
                if (initialVideoId) {
                    try {
                        const s = await getStreams(initialVideoId)
                        const first: main.StreamItem = {
                            url: '/watch?v=' + initialVideoId,
                            title: s.title || '', thumbnail: s.thumbnailUrl || '',
                            uploaderName: s.uploader || '', uploaderUrl: s.uploaderUrl || '',
                            uploaderAvatar: s.uploaderAvatar || '', uploadedDate: '', uploaded: 0,
                            duration: s.duration || 0, views: s.views || 0,
                            uploaderVerified: !!s.uploaderVerified, shortDescription: '', isShort: true,
                        } as main.StreamItem
                        finalItems = [first, ...merged.filter(m => (videoIdFromUrl(m.url) || m.url) !== initialVideoId)]
                    } catch { /* ignore */ }
                }
                setItems(finalItems)
                setActiveIndex(0)
            } catch (e: any) {
                if (!cancelled) setError(String(e?.message ?? e))
            } finally {
                if (!cancelled) setLoading(false)
            }
        })()
        return () => { cancelled = true }
    }, [region, initialVideoId, fetchBatch])

    // Track the visible short (>=60% visible) via IntersectionObserver on the scroll container.
    useEffect(() => {
        const container = containerRef.current
        if (!container) return
        const children = Array.from(container.querySelectorAll<HTMLElement>('[data-short-index]'))
        if (children.length === 0) return
        const obs = new IntersectionObserver(entries => {
            for (const en of entries) {
                if (en.intersectionRatio >= 0.6) {
                    setActiveIndex(Number((en.target as HTMLElement).dataset.shortIndex || 0))
                }
            }
        }, {root: container, threshold: [0.6]})
        children.forEach(c => obs.observe(c))
        return () => obs.disconnect()
    }, [items])

    const advance = useCallback(() => {
        const container = containerRef.current
        const next = container?.querySelector<HTMLElement>(`[data-short-index="${activeIndex + 1}"]`)
        next?.scrollIntoView({behavior: 'smooth'})
    }, [activeIndex])

    const loadMore = async () => {
        if (loadingMore) return
        const ids = channelIdsRef.current.filter(id => continuationsRef.current.has(id)).slice(0, 6)
        if (ids.length === 0) return
        setLoadingMore(true)
        try {
            const merged = await fetchBatch(ids, continuationsRef.current)
            setItems(prev => {
                const seen = new Set(prev.map(i => videoIdFromUrl(i.url) || i.url))
                return [...prev, ...merged.filter(m => !seen.has(videoIdFromUrl(m.url) || m.url))]
            })
        } catch { /* ignore */ } finally {
            setLoadingMore(false)
        }
    }

    if (loading) return <div className="loading-text">{t(lang, 'loading')}</div>
    if (error) {
        return (
            <div className="error-banner">
                <span>⚠ {t(lang, 'failedToLoad')} <span className="error-detail">{error}</span></span>
                <button onClick={() => window.location.reload()}>{t(lang, 'retry')}</button>
            </div>
        )
    }
    if (items.length === 0) return <div className="loading-text">{t(lang, 'noResults')}</div>

    return (
        <div>
            <div className="shorts-container" ref={containerRef}>
                {items.map((item, i) => (
                    <div className="shorts-item" data-short-index={i} key={`${videoIdFromUrl(item.url) || item.url}-${i}`}>
                        <ShortPlayer
                            item={item}
                            nearActive={Math.abs(i - activeIndex) <= 1}
                            muted={muted}
                            lang={lang}
                            onToggleMute={() => setMuted(m => !m)}
                            onOpenWatch={onOpenWatch}
                            onChannel={onChannel}
                            onEndedAdvance={advance}
                        />
                    </div>
                ))}
            </div>
            <button className="load-more-btn" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? t(lang, 'loading') : t(lang, 'loadMore')}
            </button>
        </div>
    )
}
