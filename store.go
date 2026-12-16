package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Settings struct {
	Backend                string   `json:"backend"` // "piped"|"invidious"
	Instance               string   `json:"instance"`
	UseCustomInstance      bool     `json:"useCustomInstance"`
	Language               string   `json:"language"` // "en"|"ua"
	Region                 string   `json:"region"`   // "US"|"UA"
	Autoplay               bool     `json:"autoplay"`
	SponsorBlockEnabled    bool     `json:"sponsorBlockEnabled"`
	SponsorBlockCategories []string `json:"sponsorBlockCategories"`
	StartPage              string   `json:"startPage"` // "home"|"subscriptions"
}

func DefaultSettings() Settings {
	return Settings{
		Backend:                DefaultBackend,
		Instance:               DefaultInstance,
		Language:               "en",
		Region:                 "US",
		Autoplay:               true,
		SponsorBlockEnabled:    true,
		SponsorBlockCategories: []string{"sponsor"},
		StartPage:              "home",
	}
}

func normalizeSettings(s Settings) Settings {
	d := DefaultSettings()
	if s.Backend != BackendPiped && s.Backend != BackendInvidious {
		s.Backend = d.Backend
	}
	if strings.TrimSpace(s.Instance) == "" {
		s.Instance = d.Instance
	}
	if s.Language != "ua" && s.Language != "en" {
		s.Language = d.Language
	}
	if strings.TrimSpace(s.Region) == "" {
		s.Region = d.Region
	}
	if len(s.SponsorBlockCategories) == 0 {
		s.SponsorBlockCategories = d.SponsorBlockCategories
	}
	if s.StartPage != "subscriptions" && s.StartPage != "home" {
		s.StartPage = d.StartPage
	}
	return s
}

type Subscription struct {
	ChannelID string `json:"channelId"`
	Name      string `json:"name"`
	AvatarURL string `json:"avatarUrl"`
	URL       string `json:"url"`
}

type HistoryItem struct {
	VideoID      string `json:"videoId"`
	Title        string `json:"title"`
	Thumbnail    string `json:"thumbnail"`
	UploaderName string `json:"uploaderName"`
	UploaderURL  string `json:"uploaderUrl"`
	Duration     int64  `json:"duration"`
	Views        int64  `json:"views"`
	WatchedAt    int64  `json:"watchedAt"` // epoch ms
}

type storeData struct {
	Settings      Settings       `json:"settings"`
	Subscriptions []Subscription `json:"subscriptions"`
	History       []HistoryItem  `json:"history"`
	SearchHistory []string       `json:"searchHistory"`
}

const (
	maxHistory       = 200
	maxSearchHistory = 20
)

type Store struct {
	mu   sync.Mutex
	path string
	data storeData
}

func DefaultStorePath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		dir = "."
	}
	return filepath.Join(dir, "YTubeR", "store.json")
}

func NewStore(path string) (*Store, error) {
	s := &Store{path: path, data: storeData{Settings: DefaultSettings()}}
	b, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return s, nil
		}
		return nil, err
	}
	var loaded storeData
	if err := json.Unmarshal(b, &loaded); err != nil {
		// Corrupt file: preserve it as .bak and start from defaults.
		_ = os.Rename(path, path+".bak")
		return s, nil
	}
	s.data = loaded
	s.data.Settings = normalizeSettings(s.data.Settings)
	return s, nil
}

func (s *Store) saveLocked() error {
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "store-*.tmp")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmpName)
		return err
	}
	if err := os.Rename(tmpName, s.path); err != nil {
		_ = os.Remove(s.path)
		if err2 := os.Rename(tmpName, s.path); err2 != nil {
			os.Remove(tmpName)
			return err2
		}
	}
	return nil
}

func (s *Store) Settings() Settings {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Settings
	out.SponsorBlockCategories = append([]string(nil), s.data.Settings.SponsorBlockCategories...)
	return out
}

func (s *Store) SaveSettings(st Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Settings = normalizeSettings(st)
	return s.saveLocked()
}

func (s *Store) Subscriptions() []Subscription {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Subscription(nil), s.data.Subscriptions...)
}

func (s *Store) ToggleSubscription(sub Subscription) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i, existing := range s.data.Subscriptions {
		if existing.ChannelID == sub.ChannelID {
			s.data.Subscriptions = append(s.data.Subscriptions[:i], s.data.Subscriptions[i+1:]...)
			return false, s.saveLocked()
		}
	}
	s.data.Subscriptions = append(s.data.Subscriptions, sub)
	return true, s.saveLocked()
}

func (s *Store) IsSubscribed(channelID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, sub := range s.data.Subscriptions {
		if sub.ChannelID == channelID {
			return true
		}
	}
	return false
}

func (s *Store) History() []HistoryItem {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]HistoryItem(nil), s.data.History...)
}

func (s *Store) AddHistory(item HistoryItem) error {
	if item.VideoID == "" {
		return nil
	}
	if item.WatchedAt == 0 {
		item.WatchedAt = time.Now().UnixMilli()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	filtered := make([]HistoryItem, 0, len(s.data.History)+1)
	filtered = append(filtered, item)
	for _, h := range s.data.History {
		if h.VideoID != item.VideoID {
			filtered = append(filtered, h)
		}
	}
	if len(filtered) > maxHistory {
		filtered = filtered[:maxHistory]
	}
	s.data.History = filtered
	return s.saveLocked()
}

func (s *Store) RemoveHistory(videoID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.History[:0]
	for _, h := range s.data.History {
		if h.VideoID != videoID {
			out = append(out, h)
		}
	}
	s.data.History = out
	return s.saveLocked()
}

func (s *Store) ClearHistory() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.History = nil
	return s.saveLocked()
}

func (s *Store) AddSearchTerm(q string) error {
	q = strings.TrimSpace(q)
	if q == "" {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []string{q}
	for _, existing := range s.data.SearchHistory {
		if existing != q {
			out = append(out, existing)
		}
	}
	if len(out) > maxSearchHistory {
		out = out[:maxSearchHistory]
	}
	s.data.SearchHistory = out
	return s.saveLocked()
}

func (s *Store) SearchHistory() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.data.SearchHistory...)
}
