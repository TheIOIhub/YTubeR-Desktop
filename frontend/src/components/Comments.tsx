import {useCallback, useEffect, useState} from 'react'
import {getComments, type main} from '../api'
import {t, type Lang} from '../i18n'
import {formatViews} from '../lib/format'
import {channelIdFromUrl} from '../lib/ids'

export interface CommentsProps {
    videoId: string
    lang: Lang
    onChannel?: (channelId: string) => void
}

export default function Comments({videoId, lang, onChannel}: CommentsProps) {
    const [items, setItems] = useState<main.Comment[]>([])
    const [nextpage, setNextpage] = useState('')
    const [disabled, setDisabled] = useState(false)
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const load = useCallback(async (np: string, append: boolean) => {
        if (append) setLoadingMore(true)
        else setLoading(true)
        setError(null)
        try {
            const page = await getComments(videoId, np)
            if (append) {
                setItems(prev => [...prev, ...(page.comments || [])])
            } else {
                setItems(page.comments || [])
            }
            setNextpage(page.nextpage || '')
            setDisabled(!!page.disabled)
        } catch (e: any) {
            setError(String(e?.message ?? e))
        } finally {
            setLoading(false)
            setLoadingMore(false)
        }
    }, [videoId])

    useEffect(() => {
        setItems([])
        setNextpage('')
        load('', false)
    }, [load])

    return (
        <section className="comments">
            <h3>{t(lang, 'comments')}</h3>
            {loading && <div className="loading-text">{t(lang, 'loading')}</div>}
            {error && (
                <div className="error-banner">
                    <span>⚠ {t(lang, 'failedToLoad')} <span className="error-detail">{error}</span></span>
                    <button onClick={() => load('', false)}>{t(lang, 'retry')}</button>
                </div>
            )}
            {!loading && disabled && <div className="loading-text">{t(lang, 'commentsDisabled')}</div>}
            {!loading && !disabled && (
                <>
                    <div className="comments-list">
                        {items.map((c, i) => {
                            const cid = channelIdFromUrl(c.commentorUrl)
                            return (
                                <div className="comment-row" key={`${c.commentId}-${i}`}>
                                    {c.thumbnail && (
                                        <img
                                            className="channel-avatar"
                                            src={c.thumbnail}
                                            alt=""
                                            loading="lazy"
                                            onClick={() => cid && onChannel?.(cid)}
                                        />
                                    )}
                                    <div className="comment-body">
                                        <div className="comment-author">
                                            <span
                                                className="comment-author-name"
                                                onClick={() => cid && onChannel?.(cid)}
                                            >
                                                {c.author}{c.verified ? ' ✓' : ''}
                                            </span>{' '}
                                            <span className="video-stats">{c.commentedTime}</span>
                                            {c.pinned && <span className="pinned-badge">📌</span>}
                                            {c.channelOwner && <span className="creator-badge">👤</span>}
                                        </div>
                                        <div className="comment-text">{c.commentText}</div>
                                        <div className="comment-likes">👍 {formatViews(c.likeCount)}</div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                    {nextpage && (
                        <button className="load-more-btn" onClick={() => load(nextpage, true)} disabled={loadingMore}>
                            {loadingMore ? t(lang, 'loading') : t(lang, 'loadMore')}
                        </button>
                    )}
                </>
            )}
        </section>
    )
}
