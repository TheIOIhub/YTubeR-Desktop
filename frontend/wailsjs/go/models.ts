export namespace main {
	
	export class StreamItem {
	    url: string;
	    title: string;
	    thumbnail: string;
	    uploaderName: string;
	    uploaderUrl: string;
	    uploaderAvatar: string;
	    uploadedDate: string;
	    uploaded: number;
	    duration: number;
	    views: number;
	    uploaderVerified: boolean;
	    shortDescription: string;
	    isShort: boolean;
	
	    static createFrom(source: any = {}) {
	        return new StreamItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.title = source["title"];
	        this.thumbnail = source["thumbnail"];
	        this.uploaderName = source["uploaderName"];
	        this.uploaderUrl = source["uploaderUrl"];
	        this.uploaderAvatar = source["uploaderAvatar"];
	        this.uploadedDate = source["uploadedDate"];
	        this.uploaded = source["uploaded"];
	        this.duration = source["duration"];
	        this.views = source["views"];
	        this.uploaderVerified = source["uploaderVerified"];
	        this.shortDescription = source["shortDescription"];
	        this.isShort = source["isShort"];
	    }
	}
	export class Channel {
	    id: string;
	    name: string;
	    avatarUrl: string;
	    bannerUrl: string;
	    description: string;
	    subscriberCount: number;
	    verified: boolean;
	    relatedStreams: StreamItem[];
	    nextpage: string;
	
	    static createFrom(source: any = {}) {
	        return new Channel(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.avatarUrl = source["avatarUrl"];
	        this.bannerUrl = source["bannerUrl"];
	        this.description = source["description"];
	        this.subscriberCount = source["subscriberCount"];
	        this.verified = source["verified"];
	        this.relatedStreams = this.convertValues(source["relatedStreams"], StreamItem);
	        this.nextpage = source["nextpage"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Chapter {
	    title: string;
	    start: number;
	    end: number;
	
	    static createFrom(source: any = {}) {
	        return new Chapter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.start = source["start"];
	        this.end = source["end"];
	    }
	}
	export class Comment {
	    author: string;
	    commentId: string;
	    commentText: string;
	    commentedTime: string;
	    commentorUrl: string;
	    thumbnail: string;
	    likeCount: number;
	    hearted: boolean;
	    pinned: boolean;
	    verified: boolean;
	    creatorReplied: boolean;
	    channelOwner: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Comment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.author = source["author"];
	        this.commentId = source["commentId"];
	        this.commentText = source["commentText"];
	        this.commentedTime = source["commentedTime"];
	        this.commentorUrl = source["commentorUrl"];
	        this.thumbnail = source["thumbnail"];
	        this.likeCount = source["likeCount"];
	        this.hearted = source["hearted"];
	        this.pinned = source["pinned"];
	        this.verified = source["verified"];
	        this.creatorReplied = source["creatorReplied"];
	        this.channelOwner = source["channelOwner"];
	    }
	}
	export class CommentsPage {
	    comments: Comment[];
	    nextpage: string;
	    disabled: boolean;
	    commentCount: number;
	
	    static createFrom(source: any = {}) {
	        return new CommentsPage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.comments = this.convertValues(source["comments"], Comment);
	        this.nextpage = source["nextpage"];
	        this.disabled = source["disabled"];
	        this.commentCount = source["commentCount"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class HistoryItem {
	    videoId: string;
	    title: string;
	    thumbnail: string;
	    uploaderName: string;
	    uploaderUrl: string;
	    duration: number;
	    views: number;
	    watchedAt: number;
	
	    static createFrom(source: any = {}) {
	        return new HistoryItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.videoId = source["videoId"];
	        this.title = source["title"];
	        this.thumbnail = source["thumbnail"];
	        this.uploaderName = source["uploaderName"];
	        this.uploaderUrl = source["uploaderUrl"];
	        this.duration = source["duration"];
	        this.views = source["views"];
	        this.watchedAt = source["watchedAt"];
	    }
	}
	export class PipedStream {
	    url: string;
	    quality: string;
	    format: string;
	    mimeType: string;
	    codec: string;
	    videoOnly: boolean;
	    bitrate: number;
	    width: number;
	    height: number;
	    fps: number;
	    initStart: number;
	    initEnd: number;
	    indexStart: number;
	    indexEnd: number;
	    audioTrackId: string;
	    audioTrackLocale: string;
	
	    static createFrom(source: any = {}) {
	        return new PipedStream(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.quality = source["quality"];
	        this.format = source["format"];
	        this.mimeType = source["mimeType"];
	        this.codec = source["codec"];
	        this.videoOnly = source["videoOnly"];
	        this.bitrate = source["bitrate"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.fps = source["fps"];
	        this.initStart = source["initStart"];
	        this.initEnd = source["initEnd"];
	        this.indexStart = source["indexStart"];
	        this.indexEnd = source["indexEnd"];
	        this.audioTrackId = source["audioTrackId"];
	        this.audioTrackLocale = source["audioTrackLocale"];
	    }
	}
	export class Playlist {
	    id: string;
	    name: string;
	    description: string;
	    thumbnailUrl: string;
	    bannerUrl: string;
	    uploader: string;
	    uploaderUrl: string;
	    uploaderAvatar: string;
	    videos: number;
	    relatedStreams: StreamItem[];
	    nextpage: string;
	
	    static createFrom(source: any = {}) {
	        return new Playlist(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.description = source["description"];
	        this.thumbnailUrl = source["thumbnailUrl"];
	        this.bannerUrl = source["bannerUrl"];
	        this.uploader = source["uploader"];
	        this.uploaderUrl = source["uploaderUrl"];
	        this.uploaderAvatar = source["uploaderAvatar"];
	        this.videos = source["videos"];
	        this.relatedStreams = this.convertValues(source["relatedStreams"], StreamItem);
	        this.nextpage = source["nextpage"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SearchItem {
	    type: string;
	    url: string;
	    title: string;
	    thumbnail: string;
	    uploaderName: string;
	    uploaderUrl: string;
	    uploaderAvatar: string;
	    uploadedDate: string;
	    uploaded: number;
	    duration: number;
	    views: number;
	    uploaderVerified: boolean;
	    subscriberCount: number;
	    videos: number;
	    isShort: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SearchItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.url = source["url"];
	        this.title = source["title"];
	        this.thumbnail = source["thumbnail"];
	        this.uploaderName = source["uploaderName"];
	        this.uploaderUrl = source["uploaderUrl"];
	        this.uploaderAvatar = source["uploaderAvatar"];
	        this.uploadedDate = source["uploadedDate"];
	        this.uploaded = source["uploaded"];
	        this.duration = source["duration"];
	        this.views = source["views"];
	        this.uploaderVerified = source["uploaderVerified"];
	        this.subscriberCount = source["subscriberCount"];
	        this.videos = source["videos"];
	        this.isShort = source["isShort"];
	    }
	}
	export class SearchPage {
	    items: SearchItem[];
	    nextpage: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchPage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.items = this.convertValues(source["items"], SearchItem);
	        this.nextpage = source["nextpage"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Segment {
	    UUID: string;
	    category: string;
	    actionType: string;
	    segment: number[];
	    videoDuration: number;
	
	    static createFrom(source: any = {}) {
	        return new Segment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.UUID = source["UUID"];
	        this.category = source["category"];
	        this.actionType = source["actionType"];
	        this.segment = source["segment"];
	        this.videoDuration = source["videoDuration"];
	    }
	}
	export class Settings {
	    backend: string;
	    instance: string;
	    useCustomInstance: boolean;
	    language: string;
	    region: string;
	    autoplay: boolean;
	    sponsorBlockEnabled: boolean;
	    sponsorBlockCategories: string[];
	    startPage: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.backend = source["backend"];
	        this.instance = source["instance"];
	        this.useCustomInstance = source["useCustomInstance"];
	        this.language = source["language"];
	        this.region = source["region"];
	        this.autoplay = source["autoplay"];
	        this.sponsorBlockEnabled = source["sponsorBlockEnabled"];
	        this.sponsorBlockCategories = source["sponsorBlockCategories"];
	        this.startPage = source["startPage"];
	    }
	}
	
	export class Subtitle {
	    code: string;
	    name: string;
	    url: string;
	    mimeType: string;
	    autoGenerated: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Subtitle(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.code = source["code"];
	        this.name = source["name"];
	        this.url = source["url"];
	        this.mimeType = source["mimeType"];
	        this.autoGenerated = source["autoGenerated"];
	    }
	}
	export class Streams {
	    title: string;
	    description: string;
	    thumbnailUrl: string;
	    uploader: string;
	    uploaderUrl: string;
	    uploaderAvatar: string;
	    category: string;
	    uploadDate: string;
	    uploaded: number;
	    duration: number;
	    views: number;
	    likes: number;
	    dislikes: number;
	    uploaderSubscriberCount: number;
	    uploaderVerified: boolean;
	    livestream: boolean;
	    hls?: string;
	    dash?: string;
	    audioStreams: PipedStream[];
	    videoStreams: PipedStream[];
	    relatedStreams: StreamItem[];
	    subtitles: Subtitle[];
	    chapters: Chapter[];
	    isShort: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Streams(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.description = source["description"];
	        this.thumbnailUrl = source["thumbnailUrl"];
	        this.uploader = source["uploader"];
	        this.uploaderUrl = source["uploaderUrl"];
	        this.uploaderAvatar = source["uploaderAvatar"];
	        this.category = source["category"];
	        this.uploadDate = source["uploadDate"];
	        this.uploaded = source["uploaded"];
	        this.duration = source["duration"];
	        this.views = source["views"];
	        this.likes = source["likes"];
	        this.dislikes = source["dislikes"];
	        this.uploaderSubscriberCount = source["uploaderSubscriberCount"];
	        this.uploaderVerified = source["uploaderVerified"];
	        this.livestream = source["livestream"];
	        this.hls = source["hls"];
	        this.dash = source["dash"];
	        this.audioStreams = this.convertValues(source["audioStreams"], PipedStream);
	        this.videoStreams = this.convertValues(source["videoStreams"], PipedStream);
	        this.relatedStreams = this.convertValues(source["relatedStreams"], StreamItem);
	        this.subtitles = this.convertValues(source["subtitles"], Subtitle);
	        this.chapters = this.convertValues(source["chapters"], Chapter);
	        this.isShort = source["isShort"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Subscription {
	    channelId: string;
	    name: string;
	    avatarUrl: string;
	    url: string;
	
	    static createFrom(source: any = {}) {
	        return new Subscription(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.channelId = source["channelId"];
	        this.name = source["name"];
	        this.avatarUrl = source["avatarUrl"];
	        this.url = source["url"];
	    }
	}

}

