export function formatDuration(sec: number): string {
    if (!sec || sec <= 0) return 'LIVE'
    const s = Math.floor(sec)
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const r = s % 60
    const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
    const ss = String(r).padStart(2, '0')
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function formatViews(n: number): string {
    if (!n || n <= 0) return '0'
    const units: Array<[number, string]> = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
    for (const [div, suffix] of units) {
        if (n >= div) {
            const v = n / div
            const str = v >= 100 ? String(Math.floor(v)) : v.toFixed(1).replace(/\.0$/, '')
            return `${str}${suffix}`
        }
    }
    return String(n)
}
