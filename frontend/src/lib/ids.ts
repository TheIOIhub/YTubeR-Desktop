export function videoIdFromUrl(url: string | null | undefined): string | null {
    if (!url) return null
    const m =
        url.match(/[?&]v=([A-Za-z0-9_-]+)/) ||
        url.match(/\/shorts\/([A-Za-z0-9_-]+)/) ||
        url.match(/\/live\/([A-Za-z0-9_-]+)/) ||
        url.match(/youtu\.be\/([A-Za-z0-9_-]+)/)
    return m ? m[1] : null
}

export function channelIdFromUrl(url: string | null | undefined): string | null {
    if (!url) return null
    const m = url.match(/\/channel\/([^/?#]+)/)
    return m ? m[1] : null
}

export function playlistIdFromUrl(url: string | null | undefined): string | null {
    if (!url) return null
    const m = url.match(/[?&]list=([A-Za-z0-9_-]+)/)
    return m ? m[1] : null
}

export function nextInQueue(queue: string[] | undefined, currentId: string): string | null {
    if (!queue || queue.length === 0) return null
    const i = queue.indexOf(currentId)
    if (i < 0 || i + 1 >= queue.length) return null
    return queue[i + 1]
}
