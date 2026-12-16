package main

import (
	"encoding/base64"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

// Media proxy: googlevideo segment URLs carry no CORS headers, so the
// WebView2 player cannot fetch them cross-origin. All media (segments and
// manifests) is routed through this localhost proxy, which forwards Range
// requests and rewrites manifest BaseURLs to proxy URLs.

const mediaUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

func encodeMediaURL(u string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(u))
}

func decodeMediaURL(s string) (string, error) {
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

var baseURLRe = regexp.MustCompile(`<BaseURL>([^<]+)</BaseURL>`)

// rewriteManifestURLs replaces every <BaseURL> with a proxy URL under prefix
// (e.g. "http://127.0.0.1:1234"). XML-escaped ampersands in the original URL
// are unescaped before encoding.
func rewriteManifestURLs(manifest, prefix string) string {
	return baseURLRe.ReplaceAllStringFunc(manifest, func(m string) string {
		orig := baseURLRe.FindStringSubmatch(m)[1]
		orig = strings.ReplaceAll(orig, "&amp;", "&")
		return "<BaseURL>" + prefix + "/media?u=" + encodeMediaURL(orig) + "</BaseURL>"
	})
}

type mediaProxy struct {
	base   string
	client *http.Client
}

func startMediaProxy() (*mediaProxy, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	p := &mediaProxy{
		base:   "http://" + ln.Addr().String(),
		client: &http.Client{},
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/media", p.handleMedia)
	mux.HandleFunc("/manifest", p.handleManifest)
	mux.HandleFunc("/hls", p.handleHLS)
	go func() { _ = http.Serve(ln, mux) }()
	return p, nil
}

func (p *mediaProxy) fetchUpstream(r *http.Request, target string, timeout time.Duration) (*http.Response, error) {
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", mediaUserAgent)
	if v := r.Header.Get("Range"); v != "" {
		req.Header.Set("Range", v)
	}
	client := p.client
	if timeout > 0 {
		client = &http.Client{Timeout: timeout, Transport: p.client.Transport}
	}
	return client.Do(req)
}

func (p *mediaProxy) handleMedia(w http.ResponseWriter, r *http.Request) {
	target, err := decodeMediaURL(r.URL.Query().Get("u"))
	if err != nil || target == "" {
		http.Error(w, "bad media url", http.StatusBadRequest)
		return
	}
	resp, err := p.fetchUpstream(r, target, 0)
	if err != nil {
		http.Error(w, fmt.Sprintf("upstream media fetch failed: %v", err), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges")
	for _, h := range []string{"Content-Type", "Content-Range", "Accept-Ranges", "Content-Length"} {
		if v := resp.Header.Get(h); v != "" {
			w.Header().Set(h, v)
		}
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

func (p *mediaProxy) handleManifest(w http.ResponseWriter, r *http.Request) {
	target, err := decodeMediaURL(r.URL.Query().Get("u"))
	if err != nil || target == "" {
		http.Error(w, "bad manifest url", http.StatusBadRequest)
		return
	}
	resp, err := p.fetchUpstream(r, target, 30*time.Second)
	if err != nil {
		http.Error(w, fmt.Sprintf("upstream manifest fetch failed: %v", err), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		http.Error(w, fmt.Sprintf("upstream manifest status %d", resp.StatusCode), http.StatusBadGateway)
		return
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		http.Error(w, "manifest read failed", http.StatusBadGateway)
		return
	}
	prefix := "http://" + r.Host
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Content-Type", "application/dash+xml")
	_, _ = io.WriteString(w, rewriteManifestURLs(string(body), prefix))
}

var hlsURIAttrRe = regexp.MustCompile(`URI="([^"]+)"`)

// rewriteHLSPlaylist rewrites every URI line and URI="..." attribute to a
// proxy URL, resolving relatives against the original playlist URL.
// Playlist URIs (paths ending in .m3u8) go to /hls, segments to /media.
func rewriteHLSPlaylist(content, prefix, playlistURL string) string {
	base, _ := url.Parse(playlistURL)
	resolve := func(raw string) string {
		abs := raw
		if base != nil {
			if u, err := url.Parse(raw); err == nil {
				abs = base.ResolveReference(u).String()
			}
		}
		kind := "media"
		if u, err := url.Parse(abs); err == nil && strings.HasSuffix(strings.ToLower(u.Path), ".m3u8") {
			kind = "hls"
		}
		return prefix + "/" + kind + "?u=" + encodeMediaURL(abs)
	}
	lines := strings.Split(content, "\n")
	for i, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		if strings.HasPrefix(trimmed, "#") {
			lines[i] = hlsURIAttrRe.ReplaceAllStringFunc(line, func(m string) string {
				orig := hlsURIAttrRe.FindStringSubmatch(m)[1]
				return `URI="` + resolve(orig) + `"`
			})
			continue
		}
		lines[i] = resolve(trimmed)
	}
	return strings.Join(lines, "\n")
}

func (p *mediaProxy) handleHLS(w http.ResponseWriter, r *http.Request) {
	target, err := decodeMediaURL(r.URL.Query().Get("u"))
	if err != nil || target == "" {
		http.Error(w, "bad hls url", http.StatusBadRequest)
		return
	}
	resp, err := p.fetchUpstream(r, target, 30*time.Second)
	if err != nil {
		http.Error(w, fmt.Sprintf("upstream hls fetch failed: %v", err), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		http.Error(w, fmt.Sprintf("upstream hls status %d", resp.StatusCode), http.StatusBadGateway)
		return
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		http.Error(w, "hls read failed", http.StatusBadGateway)
		return
	}
	prefix := "http://" + r.Host
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
	_, _ = io.WriteString(w, rewriteHLSPlaylist(string(body), prefix, target))
}
