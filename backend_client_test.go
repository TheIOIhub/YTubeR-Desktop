package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
)

func fixtureServer(t *testing.T, routes map[string]string) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		file, ok := routes[r.URL.Path]
		if !ok {
			http.NotFound(w, r)
			return
		}
		b, err := os.ReadFile(file)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(b)
	}))
}

func TestFallbackFirstPageUsesSecondPreset(t *testing.T) {
	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "bad gateway", 502)
	}))
	defer primary.Close()
	secondary := fixtureServer(t, map[string]string{"/trending": "testdata/trending.json"})
	// secondary serves Piped-shaped trending in this test via raw fixture override below
	defer secondary.Close()
	// The saved fixture is Invidious-shaped; for the Piped fallback test use a tiny inline Piped payload instead.
	_ = secondary

	pipedSecondary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"url":"/watch?v=abc12345678","title":"Fallback Video","thumbnail":"https://i.ytimg.com/vi/abc12345678/hqdefault.jpg","uploaderName":"Chan","uploaderUrl":"/channel/UCx","duration":42,"views":100,"uploadedDate":"1 day ago","uploaded":1700000000000,"uploaderVerified":true}]`))
	}))
	defer pipedSecondary.Close()

	c := NewBackendClient("piped")
	c.Presets = []string{primary.URL, pipedSecondary.URL}
	items, err := c.GetTrending(context.Background(), "US")
	if err != nil {
		t.Fatalf("GetTrending: %v", err)
	}
	if len(items) != 1 || items[0].Title != "Fallback Video" {
		t.Fatalf("got %+v, want Fallback Video from secondary", items)
	}
}

func TestCustomInstanceNeverFallsBack(t *testing.T) {
	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "bad gateway", 502)
	}))
	defer primary.Close()
	ok := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`[]`))
	}))
	defer ok.Close()

	c := NewBackendClient("piped")
	c.Presets = []string{ok.URL}
	c.Custom = primary.URL
	c.UseCustom = true
	_, err := c.GetTrending(context.Background(), "US")
	if err == nil {
		t.Fatal("expected error for dead custom instance")
	}
	if !strings.Contains(err.Error(), primary.URL) {
		t.Fatalf("error should name custom instance %s, got: %v", primary.URL, err)
	}
}

func TestNextpageStaysOnSessionInstance(t *testing.T) {
	var primaryOK atomic.Bool
	var primaryNextpageHits atomic.Int32
	var secondaryNextpageHits atomic.Int32

	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.HasPrefix(r.URL.Path, "/nextpage/") {
			primaryNextpageHits.Add(1)
		}
		if !primaryOK.Load() {
			http.Error(w, "bad gateway", 502)
			return
		}
		_, _ = w.Write([]byte(`{"comments":[{"author":"P","commentId":"1","commentText":"primary","commentedTime":"1d","commentorUrl":"/channel/UCp","hearted":false,"likeCount":0,"pinned":false,"thumbnail":"","verified":false}],"nextpage":"tok-pri","disabled":false}`))
	}))
	defer primary.Close()

	secondary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.HasPrefix(r.URL.Path, "/nextpage/") {
			secondaryNextpageHits.Add(1)
			_, _ = w.Write([]byte(`{"comments":[{"author":"S2","commentId":"2","commentText":"second page","commentedTime":"1d","commentorUrl":"/channel/UCs","hearted":false,"likeCount":0,"pinned":false,"thumbnail":"","verified":false}],"nextpage":"","disabled":false}`))
			return
		}
		_, _ = w.Write([]byte(`{"comments":[{"author":"S","commentId":"1","commentText":"first page","commentedTime":"1d","commentorUrl":"/channel/UCs","hearted":false,"likeCount":0,"pinned":false,"thumbnail":"","verified":false}],"nextpage":"tok-sec","disabled":false}`))
	}))
	defer secondary.Close()

	c := NewBackendClient("piped")
	c.Presets = []string{primary.URL, secondary.URL}

	page1, err := c.GetComments(context.Background(), "vid12345678", "")
	if err != nil || page1.Nextpage != "tok-sec" {
		t.Fatalf("page1 = %+v err=%v, want nextpage tok-sec from secondary", page1, err)
	}

	primaryOK.Store(true)
	page2, err := c.GetComments(context.Background(), "vid12345678", "tok-sec")
	if err != nil {
		t.Fatalf("page2: %v", err)
	}
	if secondaryNextpageHits.Load() != 1 || primaryNextpageHits.Load() != 0 {
		t.Fatalf("nextpage hits primary=%d secondary=%d, want 0/1", primaryNextpageHits.Load(), secondaryNextpageHits.Load())
	}
	if len(page2.Comments) != 1 || page2.Comments[0].Author != "S2" {
		t.Fatalf("page2 comments = %+v", page2.Comments)
	}
}

func TestTrendingParsesInvidiousFixture(t *testing.T) {
	srv := fixtureServer(t, map[string]string{"/api/v1/trending": "testdata/trending.json"})
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}
	items, err := c.GetTrending(context.Background(), "US")
	if err != nil {
		t.Fatalf("GetTrending: %v", err)
	}
	if len(items) != 3 {
		t.Fatalf("len=%d want 3", len(items))
	}
	if !strings.HasPrefix(items[0].URL, "/watch?v=") || items[0].Title == "" {
		t.Fatalf("first item = %+v", items[0])
	}
	if items[0].Uploaded <= 0 {
		t.Fatalf("uploaded not mapped from published: %+v", items[0])
	}
}

func TestGetStreamsInvidiousMapsAndProxies(t *testing.T) {
	srv := fixtureServer(t, map[string]string{"/api/v1/videos/dQw4w9WgXcQ": "testdata/streams.json"})
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}
	c.ProxyBase = "http://127.0.0.1:9999"

	s, err := c.GetStreams(context.Background(), "dQw4w9WgXcQ")
	if err != nil {
		t.Fatalf("GetStreams: %v", err)
	}
	if !strings.Contains(s.Title, "Rick Astley") {
		t.Fatalf("title = %q", s.Title)
	}
	if s.Dash == nil || !strings.HasPrefix(*s.Dash, "http://127.0.0.1:9999/manifest?u=") {
		t.Fatalf("dash not proxied: %v", s.Dash)
	}
	var v160 *PipedStream
	for i := range s.VideoStreams {
		if s.VideoStreams[i].Quality == "144p" && strings.Contains(s.VideoStreams[i].Codec, "avc1") {
			v160 = &s.VideoStreams[i]
		}
	}
	if v160 == nil || v160.InitEnd != 738 || v160.IndexStart != 739 {
		t.Fatalf("144p stream ranges not mapped: %+v", v160)
	}
	if !strings.HasPrefix(v160.URL, "http://127.0.0.1:9999/media?u=") {
		t.Fatalf("video stream url not proxied: %s", v160.URL)
	}
	if len(s.AudioStreams) == 0 || len(s.RelatedStreams) == 0 || len(s.Subtitles) == 0 {
		t.Fatalf("audio=%d related=%d subs=%d", len(s.AudioStreams), len(s.RelatedStreams), len(s.Subtitles))
	}
	if !strings.HasPrefix(s.Subtitles[0].URL, "http://127.0.0.1:9999/media?u=") {
		t.Fatalf("subtitle url not proxied/absolutized: %s", s.Subtitles[0].URL)
	}
}

func TestGetCommentsInvidiousMaps(t *testing.T) {
	srv := fixtureServer(t, map[string]string{"/api/v1/comments/dQw4w9WgXcQ": "testdata/comments.json"})
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}
	page, err := c.GetComments(context.Background(), "dQw4w9WgXcQ", "")
	if err != nil {
		t.Fatalf("GetComments: %v", err)
	}
	if len(page.Comments) == 0 || !strings.Contains(page.Comments[0].CommentText, "algebra teacher") {
		t.Fatalf("comments = %+v", page.Comments)
	}
	if page.Nextpage == "" {
		t.Fatal("continuation not mapped to nextpage")
	}
}

func TestInvidiousSuggestionsObjectShape(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/search/suggestions" || r.URL.Query().Get("q") != "lofi" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"query":"lofi","suggestions":["lofi","lofi girl","lofi beats"]}`))
	}))
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}
	got, err := c.Suggestions(context.Background(), "lofi")
	if err != nil || len(got) != 3 || got[1] != "lofi girl" {
		t.Fatalf("suggestions=%v err=%v", got, err)
	}
}

func TestGetChannelShortsInvidious(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/channels/UCx/shorts" {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("continuation") == "tok1" {
			_, _ = w.Write([]byte(`{"videos":[{"type":"video","title":"Short Two","videoId":"short22222","lengthSeconds":45,"published":1700000100}],"continuation":"tok2"}`))
			return
		}
		_, _ = w.Write([]byte(`{"videos":[{"type":"video","title":"Short One","videoId":"short11111","lengthSeconds":30,"published":1700000200}],"continuation":"tok1"}`))
	}))
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}
	page, err := c.GetChannelShorts(context.Background(), "UCx", "")
	if err != nil || page == nil || len(page.Items) != 1 || page.Items[0].Title != "Short One" || page.Nextpage != "tok1" {
		t.Fatalf("page1=%+v err=%v", page, err)
	}
	if !page.Items[0].IsShort {
		t.Fatalf("30s item should be marked short: %+v", page.Items[0])
	}
	page2, err := c.GetChannelShorts(context.Background(), "UCx", "tok1")
	if err != nil || page2 == nil || len(page2.Items) != 1 || page2.Nextpage != "tok2" {
		t.Fatalf("page2=%+v err=%v", page2, err)
	}
}

func TestGetPlaylistInvidiousMaps(t *testing.T) {
	srv := fixtureServer(t, map[string]string{"/api/v1/playlists/PLAID2jaooX6MPalf-erM4S-mDDiZp6NDX": "testdata/playlist.json"})
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}
	pl, err := c.GetPlaylist(context.Background(), "PLAID2jaooX6MPalf-erM4S-mDDiZp6NDX", "")
	if err != nil {
		t.Fatalf("GetPlaylist: %v", err)
	}
	if pl.Name == "" || pl.Videos != 54 {
		t.Fatalf("playlist = %+v", pl)
	}
	if len(pl.RelatedStreams) == 0 || pl.RelatedStreams[0].URL == "" {
		t.Fatalf("related = %+v", pl.RelatedStreams)
	}
}

func TestSearchInvidiousMapsTypes(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Query().Get("type") {
		case "channel":
			_, _ = w.Write([]byte(`[{"type":"channel","title":"Lofi Girl","authorId":"UCSJ4gkVC6NrvII8umztf0Ow","authorUrl":"/channel/UCSJ4gkVC6NrvII8umztf0Ow","authorVerified":true,"authorThumbnails":[{"url":"https://i.ytimg.com/avatar.jpg"}],"subCount":15800000,"videoCount":12,"description":"desc"}]`))
		case "playlist":
			_, _ = w.Write([]byte(`[{"type":"playlist","title":"Morning Coffee","playlistId":"PLAID2jaooX6MPalf-erM4S-mDDiZp6NDX","playlistThumbnail":"https://i.ytimg.com/vi/x/hqdefault.jpg","author":"Soul Lo Fi","authorId":"UCtBW-uOF5Xx4D4c1g4pRa6Q","authorUrl":"/channel/UCtBW-uOF5Xx4D4c1g4pRa6Q","videoCount":54,"videos":[]}]`))
		default:
			b, _ := os.ReadFile("testdata/search.json")
			_, _ = w.Write(b)
		}
	}))
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}

	vids, err := c.Search(context.Background(), "lofi", "videos", "")
	if err != nil || len(vids.Items) == 0 || vids.Items[0].Type != "stream" {
		t.Fatalf("videos search = %+v err=%v", vids, err)
	}
	chans, err := c.Search(context.Background(), "lofi", "channels", "")
	if err != nil || len(chans.Items) != 1 || chans.Items[0].Type != "channel" || chans.Items[0].SubscriberCount != 15800000 {
		t.Fatalf("channels search = %+v err=%v", chans, err)
	}
	pls, err := c.Search(context.Background(), "lofi", "playlists", "")
	if err != nil || len(pls.Items) != 1 || pls.Items[0].Type != "playlist" || pls.Items[0].Videos != 54 {
		t.Fatalf("playlists search = %+v err=%v", pls, err)
	}
	if !strings.Contains(pls.Items[0].URL, "list=PLAID2jaooX6MPalf-erM4S-mDDiZp6NDX") {
		t.Fatalf("playlist url = %q", pls.Items[0].URL)
	}
}
