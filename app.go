package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// App struct
type App struct {
	ctx       context.Context
	client    *BackendClient
	store     *Store
	sb        *SponsorBlock
	proxyBase string
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

func (a *App) bctx() context.Context {
	if a.ctx != nil {
		return a.ctx
	}
	return context.Background()
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	if proxy, err := startMediaProxy(); err == nil {
		a.proxyBase = proxy.base
	}
	store, err := NewStore(DefaultStorePath())
	if err != nil {
		// Fall back to a temp-dir store so the app still runs.
		store, _ = NewStore(filepath.Join(os.TempDir(), "ytuber-store.json"))
	}
	a.store = store
	a.sb = NewSponsorBlock()
	st := DefaultSettings()
	if store != nil {
		st = store.Settings()
	}
	a.client = NewBackendClient(st.Backend)
	a.client.ProxyBase = a.proxyBase
	a.applySettings(st)
}

func (a *App) applySettings(st Settings) {
	if a.client == nil {
		return
	}
	a.client.SetKind(st.Backend)
	// Put the chosen preset first so preset selection is honoured, with the
	// remaining presets as fallback. Custom instances never fall back.
	if !st.UseCustomInstance && strings.TrimSpace(st.Instance) != "" {
		ordered := []string{normalizeBase(st.Instance)}
		for _, p := range a.client.Presets {
			if normalizeBase(p) != normalizeBase(st.Instance) {
				ordered = append(ordered, p)
			}
		}
		a.client.Presets = ordered
	}
	a.client.SetInstance(st.Instance, st.UseCustomInstance)
	a.client.ProxyBase = a.proxyBase
}

// MediaProxyBase returns the localhost media proxy base URL ("" if it failed to start).
func (a *App) MediaProxyBase() string {
	return a.proxyBase
}

// Greet returns a greeting for the given name (template leftover, removed with the template UI).
func (a *App) Greet(name string) string {
	return fmt.Sprintf("Hello %s, It's show time!", name)
}

var categoryQueries = map[string][2]string{
	"music":    {"music", "музика"},
	"gaming":   {"gaming", "ігри"},
	"live":     {"live stream", "прямий ефір"},
	"news":     {"news", "новини"},
	"travel":   {"travel", "подорожі"},
	"mixes":    {"mix", "мікс"},
	"films":    {"movies", "фільми"},
	"wildlife": {"wildlife", "жива природа"},
	"recent":   {"latest videos", "нові відео"},
}

func (a *App) GetHome(region, category string) ([]StreamItem, error) {
	category = strings.ToLower(strings.TrimSpace(category))
	if category == "" || category == "all" {
		return a.client.GetTrending(a.bctx(), region)
	}
	qPair, ok := categoryQueries[category]
	if !ok {
		return a.client.GetTrending(a.bctx(), region)
	}
	q := qPair[0]
	if strings.EqualFold(region, "UA") {
		q = qPair[1]
	}
	page, err := a.client.Search(a.bctx(), q, "videos", "")
	if err != nil {
		return nil, err
	}
	items := make([]StreamItem, 0, len(page.Items))
	for _, it := range page.Items {
		if it.Type != "" && it.Type != "stream" {
			continue
		}
		items = append(items, StreamItem{
			URL: it.URL, Title: it.Title, Thumbnail: it.Thumbnail,
			UploaderName: it.UploaderName, UploaderURL: it.UploaderURL, UploaderAvatar: it.UploaderAvatar,
			UploadedDate: it.UploadedDate, Uploaded: it.Uploaded, Duration: it.Duration, Views: it.Views,
			UploaderVerified: it.UploaderVerified, IsShort: it.IsShort,
		})
	}
	return items, nil
}

func (a *App) Search(q, filter, nextpage string) (*SearchPage, error) {
	return a.client.Search(a.bctx(), q, filter, nextpage)
}

func (a *App) GetSuggestions(q string) ([]string, error) {
	return a.client.Suggestions(a.bctx(), q)
}

func (a *App) GetStreams(id string) (*Streams, error) {
	return a.client.GetStreams(a.bctx(), id)
}

func (a *App) GetComments(id, nextpage string) (*CommentsPage, error) {
	return a.client.GetComments(a.bctx(), id, nextpage)
}

func (a *App) GetChannel(id, nextpage string) (*Channel, error) {
	return a.client.GetChannel(a.bctx(), id, nextpage)
}

func (a *App) GetPlaylist(id, nextpage string) (*Playlist, error) {
	return a.client.GetPlaylist(a.bctx(), id, nextpage)
}

func (a *App) GetChannelShorts(id, nextpage string) (*ChannelShortsPage, error) {
	return a.client.GetChannelShorts(a.bctx(), id, nextpage)
}

func (a *App) GetSegments(videoID string, categories []string) ([]Segment, error) {
	return a.sb.GetSegments(a.bctx(), videoID, categories)
}

func (a *App) GetSubscriptionsFeed(limitPerChannel int) ([]StreamItem, error) {
	if a.store == nil {
		return []StreamItem{}, nil
	}
	items := AggregateFeed(a.bctx(), a.client, a.store.Subscriptions(), limitPerChannel)
	if items == nil {
		items = []StreamItem{}
	}
	return items, nil
}

func (a *App) GetSettings() Settings {
	if a.store == nil {
		return DefaultSettings()
	}
	return a.store.Settings()
}

func (a *App) SaveSettings(st Settings) error {
	if a.store == nil {
		return fmt.Errorf("store unavailable")
	}
	if err := a.store.SaveSettings(st); err != nil {
		return err
	}
	a.applySettings(a.store.Settings())
	return nil
}

func (a *App) TestInstance(base string) error {
	return a.client.TestInstance(a.bctx(), base)
}

// TestInstanceKind probes an instance of the given backend kind without
// changing the active client configuration.
func (a *App) TestInstanceKind(kind, base string) error {
	probe := NewBackendClient(kind)
	return probe.TestInstance(a.bctx(), base)
}

func (a *App) GetSubscriptions() []Subscription {
	if a.store == nil {
		return []Subscription{}
	}
	subs := a.store.Subscriptions()
	if subs == nil {
		return []Subscription{}
	}
	return subs
}

func (a *App) ToggleSubscription(sub Subscription) (bool, error) {
	if a.store == nil {
		return false, fmt.Errorf("store unavailable")
	}
	return a.store.ToggleSubscription(sub)
}

func (a *App) IsSubscribed(channelID string) bool {
	if a.store == nil {
		return false
	}
	return a.store.IsSubscribed(channelID)
}

func (a *App) GetHistory() []HistoryItem {
	if a.store == nil {
		return []HistoryItem{}
	}
	h := a.store.History()
	if h == nil {
		return []HistoryItem{}
	}
	return h
}

func (a *App) AddHistory(item HistoryItem) error {
	if a.store == nil {
		return fmt.Errorf("store unavailable")
	}
	return a.store.AddHistory(item)
}

func (a *App) RemoveHistory(videoID string) error {
	if a.store == nil {
		return fmt.Errorf("store unavailable")
	}
	return a.store.RemoveHistory(videoID)
}

func (a *App) ClearHistory() error {
	if a.store == nil {
		return fmt.Errorf("store unavailable")
	}
	return a.store.ClearHistory()
}

func (a *App) AddSearchTerm(q string) error {
	if a.store == nil {
		return fmt.Errorf("store unavailable")
	}
	return a.store.AddSearchTerm(q)
}

func (a *App) GetSearchHistory() []string {
	if a.store == nil {
		return []string{}
	}
	h := a.store.SearchHistory()
	if h == nil {
		return []string{}
	}
	return h
}
