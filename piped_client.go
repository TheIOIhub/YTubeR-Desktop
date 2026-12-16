package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// InstanceError names the instance that failed so the UI can show it.
type InstanceError struct {
	Base string
	Err  error
}

func (e *InstanceError) Error() string { return fmt.Sprintf("instance %s: %v", e.Base, e.Err) }
func (e *InstanceError) Unwrap() error { return e.Err }

// BackendClient talks to one backend kind ("piped" or "invidious") with
// preset fallback and sticky pagination. All methods return the shared
// models from piped_models.go.
type BackendClient struct {
	HTTP        *http.Client
	Kind        string
	Presets     []string
	Custom      string
	UseCustom   bool
	ProxyBase   string
	mu          sync.Mutex
	sessionBase string
}

func NewBackendClient(kind string) *BackendClient {
	if kind != BackendPiped {
		kind = BackendInvidious
	}
	return &BackendClient{
		HTTP:    &http.Client{Timeout: 15 * time.Second},
		Kind:    kind,
		Presets: presetsForKind(kind),
	}
}

func normalizeBase(s string) string { return strings.TrimRight(strings.TrimSpace(s), "/") }

func (c *BackendClient) SetKind(kind string) {
	if kind != BackendPiped && kind != BackendInvidious {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.Kind = kind
	c.Presets = presetsForKind(kind)
	c.sessionBase = ""
}

func (c *BackendClient) SetInstance(custom string, useCustom bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.Custom = normalizeBase(custom)
	c.UseCustom = useCustom
	c.sessionBase = ""
}

func (c *BackendClient) bases() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.UseCustom && c.Custom != "" {
		return []string{c.Custom}
	}
	out := make([]string, 0, len(c.Presets))
	for _, p := range c.Presets {
		if p = normalizeBase(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// fetchBytes GETs path from candidate bases. Non-sticky calls try every
// candidate in order; sticky calls (pagination) go only to the pinned
// session base when set, because nextpage tokens are instance-bound.
// A successful call pins sessionBase to the winning base.
func (c *BackendClient) fetchBytes(ctx context.Context, path string, query url.Values, sticky bool) ([]byte, string, error) {
	var candidates []string
	c.mu.Lock()
	if sticky && c.sessionBase != "" {
		candidates = []string{c.sessionBase}
	}
	c.mu.Unlock()
	if candidates == nil {
		candidates = c.bases()
	}
	if len(candidates) == 0 {
		return nil, "", fmt.Errorf("no instances configured")
	}
	var lastErr error
	for _, base := range candidates {
		u := base + path
		if len(query) > 0 {
			u += "?" + query.Encode()
		}
		body, err := c.getJSON(ctx, u)
		if err == nil {
			c.mu.Lock()
			c.sessionBase = base
			c.mu.Unlock()
			return body, base, nil
		}
		lastErr = &InstanceError{Base: base, Err: err}
	}
	return nil, "", lastErr
}

func (c *BackendClient) getJSON(ctx context.Context, u string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", mediaUserAgent)
	req.Header.Set("Accept", "application/json")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return nil, fmt.Errorf("status %d", resp.StatusCode)
	}
	return body, nil
}

func (c *BackendClient) fetchJSON(ctx context.Context, path string, query url.Values, sticky bool, out any) (string, error) {
	body, base, err := c.fetchBytes(ctx, path, query, sticky)
	if err != nil {
		return "", err
	}
	if err := json.Unmarshal(body, out); err != nil {
		return base, &InstanceError{Base: base, Err: fmt.Errorf("decode: %w", err)}
	}
	return base, nil
}

// TestInstance probes one base URL (/<backend trending>) with a 10s timeout.
func (c *BackendClient) TestInstance(ctx context.Context, base string) error {
	base = normalizeBase(base)
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	path := "/trending"
	q := url.Values{"region": {"US"}}
	if c.Kind == BackendInvidious {
		path = "/api/v1/trending"
		q.Set("type", "default")
	}
	u := base + path + "?" + q.Encode()
	if _, err := c.getJSON(ctx, u); err != nil {
		return &InstanceError{Base: base, Err: err}
	}
	return nil
}

// ---- media URL rewriting (through the localhost proxy) ----

func (c *BackendClient) proxyMedia(u string) string {
	if c.ProxyBase == "" || u == "" {
		return u
	}
	return c.ProxyBase + "/media?u=" + encodeMediaURL(u)
}

func (c *BackendClient) rewriteStreamsURLs(s *Streams) {
	if s.Dash != nil && *s.Dash != "" && c.ProxyBase != "" {
		v := c.ProxyBase + "/manifest?u=" + encodeMediaURL(*s.Dash)
		s.Dash = &v
	}
	if s.HLS != nil && *s.HLS != "" && c.ProxyBase != "" {
		v := c.ProxyBase + "/hls?u=" + encodeMediaURL(*s.HLS)
		s.HLS = &v
	}
	for i := range s.VideoStreams {
		s.VideoStreams[i].URL = c.proxyMedia(s.VideoStreams[i].URL)
	}
	for i := range s.AudioStreams {
		s.AudioStreams[i].URL = c.proxyMedia(s.AudioStreams[i].URL)
	}
	for i := range s.Subtitles {
		s.Subtitles[i].URL = c.proxyMedia(s.Subtitles[i].URL)
	}
}

// ---- Piped backend ----

func (c *BackendClient) pipedTrending(ctx context.Context, region string) ([]StreamItem, error) {
	var items []StreamItem
	_, err := c.fetchJSON(ctx, "/trending", url.Values{"region": {region}}, false, &items)
	return items, err
}

func (c *BackendClient) pipedStreams(ctx context.Context, id string) (*Streams, error) {
	var s Streams
	_, err := c.fetchJSON(ctx, "/streams/"+url.PathEscape(id), nil, false, &s)
	if err != nil {
		return nil, err
	}
	c.rewriteStreamsURLs(&s)
	return &s, nil
}

func (c *BackendClient) pipedComments(ctx context.Context, id, nextpage string) (*CommentsPage, error) {
	var page CommentsPage
	var err error
	if nextpage == "" {
		_, err = c.fetchJSON(ctx, "/comments/"+url.PathEscape(id), nil, false, &page)
	} else {
		_, err = c.fetchJSON(ctx, "/nextpage/comments/"+url.PathEscape(id), url.Values{"nextpage": {nextpage}}, true, &page)
	}
	return &page, err
}

func (c *BackendClient) pipedSearch(ctx context.Context, q, filter, nextpage string) (*SearchPage, error) {
	var raw struct {
		Items    []json.RawMessage `json:"items"`
		Nextpage string            `json:"nextpage"`
	}
	var err error
	if nextpage == "" {
		_, err = c.fetchJSON(ctx, "/search", url.Values{"q": {q}, "filter": {filter}}, false, &raw)
	} else {
		_, err = c.fetchJSON(ctx, "/nextpage/search", url.Values{"q": {q}, "filter": {filter}, "nextpage": {nextpage}}, true, &raw)
	}
	if err != nil {
		return nil, err
	}
	page := &SearchPage{Nextpage: raw.Nextpage}
	for _, item := range raw.Items {
		var ci struct {
			URL              string `json:"url"`
			Type             string `json:"type"`
			Title            string `json:"title"`
			Name             string `json:"name"`
			Thumbnail        string `json:"thumbnail"`
			UploaderName     string `json:"uploaderName"`
			UploaderURL      string `json:"uploaderUrl"`
			UploaderAvatar   string `json:"uploaderAvatar"`
			UploadedDate     string `json:"uploadedDate"`
			Uploaded         int64  `json:"uploaded"`
			Duration         int64  `json:"duration"`
			Views            int64  `json:"views"`
			UploaderVerified bool   `json:"uploaderVerified"`
			Verified         bool   `json:"verified"`
			Subscribers      int64  `json:"subscribers"`
			Videos           int64  `json:"videos"`
			IsShort          bool   `json:"isShort"`
		}
		if err := json.Unmarshal(item, &ci); err != nil {
			continue
		}
		title := ci.Title
		if title == "" {
			title = ci.Name
		}
		page.Items = append(page.Items, SearchItem{
			Type: ci.Type, URL: ci.URL, Title: title, Thumbnail: ci.Thumbnail,
			UploaderName: ci.UploaderName, UploaderURL: ci.UploaderURL, UploaderAvatar: ci.UploaderAvatar,
			UploadedDate: ci.UploadedDate, Uploaded: ci.Uploaded, Duration: ci.Duration, Views: ci.Views,
			UploaderVerified: ci.UploaderVerified || ci.Verified, SubscriberCount: ci.Subscribers,
			Videos: ci.Videos, IsShort: ci.IsShort,
		})
	}
	return page, nil
}

func (c *BackendClient) pipedSuggestions(ctx context.Context, q string) ([]string, error) {
	body, _, err := c.fetchBytes(ctx, "/suggestions", url.Values{"query": {q}}, false)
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

func (c *BackendClient) pipedChannel(ctx context.Context, id, nextpage string) (*Channel, error) {
	var ch Channel
	var err error
	if nextpage == "" {
		_, err = c.fetchJSON(ctx, "/channel/"+url.PathEscape(id), nil, false, &ch)
	} else {
		_, err = c.fetchJSON(ctx, "/nextpage/channel/"+url.PathEscape(id), url.Values{"nextpage": {nextpage}}, true, &ch)
	}
	return &ch, err
}

func (c *BackendClient) pipedPlaylist(ctx context.Context, id, nextpage string) (*Playlist, error) {
	var pl Playlist
	var err error
	if nextpage == "" {
		_, err = c.fetchJSON(ctx, "/playlists/"+url.PathEscape(id), nil, false, &pl)
	} else {
		_, err = c.fetchJSON(ctx, "/nextpage/playlists/"+url.PathEscape(id), url.Values{"nextpage": {nextpage}}, true, &pl)
	}
	return &pl, err
}

// ---- public dispatch ----

func (c *BackendClient) GetTrending(ctx context.Context, region string) ([]StreamItem, error) {
	if c.Kind == BackendPiped {
		return c.pipedTrending(ctx, region)
	}
	return c.invidiousTrending(ctx, region)
}

func (c *BackendClient) GetStreams(ctx context.Context, id string) (*Streams, error) {
	if c.Kind == BackendPiped {
		return c.pipedStreams(ctx, id)
	}
	return c.invidiousStreams(ctx, id)
}

func (c *BackendClient) GetComments(ctx context.Context, id, nextpage string) (*CommentsPage, error) {
	if c.Kind == BackendPiped {
		return c.pipedComments(ctx, id, nextpage)
	}
	return c.invidiousComments(ctx, id, nextpage)
}

func (c *BackendClient) Search(ctx context.Context, q, filter, nextpage string) (*SearchPage, error) {
	if c.Kind == BackendPiped {
		return c.pipedSearch(ctx, q, filter, nextpage)
	}
	return c.invidiousSearch(ctx, q, filter, nextpage)
}

func (c *BackendClient) Suggestions(ctx context.Context, q string) ([]string, error) {
	if c.Kind == BackendPiped {
		return c.pipedSuggestions(ctx, q)
	}
	return c.invidiousSuggestions(ctx, q)
}

func (c *BackendClient) GetChannel(ctx context.Context, id, nextpage string) (*Channel, error) {
	if c.Kind == BackendPiped {
		return c.pipedChannel(ctx, id, nextpage)
	}
	return c.invidiousChannel(ctx, id, nextpage)
}

func (c *BackendClient) GetPlaylist(ctx context.Context, id, nextpage string) (*Playlist, error) {
	if c.Kind == BackendPiped {
		return c.pipedPlaylist(ctx, id, nextpage)
	}
	return c.invidiousPlaylist(ctx, id, nextpage)
}

// GetChannelShorts returns one channel's Shorts (<=60s items) and the next
// continuation token ("" when exhausted).
func (c *BackendClient) GetChannelShorts(ctx context.Context, id, nextpage string) (*ChannelShortsPage, error) {
	if c.Kind == BackendPiped {
		return c.pipedChannelShorts(ctx, id, nextpage)
	}
	return c.invidiousChannelShorts(ctx, id, nextpage)
}

func (c *BackendClient) pipedChannelShorts(ctx context.Context, id, nextpage string) (*ChannelShortsPage, error) {
	// Piped has no dedicated shorts endpoint in the unauthenticated API;
	// degrade to filtering the channel's video list for short items.
	ch, err := c.pipedChannel(ctx, id, nextpage)
	if err != nil {
		return nil, err
	}
	items := make([]StreamItem, 0)
	for _, it := range ch.RelatedStreams {
		if it.IsShort || (it.Duration > 0 && it.Duration <= 60) {
			it.IsShort = true
			items = append(items, it)
		}
	}
	return &ChannelShortsPage{Items: items, Nextpage: ch.Nextpage}, nil
}
