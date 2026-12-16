import {useCallback, useEffect, useRef, useState} from 'react'
import VideoGrid from '../components/VideoGrid'
import {getHome, search, type main} from '../api'
import {t, type Lang} from '../i18n'
import {videoIdFromUrl} from '../lib/ids'

export interface HomeViewProps {
    lang: Lang
    region: string
    onOpen: (videoId: string) => void
    onChannel: (channelId: string) => void
}

const CATEGORIES = ['all', 'music', 'gaming', 'live', 'news', 'travel', 'mixes', 'films', 'wildlife', 'recent'] as const

// Mirrors the backend GetHome category->search-query table (app.go).
const CATEGORY_QUERIES: Record<string, [string, string]> = {
    music: ['music', 'музика'],
    gaming: ['gaming', 'ігри'],
    live: ['live stream', 'прямий ефір'],
    news: ['news', 'новини'],
    travel: ['travel', 'подорожі'],
    mixes: ['mix', 'мікс'],
    films: ['movies', 'фільми'],
    wildlife: ['wildlife', 'жива природа'],
    recent: ['latest videos', 'нові відео'],
}

function queryFor(category: string, region: string): string {
    const pair = CATEGORY_QUERIES[category]
    if (!pair) return category
    return region === 'UA' ? pair[1] : pair[0]
}

function searchItemToStreamItem(it: main.SearchItem): main.StreamItem {
    return {
        url: it.url, title: it.title, thumbnail: it.thumbnail,
        uploaderName: it.uploaderName, uploaderUrl: it.uploaderUrl, uploaderAvatar: it.uploaderAvatar,
        uploadedDate: it.uploadedDate, uploaded: it.uploaded, duration: it.duration, views: it.views,
        uploaderVerified: it.uploaderVerified, shortDescription: '', isShort: it.isShort,
    } as main.StreamItem
}

export default function HomeView({lang, region, onOpen, onChannel}: HomeViewProps) {
    const [category, setCategory] = useState<string>('all')
    const [items, setItems] = useState<main.StreamItem[]>([])
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [nextpage, setNextpage] = useState('')
    const seenRef = useRef<Set<string>>(new Set())
    const sentinelRef = useRef<HTMLDivElement>(null)
    const reqRef = useRef(0)
    const stateRef = useRef({category, nextpage, loadingMore})
    stateRef.current = {category, nextpage, loadingMore}

    const loadInitial = useCallback(async (cat: string) => {
        const req = ++reqRef.current
        setLoading(true)
        setError(null)
        try {
            if (cat === 'all') {
                const list = (await getHome(region, 'all')) || []
                if (req !== reqRef.current) return
                seenRef.current = new Set(list.map(i => videoIdFromUrl(i.url) || i.url))
                setItems(list)
                setNextpage('')
            } else {
                const page = await search(queryFor(cat, region), 'videos', '')
                if (req !== reqRef.current) return
                const converted = (page.items || []).filter(i => i.type === 'stream' || i.type === '').map(searchItemToStreamItem)
                seenRef.current = new Set(converted.map(i => videoIdFromUrl(i.url) || i.url))
                setItems(converted)
                setNextpage(page.nextpage || '')
            }
        } catch (e: any) {
            if (req === reqRef.current) setError(String(e?.message ?? e))
        } finally {
            if (req === reqRef.current) setLoading(false)
        }
    }, [region])

    useEffect(() => {
        loadInitial(category)
    }, [category, loadInitial])

    const loadMore = useCallback(async () => {
        const {category: cat, nextpage: np, loadingMore: lm} = stateRef.current
        if (cat === 'all' || !np || lm) return
        setLoadingMore(true)
        try {
            const page = await search(queryFor(cat, region), 'videos', np)
            const converted = (page.items || []).filter(i => i.type === 'stream' || i.type === '').map(searchItemToStreamItem)
            const fresh = converted.filter(i => {
                const id = videoIdFromUrl(i.url) || i.url
                if (seenRef.current.has(id)) return false
                seenRef.current.add(id)
                return true
            })
            setItems(prev => [...prev, ...fresh])
            setNextpage(page.nextpage || '')
        } catch (e: any) {
            setError(String(e?.message ?? e))
        } finally {
            setLoadingMore(false)
        }
    }, [region])

    useEffect(() => {
        const el = sentinelRef.current
        if (!el) return
        const obs = new IntersectionObserver(entries => {
            if (entries[0]?.isIntersecting) loadMore()
        }, {rootMargin: '400px'})
        obs.observe(el)
        return () => obs.disconnect()
    }, [loadMore])

    const refresh = async () => {
        if (category !== 'all') {
            await loadInitial(category)
            return
        }
        try {
            const list = (await getHome(region, 'all')) || []
            const fresh = list.filter(i => !seenRef.current.has(videoIdFromUrl(i.url) || i.url))
            if (fresh.length === 0) {
                seenRef.current = new Set(list.map(i => videoIdFromUrl(i.url) || i.url))
                setItems(list)
            } else {
                fresh.forEach(i => seenRef.current.add(videoIdFromUrl(i.url) || i.url))
                setItems(fresh)
            }
            setError(null)
        } catch (e: any) {
            setError(String(e?.message ?? e))
        }
    }

    return (
        <div>
            <div className="chips-row">
                {CATEGORIES.map(cat => (
                    <button
                        key={cat}
                        className={cat === category ? 'chip active' : 'chip'}
                        onClick={() => setCategory(cat)}
                    >
                        {t(lang, cat)}
                    </button>
                ))}
                <button className="chip refresh-chip" onClick={refresh} title={t(lang, 'refresh')}>↻ {t(lang, 'refresh')}</button>
            </div>
            {error && (
                <div className="error-banner">
                    <span>⚠ {t(lang, 'failedToLoad')} <span className="error-detail">{error}</span></span>
                    <button onClick={() => loadInitial(category)}>{t(lang, 'retry')}</button>
                </div>
            )}
            {loading ? (
                <div className="loading-text">{t(lang, 'loading')}</div>
            ) : (
                <>
                    <VideoGrid items={items} onOpen={onOpen} onChannel={onChannel}/>
                    {items.length === 0 && !error && <div className="loading-text">{t(lang, 'noResults')}</div>}
                    <div ref={sentinelRef}/>
                    {loadingMore && <div className="loading-text">{t(lang, 'loading')}</div>}
                </>
            )}
        </div>
    )
}
