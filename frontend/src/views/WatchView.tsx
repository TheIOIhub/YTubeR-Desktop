import {useCallback, useEffect, useRef, useState} from 'react'
import Player from '../components/Player'
import Comments from '../components/Comments'
import VideoGrid from '../components/VideoGrid'
import {addHistory, getPlaylist, getSegments, getStreams, isSubscribed, toggleSubscription, type main} from '../api'
import {t, type Lang} from '../i18n'
import {formatViews} from '../lib/format'
import {channelIdFromUrl, nextInQueue, videoIdFromUrl} from '../lib/ids'

export interface WatchSettings {
    autoplay: boolean
    sponsorBlockEnabled: boolean
    sponsorBlockCategories: string[]
}

export interface WatchViewProps {
    videoId: string
    playlistId?: string
    queue?: string[]
    lang: Lang
    settings: WatchSettings
    onOpen: (videoId: string, playlistId?: string, queue?: string[]) => void
    onChannel: (channelId: string) => void
}

export default function WatchView({videoId, playlistId, queue, lang, settings, onOpen, onChannel}: WatchViewProps) {
    const [streams, setStreams] = useState<main.Streams | null>(null)
    const [segments, setSegments] = useState<main.Segment[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [retryKey, setRetryKey] = useState(0)
    const [subscribed, setSubscribed] = useState(false)
    const [likeState, setLikeState] = useState<'like' | 'dislike' | null>(null)
    const [playlistItems, setPlaylistItems] = useState<main.StreamItem[] | null>(null)
    const historyRecordedRef = useRef<string>('')

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        setLikeState(null)
        try {
            const s = await getStreams(videoId)
            setStreams(s)
            if (settings.sponsorBlockEnabled) {
                getSegments(videoId, settings.sponsorBlockCategories && settings.sponsorBlockCategories.length > 0 ? settings.sponsorBlockCategories : ['sponsor'])
                    .then(segs => setSegments((segs || []) as any))
                    .catch(() => setSegments([]))
            } else {
                setSegments([])
            }
        } catch (e: any) {
            setError(String(e?.message ?? e))
        } finally {
            setLoading(false)
        }
    }, [videoId, settings.sponsorBlockEnabled, settings.sponsorBlockCategories])

    useEffect(() => {
        historyRecordedRef.current = ''
        load()
    }, [load, retryKey, videoId])

    // Playlist context: fetch ordered items for the Up-next panel + autoplay order.
    useEffect(() => {
        if (!playlistId) {
            setPlaylistItems(null)
            return
        }
        let cancelled = false
        getPlaylist(playlistId, '')
            .then(pl => {
                if (!cancelled) setPlaylistItems(pl.relatedStreams || [])
            })
            .catch(() => { if (!cancelled) setPlaylistItems(null) })
        return () => { cancelled = true }
    }, [playlistId])

    const channelId = streams ? channelIdFromUrl(streams.uploaderUrl) : null

    useEffect(() => {
        if (!channelId) return
        isSubscribed(channelId)
            .then(v => setSubscribed(!!v))
            .catch(() => setSubscribed(false))
    }, [channelId])

    const handleFirstPlay = useCallback(() => {
        if (!streams || historyRecordedRef.current === videoId) return
        historyRecordedRef.current = videoId
        addHistory({
            videoId,
            title: streams.title || '',
            thumbnail: streams.thumbnailUrl || '',
            uploaderName: streams.uploader || '',
            uploaderUrl: streams.uploaderUrl || '',
            duration: streams.duration || 0,
            views: streams.views || 0,
            watchedAt: Date.now(),
        }).catch(() => {})
    }, [streams, videoId])

    const handleToggleSubscribe = async () => {
        if (!streams || !channelId) return
        const prev = subscribed
        setSubscribed(!prev)
        try {
            const now = await toggleSubscription({
                channelId,
                name: streams.uploader || '',
                avatarUrl: streams.uploaderAvatar || '',
                url: streams.uploaderUrl || '',
            })
            setSubscribed(!!now)
        } catch {
            setSubscribed(prev)
        }
    }

    const playlistIds = playlistItems
        ? playlistItems.map(i => videoIdFromUrl(i.url) || i.url)
        : queue

    const playNext = useCallback(() => {
        if (!settings.autoplay) return
        const fromQueue = nextInQueue(playlistIds, videoId)
        if (fromQueue) {
            onOpen(fromQueue, playlistId, queue)
            return
        }
        const next = (streams?.relatedStreams || []).find(i => (videoIdFromUrl(i.url) || i.url) !== videoId)
        const nextId = next ? videoIdFromUrl(next.url) : null
        if (nextId) onOpen(nextId, playlistId, queue)
    }, [settings.autoplay, playlistIds, queue, videoId, streams, playlistId, onOpen])

    if (loading) {
        return <div className="loading-text">{t(lang, 'loading')}</div>
    }
    if (error || !streams) {
        return (
            <div className="error-banner">
                <span>⚠ {t(lang, 'failedToLoad')} {error && <span className="error-detail">{error}</span>}</span>
                <button onClick={() => setRetryKey(k => k + 1)}>{t(lang, 'retry')}</button>
            </div>
        )
    }

    const related = streams.relatedStreams || []

    return (
        <div className="watch-layout">
            <div className="watch-main">
                <Player
                    streams={streams}
                    autoplay={settings.autoplay}
                    segments={(segments || []) as any}
                    onEnded={playNext}
                    onRetry={() => setRetryKey(k => k + 1)}
                    onFirstPlay={handleFirstPlay}
                />
                <h1 className="watch-title">{streams.title}</h1>
                <div className="watch-channel-row">
                    <div className="watch-channel-info" onClick={() => channelId && onChannel(channelId)}>
                        {streams.uploaderAvatar && <img className="channel-avatar large" src={streams.uploaderAvatar} alt=""/>}
                        <div>
                            <div className="watch-channel-name">{streams.uploader}{streams.uploaderVerified ? ' ✓' : ''}</div>
                            {streams.uploaderSubscriberCount > 0 && (
                                <div className="video-stats">{formatViews(streams.uploaderSubscriberCount)} {t(lang, 'subscribers')}</div>
                            )}
                        </div>
                    </div>
                    <div className="watch-actions">
                        <div className="like-dislike">
                            <button
                                className={likeState === 'like' ? 'active' : ''}
                                title={t(lang, 'like')}
                                onClick={() => setLikeState(likeState === 'like' ? null : 'like')}
                            >
                                👍 {streams.likes > 0 ? formatViews(streams.likes) : ''}
                            </button>
                            <button
                                className={likeState === 'dislike' ? 'active' : ''}
                                title={t(lang, 'dislike')}
                                onClick={() => setLikeState(likeState === 'dislike' ? null : 'dislike')}
                            >
                                👎
                            </button>
                        </div>
                        {channelId && (
                            <button
                                className={subscribed ? 'subscribe-btn subscribed' : 'subscribe-btn'}
                                onClick={handleToggleSubscribe}
                            >
                                {subscribed ? t(lang, 'subscribed') : t(lang, 'subscribe')}
                            </button>
                        )}
                    </div>
                </div>
                {streams.description && <div className="description-box">{streams.description}</div>}
                <Comments videoId={videoId} lang={lang} onChannel={onChannel}/>
            </div>
            <aside className="watch-upnext">
                <h3>{t(lang, 'upNext')}</h3>
                {playlistId && playlistItems ? (
                    <VideoGrid
                        items={playlistItems}
                        onOpen={id => onOpen(id, playlistId, playlistIds)}
                        onChannel={onChannel}
                    />
                ) : (
                    <VideoGrid
                        items={related}
                        onOpen={id => onOpen(id, playlistId, queue)}
                        onChannel={onChannel}
                    />
                )}
            </aside>
        </div>
    )
}
