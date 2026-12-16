import {formatDuration, formatViews} from '../lib/format'
import {channelIdFromUrl, videoIdFromUrl} from '../lib/ids'
import type {main} from '../api'

export interface VideoCardProps {
    item: main.StreamItem
    onOpen: (videoId: string) => void
    onChannel: (channelId: string) => void
}

export default function VideoCard({item, onOpen, onChannel}: VideoCardProps) {
    const videoId = videoIdFromUrl(item.url)
    const channelId = channelIdFromUrl(item.uploaderUrl)
    const isShort = item.isShort || (item.duration > 0 && item.duration <= 60)

    return (
        <div className="video-card" onClick={() => videoId && onOpen(videoId)}>
            <div className="video-thumb-wrap">
                {item.thumbnail && <img className="video-thumb" src={item.thumbnail} alt={item.title || ''} loading="lazy"/>}
                <span className="duration-badge">{formatDuration(item.duration)}</span>
                {isShort && <span className="shorts-badge">⚡ Shorts</span>}
            </div>
            <div className="video-meta">
                {item.uploaderAvatar && (
                    <img
                        className="channel-avatar"
                        src={item.uploaderAvatar}
                        alt=""
                        loading="lazy"
                        onClick={e => {
                            e.stopPropagation()
                            if (channelId) onChannel(channelId)
                        }}
                    />
                )}
                <div className="video-text">
                    <div className="video-title">{item.title}</div>
                    {item.uploaderName && (
                        <div
                            className="video-channel"
                            onClick={e => {
                                e.stopPropagation()
                                if (channelId) onChannel(channelId)
                            }}
                        >
                            {item.uploaderName}{item.uploaderVerified ? ' ✓' : ''}
                        </div>
                    )}
                    <div className="video-stats">
                        {formatViews(item.views)}{item.uploadedDate ? ` • ${item.uploadedDate}` : ''}
                    </div>
                </div>
            </div>
        </div>
    )
}
