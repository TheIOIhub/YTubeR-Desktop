import {useCallback, useEffect, useState} from 'react'
import VideoGrid from '../components/VideoGrid'
import {getFeed, type main} from '../api'
import {t, type Lang} from '../i18n'

export interface SubscriptionsViewProps {
    lang: Lang
    onOpen: (videoId: string) => void
    onChannel: (channelId: string) => void
    onHome: () => void
}

export default function SubscriptionsView({lang, onOpen, onChannel, onHome}: SubscriptionsViewProps) {
    const [items, setItems] = useState<main.StreamItem[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const feed = await getFeed(5)
            setItems(feed || [])
        } catch (e: any) {
            setError(String(e?.message ?? e))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        load()
    }, [load])

    if (loading) return <div className="loading-text">{t(lang, 'loading')}</div>
    if (error) {
        return (
            <div className="error-banner">
                <span>⚠ {t(lang, 'failedToLoad')} <span className="error-detail">{error}</span></span>
                <button onClick={load}>{t(lang, 'retry')}</button>
            </div>
        )
    }
    if (items.length === 0) {
        return (
            <div className="empty-state">
                <p>{t(lang, 'noSubscriptions')}</p>
                <button className="subscribe-btn" onClick={onHome}>{t(lang, 'home')}</button>
            </div>
        )
    }
    return <VideoGrid items={items} onOpen={onOpen} onChannel={onChannel}/>
}
