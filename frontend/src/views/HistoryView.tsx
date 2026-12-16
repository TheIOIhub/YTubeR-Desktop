import {useCallback, useEffect, useState} from 'react'
import {clearHistory, getHistory, removeHistory, type main} from '../api'
import {t, type Lang} from '../i18n'
import {formatDuration, formatViews} from '../lib/format'

export interface HistoryViewProps {
    lang: Lang
    onOpen: (videoId: string) => void
}

export default function HistoryView({lang, onOpen}: HistoryViewProps) {
    const [items, setItems] = useState<main.HistoryItem[]>([])
    const [loading, setLoading] = useState(true)
    const [confirmClear, setConfirmClear] = useState(false)

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const h = await getHistory()
            setItems(h || [])
        } catch {
            setItems([])
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        load()
    }, [load])

    const remove = async (videoID: string) => {
        setItems(prev => prev.filter(i => i.videoId !== videoID))
        try { await removeHistory(videoID) } catch { /* local state already updated */ }
    }

    const clear = async () => {
        if (!confirmClear) {
            setConfirmClear(true)
            return
        }
        setItems([])
        setConfirmClear(false)
        try { await clearHistory() } catch { /* ignore */ }
    }

    if (loading) return <div className="loading-text">{t(lang, 'loading')}</div>
    if (items.length === 0) return <div className="loading-text">{t(lang, 'noHistory')}</div>

    return (
        <div>
            <div className="history-header">
                <button className="chip" onClick={clear}>
                    {confirmClear ? t(lang, 'clearConfirm') : `🗑 ${t(lang, 'clearHistory')}`}
                </button>
            </div>
            <div className="history-list">
                {items.map(item => (
                    <div className="history-row" key={item.videoId} onClick={() => onOpen(item.videoId)}>
                        <div className="search-thumb-wrap small">
                            {item.thumbnail && <img className="search-thumb" src={item.thumbnail} alt="" loading="lazy"/>}
                            <span className="duration-badge">{formatDuration(item.duration)}</span>
                        </div>
                        <div className="history-info">
                            <div className="search-row-title">{item.title}</div>
                            <div className="video-stats">
                                {item.uploaderName}{item.views > 0 ? ` • ${formatViews(item.views)}` : ''}
                                {item.watchedAt ? ` • ${new Date(item.watchedAt).toLocaleDateString()}` : ''}
                            </div>
                        </div>
                        <button
                            className="icon-btn remove-btn"
                            title={t(lang, 'remove')}
                            onClick={e => { e.stopPropagation(); remove(item.videoId) }}
                        >
                            ✕
                        </button>
                    </div>
                ))}
            </div>
        </div>
    )
}
