import {t, type Lang} from '../i18n'

export interface SidebarProps {
    lang: Lang
    current: string
    onNavigate: (name: string) => void
}

const items: Array<{name: string; key: string; icon: string}> = [
    {name: 'home', key: 'home', icon: '🏠'},
    {name: 'shorts', key: 'shorts', icon: '⚡'},
    {name: 'subscriptions', key: 'subscriptions', icon: '📺'},
    {name: 'history', key: 'history', icon: '🕘'},
    {name: 'settings', key: 'settings', icon: '⚙'},
]

export default function Sidebar({lang, current, onNavigate}: SidebarProps) {
    return (
        <nav className="sidebar">
            {items.map(item => (
                <button
                    key={item.name}
                    className={current === item.name ? 'active' : ''}
                    onClick={() => onNavigate(item.name)}
                >
                    {item.icon} {t(lang, item.key)}
                </button>
            ))}
        </nav>
    )
}
