import {useEffect, useRef, useState} from 'react'
import {t, type Lang} from '../i18n'
import {addSearchTerm, getSearchHistory, getSuggestions} from '../api'

export interface TopBarProps {
    lang: Lang
    onSearch: (q: string) => void
    onHome: () => void
    onOpenSettings: () => void
}

export default function TopBar({lang, onSearch, onHome, onOpenSettings}: TopBarProps) {
    const [q, setQ] = useState('')
    const [suggestions, setSuggestions] = useState<string[]>([])
    const [open, setOpen] = useState(false)
    const [highlight, setHighlight] = useState(-1)
    const inputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
        const query = q.trim()
        if (!query) {
            setSuggestions([])
            setHighlight(-1)
            return
        }
        const timer = setTimeout(() => {
            getSuggestions(query)
                .then(list => setSuggestions(Array.isArray(list) ? list.slice(0, 8) : []))
                .catch(() => setSuggestions([]))
        }, 200)
        return () => clearTimeout(timer)
    }, [q])

    const submit = (term: string) => {
        const clean = term.trim()
        if (!clean) return
        setOpen(false)
        setHighlight(-1)
        addSearchTerm(clean).catch(() => {})
        onSearch(clean)
    }

    const showHistory = () => {
        if (q.trim()) return
        getSearchHistory()
            .then(list => {
                if (list && list.length > 0) {
                    setSuggestions(list.slice(0, 8))
                    setOpen(true)
                }
            })
            .catch(() => {})
    }

    return (
        <header className="topbar">
            <button className="logo" onClick={onHome} title="YTubeR">
                <span className="logo-play"/>
                YTubeR
            </button>
            <div className="search-wrap">
                <form
                    className="search-box"
                    onSubmit={e => {
                        e.preventDefault()
                        submit(highlight >= 0 && suggestions[highlight] ? suggestions[highlight] : q)
                    }}
                >
                    <input
                        id="search-input"
                        ref={inputRef}
                        value={q}
                        onChange={e => { setQ(e.target.value); setHighlight(-1) }}
                        onFocus={() => { setOpen(true); showHistory() }}
                        onBlur={() => setTimeout(() => setOpen(false), 120)}
                        onKeyDown={e => {
                            if (e.key === 'ArrowDown') {
                                e.preventDefault()
                                setOpen(true)
                                setHighlight(h => Math.min(h + 1, suggestions.length - 1))
                            } else if (e.key === 'ArrowUp') {
                                e.preventDefault()
                                setHighlight(h => Math.max(h - 1, -1))
                            } else if (e.key === 'Escape') {
                                setOpen(false)
                            }
                        }}
                        placeholder={t(lang, 'searchPlaceholder')}
                        aria-label={t(lang, 'searchPlaceholder')}
                        autoComplete="off"
                    />
                    <button type="submit" aria-label={t(lang, 'searchPlaceholder')}>🔍</button>
                </form>
                {open && suggestions.length > 0 && (
                    <ul className="suggestions">
                        {suggestions.map((s, i) => (
                            <li
                                key={`${s}-${i}`}
                                className={i === highlight ? 'highlight' : ''}
                                onMouseDown={e => { e.preventDefault(); setQ(s); submit(s) }}
                                onMouseEnter={() => setHighlight(i)}
                            >
                                🔍 {s}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <button className="icon-btn" onClick={onOpenSettings} title={t(lang, 'settings')} aria-label={t(lang, 'settings')}>⚙</button>
        </header>
    )
}
