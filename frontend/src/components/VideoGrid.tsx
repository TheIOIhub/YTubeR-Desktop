import VideoCard from './VideoCard'
import type {main} from '../api'
import {videoIdFromUrl} from '../lib/ids'

export interface VideoGridProps {
    items: main.StreamItem[]
    onOpen: (videoId: string) => void
    onChannel: (channelId: string) => void
}

export default function VideoGrid({items, onOpen, onChannel}: VideoGridProps) {
    return (
        <div className="video-grid">
            {items.map((item, i) => (
                <VideoCard key={`${videoIdFromUrl(item.url) || item.url}-${i}`} item={item} onOpen={onOpen} onChannel={onChannel}/>
            ))}
        </div>
    )
}
