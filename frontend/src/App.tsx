import {useEffect, useState} from 'react'
import './App.css'
import TopBar from './components/TopBar'
import Sidebar from './components/Sidebar'
import {getSettings, type main} from './api'
import {t, type Lang} from './i18n'
import HomeView from './views/HomeView'
import SearchView from './views/SearchView'
import WatchView from './views/WatchView'
import ShortsView from './views/ShortsView'
import ChannelView from './views/ChannelView'
import SubscriptionsView from './views/SubscriptionsView'
import HistoryView from './views/HistoryView'
import PlaylistView from './views/PlaylistView'

export type View =
    | {name: 'home'}
    | {name: 'search'; query: string}
    | {name: 'watch'; videoId: string; playlistId?: string; queue?: string[]}
    | {name: 'shorts'; videoId?: string}
    | {name: 'channel'; channelId: string}
    | {name: 'subscriptions'}
    | {name: 'history'}
    | {name: 'playlist'; playlistId: string}
    | {name: 'settings'}

function viewForName(name: string): View {
    switch (name) {
        case 'shorts': return {name: 'shorts'}
        case 'subscriptions': return {name: 'subscriptions'}
        case 'history': return {name: 'history'}
        case 'settings': return {name: 'settings'}
        default: return {name: 'home'}
    }
}

function Placeholder({title}: {title: string}) {
    return <div><h2>{title}</h2></div>
}

export default function App() {
    const [settings, setSettings] = useState<main.Settings | null>(null)
    const lang: Lang = settings?.language === 'ua' ? 'ua' : 'en'
    const region = settings?.region || 'US'
    const [stack, setStack] = useState<View[]>([{name: 'home'}])
    const current = stack[stack.length - 1]

    useEffect(() => {
        let cancelled = false
        getSettings()
            .then(s => {
                if (cancelled || !s) return
                setSettings(s)
                if (s.startPage === 'subscriptions') setStack([{name: 'subscriptions'}])
            })
            .catch(() => { /* defaults stay */ })
        return () => { cancelled = true }
    }, [])

    const navigateTop = (view: View) => setStack([view])
    const pushView = (view: View) => setStack(prev => [...prev, view])
    const back = () => setStack(prev => (prev.length > 1 ? prev.slice(0, -1) : prev))

    const openWatch = (videoId: string, playlistId?: string, queue?: string[]) => pushView({name: 'watch', videoId, playlistId, queue})
    const openChannel = (channelId: string) => pushView({name: 'channel', channelId})
    const openPlaylist = (playlistId: string) => pushView({name: 'playlist', playlistId})

    // Real views are mounted here by later tasks; placeholders keep the shell compiling.
    let content: React.ReactNode
    switch (current.name) {
        case 'home': content = <HomeView lang={lang} region={region} onOpen={openWatch} onChannel={openChannel}/>; break
        case 'search': content = <SearchView query={current.query} lang={lang} onOpen={openWatch} onChannel={openChannel} onPlaylist={openPlaylist}/>; break
        case 'watch': content = (
            <WatchView
                videoId={current.videoId}
                playlistId={current.playlistId}
                queue={current.queue}
                lang={lang}
                settings={{
                    autoplay: settings?.autoplay ?? true,
                    sponsorBlockEnabled: settings?.sponsorBlockEnabled ?? true,
                    sponsorBlockCategories: settings?.sponsorBlockCategories && settings.sponsorBlockCategories.length > 0 ? settings.sponsorBlockCategories : ['sponsor'],
                }}
                onOpen={openWatch}
                onChannel={openChannel}
            />
        ); break
        case 'shorts': content = <ShortsView initialVideoId={current.videoId} lang={lang} region={region} onOpenWatch={id => openWatch(id)} onChannel={openChannel}/>; break
        case 'channel': content = <ChannelView channelId={current.channelId} lang={lang} onOpen={id => openWatch(id)} onChannel={openChannel}/>; break
        case 'subscriptions': content = <SubscriptionsView lang={lang} onOpen={id => openWatch(id)} onChannel={openChannel} onHome={() => navigateTop({name: 'home'})}/>; break
        case 'history': content = <HistoryView lang={lang} onOpen={id => openWatch(id)}/>; break
        case 'playlist': content = <PlaylistView playlistId={current.playlistId} lang={lang} onOpenInPlaylist={(id, pid, q) => openWatch(id, pid, q)}/>; break
        case 'settings': content = <Placeholder title={t(lang, 'settings')}/>; break
    }

    return (
        <div className="app-shell" data-lang={lang} data-region={region}>
            <TopBar
                lang={lang}
                onSearch={q => pushView({name: 'search', query: q})}
                onHome={() => navigateTop({name: 'home'})}
                onOpenSettings={() => navigateTop({name: 'settings'})}
            />
            <div className="layout">
                <Sidebar lang={lang} current={current.name} onNavigate={name => navigateTop(viewForName(name))}/>
                <main className="content">
                    {stack.length > 1 && (
                        <button className="back-btn" onClick={back}>← {t(lang, 'back')}</button>
                    )}
                    {content}
                </main>
            </div>
        </div>
    )
}
