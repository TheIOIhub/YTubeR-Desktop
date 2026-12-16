import {useCallback, useEffect, useState} from 'react'
import VideoGrid from '../components/VideoGrid'
import {getChannel, getChannelShorts, isSubscribed, toggleSubscription, type main} from '../api'
import {t, type Lang} from '../i18n'
import {formatViews} from '../lib/format'

export interface ChannelViewProps {
    channelId: string
    lang: Lang
    onOpen: (videoId: string) => void
    onChannel: (channelId: string) => void
}

export default function ChannelView({channelId, lang, onOpen, onChannel}: ChannelViewProps) {
    const [channel, setChannel] = useState<main.Channel | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [tab, setTab] = useState<'videos' | 'shorts'>('videos')
    const [videos, setVideos] = useState<main.StreamItem[]>([])
    const [videosNext, setVideosNext] = useState('')
    const [shorts, setShorts] = useState<main.StreamItem[]>([])
    const [shortsNext, setShortsNext] = useState('')
    const [shortsLoaded, setShortsLoaded] = useState(false)
    const [loadingMore, setLoadingMore] = useState(false)
    const [subscribed, setSubscribed] = useState(false)
    const [expanded, setExpanded] = useState(false)

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const ch = await getChannel(channelId, '')
            setChannel(ch)
            setVideos(ch.relatedStreams || [])
            setVideosNext(ch.nextpage || '')
            isSubscribed(channelId).then(v => setSubscribed(!!v)).catch(() => {})
            // Eagerly probe the Shorts tab so we can hide it when unsupported/empty.
            getChannelShorts(channelId, '')
                .then(page => {
                    setShorts(Array.isArray(page?.items) ? page.items : [])
                    setShortsNext(page?.nextpage || '')
                    setShortsLoaded(true)
                })
                .catch(() => { setShorts([]); setShortsLoaded(true) })
        } catch (e: any) {
            setError(String(e?.message ?? e))
        } finally {
            setLoading(false)
        }
    }, [channelId])

    useEffect(() => {
        setTab('videos')
        setShortsLoaded(false)
        setShorts([])
        load()
    }, [load])

    const loadMoreVideos = async () => {
        if (!videosNext || loadingMore) return
        setLoadingMore(true)
        try {
            const ch = await getChannel(channelId, videosNext)
            setVideos(prev => [...prev, ...(ch.relatedStreams || [])])
            setVideosNext(ch.nextpage || '')
        } catch { /* keep current list */ } finally {
            setLoadingMore(false)
        }
    }

    const loadMoreShorts = async () => {
        if (!shortsNext || loadingMore) return
        setLoadingMore(true)
        try {
            const page = await getChannelShorts(channelId, shortsNext)
            setShorts(prev => [...prev, ...(Array.isArray(page?.items) ? page.items : [])])
            setShortsNext(page?.nextpage || '')
        } catch { /* keep current list */ } finally {
            setLoadingMore(false)
        }
    }

    const toggleSub = async () => {
        if (!channel) return
        const prev = subscribed
        setSubscribed(!prev)
        try {
            const now = await toggleSubscription({
                channelId,
                name: channel.name || '',
                avatarUrl: channel.avatarUrl || '',
                url: '/channel/' + channelId,
            })
            setSubscribed(!!now)
        } catch {
            setSubscribed(prev)
        }
    }

    if (loading) return <div className="loading-text">{t(lang, 'loading')}</div>
    if (error || !channel) {
        return (
            <div className="error-banner">
                <span>⚠ {t(lang, 'failedToLoad')} {error && <span className="error-detail">{error}</span>}</span>
                <button onClick={load}>{t(lang, 'retry')}</button>
            </div>
        )
    }

    const showShortsTab = !shortsLoaded || shorts.length > 0
    const activeItems = tab === 'videos' ? videos : shorts
    const hasMore = tab === 'videos' ? !!videosNext : !!shortsNext

    return (
        <div>
            {channel.bannerUrl && <img className="channel-banner" src={channel.bannerUrl} alt=""/>}
            <div className="channel-header">
                {channel.avatarUrl && <img className="channel-page-avatar" src={channel.avatarUrl} alt=""/>}
                <div className="channel-header-info">
                    <h2>{channel.name}{channel.verified ? ' ✓' : ''}</h2>
                    {channel.subscriberCount > 0 && (
                        <div className="video-stats">{formatViews(channel.subscriberCount)} {t(lang, 'subscribers')}</div>
                    )}
                    {channel.description && (
                        <div className="channel-desc">
                            <span className={expanded ? '' : 'clamped'}>{channel.description}</span>
                            <button className="link-btn" onClick={() => setExpanded(e => !e)}>
                                {expanded ? t(lang, 'less') : t(lang, 'more')}
                            </button>
                        </div>
                    )}
                </div>
                <button className={subscribed ? 'subscribe-btn subscribed' : 'subscribe-btn'} onClick={toggleSub}>
                    {subscribed ? t(lang, 'subscribed') : t(lang, 'subscribe')}
                </button>
            </div>
            <div className="chips-row">
                <button className={tab === 'videos' ? 'chip active' : 'chip'} onClick={() => setTab('videos')}>{t(lang, 'videos')}</button>
                {showShortsTab && (
                    <button className={tab === 'shorts' ? 'chip active' : 'chip'} onClick={() => setTab('shorts')}>{t(lang, 'shorts')}</button>
                )}
            </div>
            <VideoGrid items={activeItems} onOpen={onOpen} onChannel={onChannel}/>
            {activeItems.length === 0 && <div className="loading-text">{t(lang, 'noResults')}</div>}
            {hasMore && (
                <button className="load-more-btn" onClick={tab === 'videos' ? loadMoreVideos : loadMoreShorts} disabled={loadingMore}>
                    {loadingMore ? t(lang, 'loading') : t(lang, 'loadMore')}
                </button>
            )}
        </div>
    )
}
