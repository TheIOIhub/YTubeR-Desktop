package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGetSegments404IsEmpty(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.NotFound(w, r)
	}))
	defer srv.Close()
	sb := &SponsorBlock{HTTP: http.DefaultClient, BaseURL: srv.URL}
	segs, err := sb.GetSegments(context.Background(), "dQw4w9WgXcQ", []string{"sponsor"})
	if err != nil || len(segs) != 0 {
		t.Fatalf("segs=%v err=%v want empty,nil", segs, err)
	}
}

func TestGetSegmentsParsesAndRepeatsCategory(t *testing.T) {
	var cats []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cats = r.URL.Query()["category"]
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"UUID":"u1","category":"sponsor","segment":[12.5,30],"actionType":"skip","videoDuration":213},{"UUID":"u2","category":"intro","segment":[0,5],"actionType":"skip","videoDuration":213}]`))
	}))
	defer srv.Close()
	sb := &SponsorBlock{HTTP: http.DefaultClient, BaseURL: srv.URL}
	segs, err := sb.GetSegments(context.Background(), "dQw4w9WgXcQ", []string{"sponsor", "intro"})
	if err != nil {
		t.Fatal(err)
	}
	if len(cats) != 2 || cats[0] != "sponsor" || cats[1] != "intro" {
		t.Fatalf("category params = %v", cats)
	}
	if len(segs) != 2 || segs[0].Segment != [2]float64{12.5, 30} || segs[0].ActionType != "skip" {
		t.Fatalf("segs = %+v", segs)
	}
}

func TestAggregateFeedSortsAndToleratesFailure(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v1/channels/UC1":
			_, _ = w.Write([]byte(`{"author":"One","authorId":"UC1","latestVideos":[{"type":"video","title":"Old","videoId":"v-old","lengthSeconds":10,"published":100,"publishedText":"1 day ago"}]}`))
		case "/api/v1/channels/UC2":
			_, _ = w.Write([]byte(`{"author":"Two","authorId":"UC2","latestVideos":[{"type":"video","title":"New","videoId":"v-new","lengthSeconds":10,"published":300,"publishedText":"1 hour ago"}]}`))
		default:
			http.Error(w, "boom", 500)
		}
	}))
	defer srv.Close()
	c := NewBackendClient("invidious")
	c.Presets = []string{srv.URL}
	subs := []Subscription{{ChannelID: "UC1"}, {ChannelID: "UC2"}, {ChannelID: "UCbroken"}}
	items := AggregateFeed(context.Background(), c, subs, 5)
	if len(items) != 2 || items[0].Title != "New" || items[1].Title != "Old" {
		t.Fatalf("feed = %+v", items)
	}
}
