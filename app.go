package main

import (
	"context"
	"fmt"
)

// App struct
type App struct {
	ctx       context.Context
	proxy     *mediaProxy
	proxyBase string
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	proxy, err := startMediaProxy()
	if err == nil {
		a.proxy = proxy
		a.proxyBase = proxy.base
	}
}

// MediaProxyBase returns the localhost media proxy base URL ("" if it failed to start).
func (a *App) MediaProxyBase() string {
	return a.proxyBase
}

// Greet returns a greeting for the given name
func (a *App) Greet(name string) string {
	return fmt.Sprintf("Hello %s, It's show time!", name)
}
