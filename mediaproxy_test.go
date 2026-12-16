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

func TestMediaURLRoundtrip(t *testing.T) {
	orig := "https://example.com/videoplayback?a=1&b=two words"
	got, err := decodeMediaURL(encodeMediaURL(orig))
	if err != nil || got != orig {
		t.Fatalf("roundtrip = %q, %v; want %q", got, err, orig)
	}
}
