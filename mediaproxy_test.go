package main

import (
	"encoding/base64"
	"strings"
	"testing"
)

func TestRewriteManifestURLs(t *testing.T) {
	manifest := `<MPD><Period><AdaptationSet mimeType="video/webm"><Representation><BaseURL>https://rr1---sn.googlevideo.com/videoplayback?itag=247&amp;x=1</BaseURL></Representation></AdaptationSet></Period></MPD>`
	got := rewriteManifestURLs(manifest, "http://127.0.0.1:9999")
	wantEnc := base64.RawURLEncoding.EncodeToString([]byte("https://rr1---sn.googlevideo.com/videoplayback?itag=247&x=1"))
	want := "http://127.0.0.1:9999/media?u=" + wantEnc
	if !strings.Contains(got, want) {
		t.Fatalf("rewritten manifest does not contain proxy url %q:\n%s", want, got)
	}
	if strings.Contains(got, "googlevideo.com/videoplayback?itag=247") {
		t.Fatalf("original segment url leaked into manifest:\n%s", got)
	}
}

func TestRewriteHLSPlaylist(t *testing.T) {
	playlist := "#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"aac\",URI=\"audio.m3u8\"\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nvideo.m3u8\n#EXTINF:10.0,\nhttps://rr1---sn.googlevideo.com/videoplayback?itag=160\n"
	got := rewriteHLSPlaylist(playlist, "http://127.0.0.1:9999", "https://example.com/hls/master.m3u8")
	if strings.Contains(got, "video.m3u8") && !strings.Contains(got, "/media?u=") {
		t.Fatalf("relative segment not rewritten:\n%s", got)
	}
	if !strings.Contains(got, "http://127.0.0.1:9999/media?u=") {
		t.Fatalf("proxy urls missing:\n%s", got)
	}
	if strings.Contains(got, "googlevideo.com/videoplayback?itag=160") {
		t.Fatalf("absolute segment url leaked:\n%s", got)
	}
	if !strings.Contains(got, "#EXT-X-MEDIA") {
		t.Fatalf("tag lines must be preserved:\n%s", got)
	}
}

func TestMediaURLRoundtrip(t *testing.T) {
	orig := "https://example.com/videoplayback?a=1&b=two words"
	got, err := decodeMediaURL(encodeMediaURL(orig))
	if err != nil || got != orig {
		t.Fatalf("roundtrip = %q, %v; want %q", got, err, orig)
	}
}
