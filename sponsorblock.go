package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

type Segment struct {
	UUID          string     `json:"UUID"`
	Category      string     `json:"category"`
	ActionType    string     `json:"actionType"`
	Segment       [2]float64 `json:"segment"`
	VideoDuration float64    `json:"videoDuration"`
}

type SponsorBlock struct {
	HTTP    *http.Client
	BaseURL string
}

func NewSponsorBlock() *SponsorBlock {
	return &SponsorBlock{
		HTTP:    &http.Client{Timeout: 15 * time.Second},
		BaseURL: "https://sponsor.ajay.app",
	}
}

// GetSegments returns skip segments for a video. A 404 (no segments known)
// is an empty result, not an error.
func (s *SponsorBlock) GetSegments(ctx context.Context, videoID string, categories []string) ([]Segment, error) {
	if len(categories) == 0 {
		categories = []string{"sponsor"}
	}
	q := url.Values{}
	for _, c := range categories {
		q.Add("category", c)
	}
	u := s.BaseURL + "/api/skipSegments/" + url.PathEscape(videoID) + "?" + q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", mediaUserAgent)
	req.Header.Set("Accept", "application/json")
	resp, err := s.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return []Segment{}, nil
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return nil, fmt.Errorf("sponsorblock status %d", resp.StatusCode)
	}
	var segs []Segment
	if err := json.Unmarshal(body, &segs); err != nil {
		return nil, err
	}
	if segs == nil {
		segs = []Segment{}
	}
	return segs, nil
}
