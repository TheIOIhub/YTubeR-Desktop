package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestStoreDefaultsOnMissingFile(t *testing.T) {
	s, err := NewStore(filepath.Join(t.TempDir(), "store.json"))
	if err != nil {
		t.Fatal(err)
	}
	st := s.Settings()
	if st.Language != "en" || st.Region != "US" || st.Backend != BackendInvidious || st.Instance != DefaultInstance {
		t.Fatalf("defaults = %+v", st)
	}
	if !st.Autoplay || !st.SponsorBlockEnabled || len(st.SponsorBlockCategories) != 1 {
		t.Fatalf("defaults toggles = %+v", st)
	}
}

func TestStoreCorruptFileBackedUpAndDefaults(t *testing.T) {
	p := filepath.Join(t.TempDir(), "store.json")
	if err := os.WriteFile(p, []byte("{garbage"), 0o644); err != nil {
		t.Fatal(err)
	}
	s, err := NewStore(p)
	if err != nil {
		t.Fatal(err)
	}
	if s.Settings().Language != "en" {
		t.Fatalf("want defaults after corrupt file, got %+v", s.Settings())
	}
	bak, err := os.ReadFile(p + ".bak")
	if err != nil || string(bak) != "{garbage" {
		t.Fatalf("bak = %q err=%v", bak, err)
	}
}

func TestToggleSubscriptionRoundtrip(t *testing.T) {
	p := filepath.Join(t.TempDir(), "store.json")
	s, _ := NewStore(p)
	sub := Subscription{ChannelID: "UC123", Name: "Chan", AvatarURL: "https://i.ytimg.com/a.jpg", URL: "/channel/UC123"}
	on, err := s.ToggleSubscription(sub)
	if err != nil || !on || !s.IsSubscribed("UC123") {
		t.Fatalf("toggle on = %v err=%v subscribed=%v", on, err, s.IsSubscribed("UC123"))
	}
	s2, _ := NewStore(p)
	if !s2.IsSubscribed("UC123") {
		t.Fatal("subscription not persisted across reload")
	}
	off, err := s.ToggleSubscription(sub)
	if err != nil || off || s.IsSubscribed("UC123") {
		t.Fatalf("toggle off = %v err=%v", off, err)
	}
}

func TestAddHistoryDedupesAndCaps(t *testing.T) {
	s, _ := NewStore(filepath.Join(t.TempDir(), "store.json"))
	_ = s.AddHistory(HistoryItem{VideoID: "v1", Title: "One"})
	_ = s.AddHistory(HistoryItem{VideoID: "v2", Title: "Two"})
	_ = s.AddHistory(HistoryItem{VideoID: "v1", Title: "One Again"})
	h := s.History()
	if len(h) != 2 || h[0].VideoID != "v1" || h[0].Title != "One Again" {
		t.Fatalf("history = %+v", h)
	}
	for i := 0; i < 205; i++ {
		_ = s.AddHistory(HistoryItem{VideoID: "vx", Title: "x"}) // same id replaced each time, keeps len
		_ = s.RemoveHistory("vx")
		_ = s.AddHistory(HistoryItem{VideoID: string(rune('a'+i%26)) + string(rune('0'+i/26)), Title: "t"})
	}
	if got := len(s.History()); got > 200 {
		t.Fatalf("history len=%d want <=200", got)
	}
	if err := s.ClearHistory(); err != nil || len(s.History()) != 0 {
		t.Fatalf("clear: err=%v len=%d", err, len(s.History()))
	}
}

func TestSearchHistoryDedupesAndCaps(t *testing.T) {
	s, _ := NewStore(filepath.Join(t.TempDir(), "store.json"))
	_ = s.AddSearchTerm("lofi")
	_ = s.AddSearchTerm("lofi")
	for i := 0; i < 25; i++ {
		_ = s.AddSearchTerm("term" + string(rune('a'+i%26)) + string(rune('0'+i/26)))
	}
	got := s.SearchHistory()
	if len(got) != 20 {
		t.Fatalf("search history len=%d want 20 cap, got %v", len(got), got)
	}
}
