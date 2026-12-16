// Typed wrappers over the generated Wails bindings (frontend/wailsjs).
import {
    AddHistory, AddSearchTerm, ClearHistory, GetChannel, GetComments, GetHistory, GetHome,
    GetPlaylist, GetSearchHistory, GetSegments, GetSettings, GetStreams, GetSubscriptions,
    GetSubscriptionsFeed, GetSuggestions, IsSubscribed, MediaProxyBase, RemoveHistory,
    SaveSettings as SaveSettingsBinding, Search, TestInstance, TestInstanceKind,
    ToggleSubscription, GetChannelShorts,
} from '../wailsjs/go/main/App'
import {main} from '../wailsjs/go/models'

export type {main}

export const getHome = (region: string, category: string) => GetHome(region, category)
export const search = (q: string, filter: string, nextpage: string) => Search(q, filter, nextpage)
export const getSuggestions = (q: string) => GetSuggestions(q)
export const getStreams = (id: string) => GetStreams(id)
export const getComments = (id: string, nextpage: string) => GetComments(id, nextpage)
export const getChannel = (id: string, nextpage: string) => GetChannel(id, nextpage)
export const getPlaylist = (id: string, nextpage: string) => GetPlaylist(id, nextpage)
export const getChannelShorts = (id: string, nextpage: string) => GetChannelShorts(id, nextpage)
export const getSegments = (id: string, categories: string[]) => GetSegments(id, categories)
export const getFeed = (limitPerChannel: number) => GetSubscriptionsFeed(limitPerChannel)
export const getSettings = () => GetSettings()
export const testInstance = (base: string) => TestInstance(base)
export const testInstanceKind = (kind: string, base: string) => TestInstanceKind(kind, base)
export const mediaProxyBase = () => MediaProxyBase()

export function saveSettings(s: main.Settings): Promise<void> {
    return SaveSettingsBinding(new main.Settings(s as any))
}

export const getSubscriptions = () => GetSubscriptions()
export const isSubscribed = (channelID: string) => IsSubscribed(channelID)

export function toggleSubscription(sub: {channelId: string; name: string; avatarUrl: string; url: string}): Promise<boolean> {
    return ToggleSubscription(new main.Subscription(sub as any))
}

export const getHistory = () => GetHistory()

export function addHistory(item: {
    videoId: string; title: string; thumbnail: string; uploaderName: string; uploaderUrl: string;
    duration: number; views: number; watchedAt: number
}): Promise<void> {
    return AddHistory(new main.HistoryItem(item as any))
}

export const removeHistory = (videoID: string) => RemoveHistory(videoID)
export const clearHistory = () => ClearHistory()
export const addSearchTerm = (q: string) => AddSearchTerm(q)
export const getSearchHistory = (): Promise<string[]> => GetSearchHistory() as unknown as Promise<string[]>
