import {useState} from 'react'
import {t, type Lang} from '../i18n'

export interface TopBarProps {
    lang: Lang
    onSearch: (q: string) => void
    onHome: () => void
    onOpenSettings: () => void
}

export default function TopBar({lang, onSearch, onHome, onOpenSettings}: TopBarProps) {
    const [q, setQ] = useState('')
    return (
        <header className="topbar">
            <button className="logo" onClick={onHome} title="YTubeR">
                <span className="logo-play"/>
                YTubeR
            </button>
            <form
                className="search-box"
                onSubmit={e => {
                    e.preventDefault()
                    const query = q.trim()
                    if (query) onSearch(query)
                }}
            >
                <input
                    value={q}
                    onChange={e => setQ(e.target.value)}
                    placeholder={t(lang, 'searchPlaceholder')}
                    aria-label={t(lang, 'searchPlaceholder')}
                />
                <button type="submit" aria-label={t(lang, 'searchPlaceholder')}>🔍</button>
            </form>
            <button className="icon-btn" onClick={onOpenSettings} title={t(lang, 'settings')} aria-label={t(lang, 'settings')}>⚙</button>
        </header>
    )
}
