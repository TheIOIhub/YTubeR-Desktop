package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestGetHomeAllUsesTrending(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/trending" {
			http.NotFound(w, r)
			return
		}
		b, _ := os.ReadFile("testdata/trending.json")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(b)
	}))
	defer srv.Close()
	a := &App{client: NewBackendClient("invidious")}
	a.client.Presets = []string{srv.URL}
	items, err := a.GetHome("US", "all")
	if err != nil || len(items) != 3 {
		t.Fatalf("GetHome all = %v err=%v", items, err)
	}
}

func TestGetHomeCategoryUkrainianQuery(t *testing.T) {
	var gotQ, gotType string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotQ = r.URL.Query().Get("q")
		gotType = r.URL.Query().Get("type")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"type":"video","title":"UA Music","videoId":"vid12345678","lengthSeconds":100,"published":1700000000}]`))
	}))
	defer srv.Close()
	a := &App{client: NewBackendClient("invidious")}
	a.client.Presets = []string{srv.URL}
	items, err := a.GetHome("UA", "music")
	if err != nil || len(items) != 1 || items[0].Title != "UA Music" {
		t.Fatalf("items=%v err=%v", items, err)
	}
	if gotQ != "музика" || gotType != "video" {
		t.Fatalf("search query q=%q type=%q want музика/video", gotQ, gotType)
	}
}

func TestSaveSettingsAppliesKindAndPresetFirst(t *testing.T) {
	store, _ := NewStore(filepath.Join(t.TempDir(), "store.json"))
	a := &App{store: store, client: NewBackendClient("invidious")}
	st := DefaultSettings()
	st.Backend = BackendPiped
	st.Instance = "https://pipedapi.private.coffee"
	if err := a.SaveSettings(st); err != nil {
		t.Fatal(err)
	}
	if a.client.Kind != BackendPiped {
		t.Fatalf("kind=%s", a.client.Kind)
	}
	if len(a.client.Presets) == 0 || a.client.Presets[0] != "https://pipedapi.private.coffee" {
		t.Fatalf("presets=%v", a.client.Presets)
	}
}
