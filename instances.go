package main

// Backend kinds.
const (
	BackendPiped     = "piped"
	BackendInvidious = "invidious"
)

// Preset public instances (ordered). Invidious default comes from Spike 0
// (docs/spike0-results.md): yt.chocolatemoo53.com is currently the only
// API-enabled instance on the official Invidious list. Piped presets are
// metadata-capable fallbacks; their /streams extraction is currently broken
// for most current videos (see spike results).
var PresetInvidiousInstances = []string{
	"https://yt.chocolatemoo53.com",
}

var PresetPipedInstances = []string{
	"https://pipedapi.ducks.party",
	"https://api.piped.private.coffee",
	"https://pipedapi.kavin.rocks",
}

// PresetInstances kept for compatibility with the original plan naming;
// it aliases the Invidious presets (the shipped default backend).
var PresetInstances = PresetInvidiousInstances

var DefaultInstance = PresetInvidiousInstances[0]
var DefaultBackend = BackendInvidious

func presetsForKind(kind string) []string {
	if kind == BackendPiped {
		return PresetPipedInstances
	}
	return PresetInvidiousInstances
}
