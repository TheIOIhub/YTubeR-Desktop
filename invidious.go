package main

import (
	"context"
	"encoding/json"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// flexInt64 accepts a JSON number, a numeric string, or an ISO-8601
// timestamp string (Invidious "recommendedVideos" use ISO strings).
type flexInt64 int64

func (f *flexInt64) UnmarshalJSON(b []byte) error {
	s := strings.Trim(string(b), `"`)
	if n, err := strconv.ParseInt(s, 10, 64); err == nil {
		*f = flexInt64(n)
		return nil
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		*f = flexInt64(t.Unix())
		return nil
	}
	*f = 0
	return nil
}

type invThumb struct {
	URL     string `json:"url"`
	Quality string `json:"quality"`
	Width   int    `json:"width"`
	Height  int    `json:"height"`
}

func bestThumb(thumbs []invThumb) string {
	if len(thumbs) == 0 {
		return ""
	}
	prio := map[string]int{"maxres": 0, "maxresdefault": 1, "sddefault": 2, "high": 3, "medium": 4, "default": 5}
	best := thumbs[0]
	bestScore := 100
	for _, t := range thumbs {
		score := 50
		if p, ok := prio[t.Quality]; ok {
			score = p
		}
		if score < bestScore || (score == bestScore && t.Width > best.Width) {
			best, bestScore = t, score
		}
	}
	return best.URL
}

func firstThumbURL(thumbs []invThumb) string {
	if len(thumbs) == 0 {
		return ""
	}
	return thumbs[0].URL
}

type invItem struct {
	Type              string     `json:"type"`
	Title             string     `json:"title"`
	VideoID           string     `json:"videoId"`
	PlaylistID        string     `json:"playlistId"`
	PlaylistThumbnail string     `json:"playlistThumbnail"`
	Author            string     `json:"author"`
	AuthorID          string     `json:"authorId"`
	AuthorURL         string     `json:"authorUrl"`
	AuthorVerified    bool       `json:"authorVerified"`
	AuthorThumbnails  []invThumb `json:"authorThumbnails"`
	VideoThumbnails   []invThumb `json:"videoThumbnails"`
	Description       string     `json:"description"`
	ViewCount         flexInt64  `json:"viewCount"`
	ViewCountText     string     `json:"viewCountText"`
	Published         flexInt64  `json:"published"`
	PublishedText     string     `json:"publishedText"`
	LengthSeconds     flexInt64  `json:"lengthSeconds"`
	LiveNow           bool       `json:"liveNow"`
	SubCount          flexInt64  `json:"subCount"`
	VideoCount        flexInt64  `json:"videoCount"`
}

func parseCountText(s string) int64 {
	fields := strings.Fields(s)
	if len(fields) == 0 {
		return 0
	}
	s = strings.TrimSpace(fields[0])
	mult := float64(1)
	switch {
	case strings.HasSuffix(s, "K"):
		mult = 1e3
	case strings.HasSuffix(s, "M"):
		mult = 1e6
	case strings.HasSuffix(s, "B"):
		mult = 1e9
	}
	s = strings.TrimRight(s, "KMBkmb")
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0
	}
	return int64(f * mult)
}

func (it invItem) views() int64 {
	if it.ViewCount != 0 {
		return int64(it.ViewCount)
	}
	return parseCountText(it.ViewCountText)
}

func (it invItem) toStreamItem() StreamItem {
	return StreamItem{
		URL:              "/watch?v=" + it.VideoID,
		Title:            it.Title,
		Thumbnail:        bestThumb(it.VideoThumbnails),
		UploaderName:     it.Author,
		UploaderURL:      it.AuthorURL,
		UploaderAvatar:   firstThumbURL(it.AuthorThumbnails),
		UploadedDate:     it.PublishedText,
		Uploaded:         int64(it.Published) * 1000,
		Duration:         int64(it.LengthSeconds),
		Views:            it.views(),
		UploaderVerified: it.AuthorVerified,
		ShortDescription: it.Description,
		IsShort:          it.LengthSeconds > 0 && it.LengthSeconds <= 60 && !it.LiveNow,
	}
}

func (it invItem) toSearchItem() SearchItem {
	si := SearchItem{
		UploaderName:     it.Author,
		UploaderURL:      it.AuthorURL,
		UploaderAvatar:   firstThumbURL(it.AuthorThumbnails),
		UploaderVerified: it.AuthorVerified,
		SubscriberCount:  int64(it.SubCount),
		Videos:           int64(it.VideoCount),
		UploadedDate:     it.PublishedText,
		Uploaded:         int64(it.Published) * 1000,
		Duration:         int64(it.LengthSeconds),
		Views:            it.views(),
		IsShort:          it.LengthSeconds > 0 && it.LengthSeconds <= 60 && !it.LiveNow,
	}
	switch it.Type {
	case "channel":
		si.Type = "channel"
		si.Title = it.Title
		if si.Title == "" {
			si.Title = it.Author
		}
		si.URL = it.AuthorURL
		if si.URL == "" && it.AuthorID != "" {
			si.URL = "/channel/" + it.AuthorID
		}
		si.Thumbnail = firstThumbURL(it.AuthorThumbnails)
	case "playlist":
		si.Type = "playlist"
		si.Title = it.Title
		si.Thumbnail = it.PlaylistThumbnail
		si.URL = "/playlist?list=" + it.PlaylistID
	default:
		si.Type = "stream"
		si.Title = it.Title
		si.Thumbnail = bestThumb(it.VideoThumbnails)
		si.URL = "/watch?v=" + it.VideoID
	}
	return si
}

func (c *BackendClient) invidiousTrending(ctx context.Context, region string) ([]StreamItem, error) {
	var raw []invItem
	_, err := c.fetchJSON(ctx, "/api/v1/trending", url.Values{"region": {region}, "type": {"default"}}, false, &raw)
	if err != nil {
		return nil, err
	}
	items := make([]StreamItem, 0, len(raw))
	for _, it := range raw {
		if it.VideoID != "" {
			items = append(items, it.toStreamItem())
		}
	}
	return items, nil
}

func (c *BackendClient) invidiousSearch(ctx context.Context, q, filter, nextpage string) (*SearchPage, error) {
	typeParam := "all"
	switch filter {
	case "videos":
		typeParam = "video"
	case "channels":
		typeParam = "channel"
	case "playlists":
		typeParam = "playlist"
	}
	page := 1
	if nextpage != "" {
		if n, err := strconv.Atoi(nextpage); err == nil && n > 0 {
			page = n
		}
	}
	var raw []invItem
	_, err := c.fetchJSON(ctx, "/api/v1/search", url.Values{"q": {q}, "type": {typeParam}, "page": {strconv.Itoa(page)}}, nextpage != "", &raw)
	if err != nil {
		return nil, err
	}
	out := &SearchPage{}
	for _, it := range raw {
		out.Items = append(out.Items, it.toSearchItem())
	}
	if len(raw) >= 20 {
		out.Nextpage = strconv.Itoa(page + 1)
	}
	return out, nil
}

func (c *BackendClient) invidiousSuggestions(ctx context.Context, q string) ([]string, error) {
	body, _, err := c.fetchBytes(ctx, "/api/v1/search/suggestions", url.Values{"q": {q}}, false)
	if err != nil {
		return nil, err
	}
	var arr []string
	if err := json.Unmarshal(body, &arr); err == nil {
		return arr, nil
	}
	var obj struct {
		Suggestions []string `json:"suggestions"`
	}
	if err := json.Unmarshal(body, &obj); err != nil {
		return nil, err
	}
	return obj.Suggestions, nil
}

type invFormat struct {
	URL          string `json:"url"`
	Type         string `json:"type"`
	Bitrate      string `json:"bitrate"`
	QualityLabel string `json:"qualityLabel"`
	Resolution   string `json:"resolution"`
	Size         string `json:"size"`
	Container    string `json:"container"`
	Encoding     string `json:"encoding"`
	FPS          int    `json:"fps"`
	Init         string `json:"init"`
	Index        string `json:"index"`
	Itag         string `json:"itag"`
}

var codecsRe = regexp.MustCompile(`codecs="([^"]+)"`)

func parseRangeStr(s string) (int, int, bool) {
	parts := strings.SplitN(s, "-", 2)
	if len(parts) != 2 {
		return 0, 0, false
	}
	a, err1 := strconv.Atoi(parts[0])
	b, err2 := strconv.Atoi(parts[1])
	if err1 != nil || err2 != nil {
		return 0, 0, false
	}
	return a, b, true
}

func (f invFormat) toPipedStream() PipedStream {
	mime := strings.TrimSpace(strings.Split(f.Type, ";")[0])
	codecs := ""
	if m := codecsRe.FindStringSubmatch(f.Type); m != nil {
		codecs = m[1]
	}
	if codecs == "" {
		codecs = f.Encoding
	}
	quality := f.QualityLabel
	if quality == "" {
		quality = f.Resolution
	}
	format := strings.ToUpper(f.Container)
	if format == "" {
		parts := strings.Split(mime, "/")
		if len(parts) == 2 {
			format = strings.ToUpper(parts[1])
		}
	}
	bitrate, _ := strconv.ParseInt(f.Bitrate, 10, 64)
	w, h := 0, 0
	if parts := strings.Split(f.Size, "x"); len(parts) == 2 {
		w, _ = strconv.Atoi(parts[0])
		h, _ = strconv.Atoi(parts[1])
	}
	initStart, initEnd, _ := parseRangeStr(f.Init)
	indexStart, indexEnd, _ := parseRangeStr(f.Index)
	return PipedStream{
		URL: f.URL, Quality: quality, Format: format, MimeType: mime, Codec: codecs,
		VideoOnly: strings.HasPrefix(mime, "video"), Bitrate: bitrate, Width: w, Height: h, FPS: f.FPS,
		InitStart: initStart, InitEnd: initEnd, IndexStart: indexStart, IndexEnd: indexEnd,
	}
}

type invStreams struct {
	Title            string      `json:"title"`
	Description      string      `json:"description"`
	VideoThumbnails  []invThumb  `json:"videoThumbnails"`
	ViewCount        flexInt64   `json:"viewCount"`
	LikeCount        flexInt64   `json:"likeCount"`
	DislikeCount     flexInt64   `json:"dislikeCount"`
	Author           string      `json:"author"`
	AuthorID         string      `json:"authorId"`
	AuthorURL        string      `json:"authorUrl"`
	AuthorVerified   bool        `json:"authorVerified"`
	AuthorThumbnails []invThumb  `json:"authorThumbnails"`
	SubCountText     string      `json:"subCountText"`
	LengthSeconds    flexInt64   `json:"lengthSeconds"`
	LiveNow          bool        `json:"liveNow"`
	Published        flexInt64   `json:"published"`
	PublishedText    string      `json:"publishedText"`
	Genre            string      `json:"genre"`
	HLSURL           string      `json:"hlsUrl"`
	DashURL          string      `json:"dashUrl"`
	AdaptiveFormats  []invFormat `json:"adaptiveFormats"`
	FormatStreams    []invFormat `json:"formatStreams"`
	Captions         []struct {
		Label        string `json:"label"`
		LanguageCode string `json:"language_code"`
		URL          string `json:"url"`
	} `json:"captions"`
	RecommendedVideos []invItem `json:"recommendedVideos"`
}

func (c *BackendClient) invidiousStreams(ctx context.Context, id string) (*Streams, error) {
	var raw invStreams
	base, err := c.fetchJSON(ctx, "/api/v1/videos/"+url.PathEscape(id), nil, false, &raw)
	if err != nil {
		return nil, err
	}
	s := &Streams{
		Title: raw.Title, Description: raw.Description, ThumbnailURL: bestThumb(raw.VideoThumbnails),
		Uploader: raw.Author, UploaderURL: raw.AuthorURL, UploaderAvatar: firstThumbURL(raw.AuthorThumbnails),
		Category: raw.Genre, UploadDate: raw.PublishedText, Uploaded: int64(raw.Published) * 1000,
		Duration: int64(raw.LengthSeconds), Views: int64(raw.ViewCount), Likes: int64(raw.LikeCount),
		Dislikes: int64(raw.DislikeCount), UploaderSubscriberCount: parseCountText(raw.SubCountText),
		UploaderVerified: raw.AuthorVerified, Livestream: raw.LiveNow,
		IsShort: raw.LengthSeconds > 0 && raw.LengthSeconds <= 60 && !raw.LiveNow,
	}
	if raw.DashURL != "" {
		s.Dash = &raw.DashURL
	}
	if raw.HLSURL != "" {
		s.HLS = &raw.HLSURL
	}
	absolutize := func(u string) string {
		if strings.HasPrefix(u, "/") {
			return base + u
		}
		return u
	}
	for _, f := range raw.AdaptiveFormats {
		ps := f.toPipedStream()
		ps.URL = absolutize(ps.URL)
		if strings.HasPrefix(ps.MimeType, "audio/") {
			s.AudioStreams = append(s.AudioStreams, ps)
		} else {
			s.VideoStreams = append(s.VideoStreams, ps)
		}
	}
	for _, f := range raw.FormatStreams {
		ps := f.toPipedStream()
		ps.URL = absolutize(ps.URL)
		ps.VideoOnly = false
		s.VideoStreams = append(s.VideoStreams, ps)
	}
	for _, cap := range raw.Captions {
		s.Subtitles = append(s.Subtitles, Subtitle{
			Code: cap.LanguageCode, Name: cap.Label, URL: absolutize(cap.URL), MimeType: "text/vtt",
		})
	}
	for _, it := range raw.RecommendedVideos {
		if it.VideoID != "" {
			s.RelatedStreams = append(s.RelatedStreams, it.toStreamItem())
		}
	}
	c.rewriteStreamsURLs(s)
	return s, nil
}

func (c *BackendClient) invidiousComments(ctx context.Context, id, nextpage string) (*CommentsPage, error) {
	q := url.Values{}
	if nextpage != "" {
		q.Set("continuation", nextpage)
	}
	var raw struct {
		CommentCount flexInt64 `json:"commentCount"`
		Comments     []struct {
			Author               string    `json:"author"`
			AuthorURL            string    `json:"authorUrl"`
			Verified             bool      `json:"verified"`
			AuthorThumbnail      string    `json:"authorThumbnail"`
			AuthorIsChannelOwner bool      `json:"authorIsChannelOwner"`
			LikeCount            flexInt64 `json:"likeCount"`
			IsPinned             bool      `json:"isPinned"`
			CommentID            string    `json:"commentId"`
			Content              string    `json:"content"`
			PublishedText        string    `json:"publishedText"`
		} `json:"comments"`
		Continuation string `json:"continuation"`
	}
	_, err := c.fetchJSON(ctx, "/api/v1/comments/"+url.PathEscape(id), q, nextpage != "", &raw)
	if err != nil {
		return nil, err
	}
	page := &CommentsPage{Nextpage: raw.Continuation, CommentCount: int64(raw.CommentCount)}
	for _, cm := range raw.Comments {
		page.Comments = append(page.Comments, Comment{
			Author: cm.Author, CommentID: cm.CommentID, CommentText: cm.Content,
			CommentedTime: cm.PublishedText, CommentorURL: cm.AuthorURL, Thumbnail: cm.AuthorThumbnail,
			LikeCount: int64(cm.LikeCount), Pinned: cm.IsPinned, Verified: cm.Verified,
			CreatorReplied: cm.AuthorIsChannelOwner, ChannelOwner: cm.AuthorIsChannelOwner,
		})
	}
	return page, nil
}

func (c *BackendClient) invidiousChannel(ctx context.Context, id, nextpage string) (*Channel, error) {
	if nextpage != "" {
		var raw struct {
			Videos       []invItem `json:"videos"`
			Continuation string    `json:"continuation"`
		}
		_, err := c.fetchJSON(ctx, "/api/v1/channels/"+url.PathEscape(id)+"/videos", url.Values{"continuation": {nextpage}, "sort_by": {"newest"}}, true, &raw)
		if err != nil {
			return nil, err
		}
		ch := &Channel{ID: id, Nextpage: raw.Continuation}
		for _, it := range raw.Videos {
			if it.VideoID != "" {
				ch.RelatedStreams = append(ch.RelatedStreams, it.toStreamItem())
			}
		}
		return ch, nil
	}
	var raw struct {
		Author           string     `json:"author"`
		AuthorID         string     `json:"authorId"`
		AuthorThumbnails []invThumb `json:"authorThumbnails"`
		AuthorBanners    []invThumb `json:"authorBanners"`
		Description      string     `json:"description"`
		SubCount         flexInt64  `json:"subCount"`
		AuthorVerified   bool       `json:"authorVerified"`
		LatestVideos     []invItem  `json:"latestVideos"`
	}
	_, err := c.fetchJSON(ctx, "/api/v1/channels/"+url.PathEscape(id), nil, false, &raw)
	if err != nil {
		return nil, err
	}
	ch := &Channel{
		ID: raw.AuthorID, Name: raw.Author, AvatarURL: firstThumbURL(raw.AuthorThumbnails),
		BannerURL: firstThumbURL(raw.AuthorBanners), Description: raw.Description,
		SubscriberCount: int64(raw.SubCount), Verified: raw.AuthorVerified,
	}
	for _, it := range raw.LatestVideos {
		if it.VideoID != "" {
			ch.RelatedStreams = append(ch.RelatedStreams, it.toStreamItem())
		}
	}
	return ch, nil
}

func (c *BackendClient) invidiousChannelShorts(ctx context.Context, id, nextpage string) (*ChannelShortsPage, error) {
	q := url.Values{"sort_by": {"newest"}}
	if nextpage != "" {
		q.Set("continuation", nextpage)
	}
	var raw struct {
		Videos       []invItem `json:"videos"`
		Continuation string    `json:"continuation"`
	}
	_, err := c.fetchJSON(ctx, "/api/v1/channels/"+url.PathEscape(id)+"/shorts", q, nextpage != "", &raw)
	if err != nil {
		return nil, err
	}
	items := make([]StreamItem, 0, len(raw.Videos))
	for _, it := range raw.Videos {
		if it.VideoID == "" {
			continue
		}
		si := it.toStreamItem()
		si.IsShort = true // endpoint is shorts-only; trust it over reported length
		items = append(items, si)
	}
	return &ChannelShortsPage{Items: items, Nextpage: raw.Continuation}, nil
}

func (c *BackendClient) invidiousPlaylist(ctx context.Context, id, nextpage string) (*Playlist, error) {
	q := url.Values{}
	if nextpage != "" {
		q.Set("continuation", nextpage)
	}
	var raw struct {
		Title             string     `json:"title"`
		PlaylistID        string     `json:"playlistId"`
		PlaylistThumbnail string     `json:"playlistThumbnail"`
		Author            string     `json:"author"`
		AuthorID          string     `json:"authorId"`
		AuthorURL         string     `json:"authorUrl"`
		AuthorThumbnails  []invThumb `json:"authorThumbnails"`
		Description       string     `json:"description"`
		VideoCount        flexInt64  `json:"videoCount"`
		Videos            []invItem  `json:"videos"`
		Continuation      string     `json:"continuation"`
	}
	_, err := c.fetchJSON(ctx, "/api/v1/playlists/"+url.PathEscape(id), q, nextpage != "", &raw)
	if err != nil {
		return nil, err
	}
	pl := &Playlist{
		ID: raw.PlaylistID, Name: raw.Title, Description: raw.Description,
		ThumbnailURL: raw.PlaylistThumbnail, Uploader: raw.Author, UploaderURL: raw.AuthorURL,
		UploaderAvatar: firstThumbURL(raw.AuthorThumbnails), Videos: int64(raw.VideoCount),
		Nextpage: raw.Continuation,
	}
	for _, it := range raw.Videos {
		if it.VideoID != "" {
			pl.RelatedStreams = append(pl.RelatedStreams, it.toStreamItem())
		}
	}
	return pl, nil
}
