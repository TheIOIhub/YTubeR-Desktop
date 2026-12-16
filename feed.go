package main

import (
	"context"
	"sort"
	"sync"
	"time"
)

// AggregateFeed fans out one channel call per subscription (concurrency 5,
// per-call timeout 10s), merges RelatedStreams, and sorts newest first by
// Uploaded. Partial failures are skipped silently.
func AggregateFeed(ctx context.Context, client *BackendClient, subs []Subscription, limitPerChannel int) []StreamItem {
	if limitPerChannel <= 0 {
		limitPerChannel = 5
	}
	results := make([]StreamItem, 0)
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 5)
	for _, sub := range subs {
		if sub.ChannelID == "" {
			continue
		}
		wg.Add(1)
		go func(channelID string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			callCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
			defer cancel()
			ch, err := client.GetChannel(callCtx, channelID, "")
			if err != nil || ch == nil {
				return
			}
			items := ch.RelatedStreams
			if len(items) > limitPerChannel {
				items = items[:limitPerChannel]
			}
			mu.Lock()
			results = append(results, items...)
			mu.Unlock()
		}(sub.ChannelID)
	}
	wg.Wait()
	sort.SliceStable(results, func(i, j int) bool {
		return results[i].Uploaded > results[j].Uploaded
	})
	return results
}
