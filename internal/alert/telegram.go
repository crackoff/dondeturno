package alert

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// Telegram posts alerts with the Bot API (sendMessage). Sends run in the background; Wait flushes them.
type Telegram struct {
	Token   string
	Chat    string
	APIBase string // default https://api.telegram.org (tests override)
	Client  *http.Client
	Logger  *slog.Logger
	wg      sync.WaitGroup
}

// Alert implements Notifier (non-blocking).
func (t *Telegram) Alert(_ context.Context, text string) {
	t.wg.Add(1)
	go func() {
		defer t.wg.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		if err := t.Send(ctx, text); err != nil && t.Logger != nil {
			t.Logger.Warn("telegram alert not sent", "err", err)
		}
	}()
}

// Wait blocks until pending sends finish or ctx is done.
func (t *Telegram) Wait(ctx context.Context) {
	done := make(chan struct{})
	go func() { t.wg.Wait(); close(done) }()
	select {
	case <-done:
	case <-ctx.Done():
	}
}

// Send posts one message synchronously.
func (t *Telegram) Send(ctx context.Context, text string) error {
	if len(text) > 3500 {
		text = text[:3500]
		for !utf8.ValidString(text) {
			text = text[:len(text)-1]
		}
		text += "…"
	}
	body, _ := json.Marshal(map[string]any{"chat_id": t.Chat, "text": "DondeTurno: " + text, "disable_web_page_preview": true})
	base := t.APIBase
	if base == "" {
		base = "https://api.telegram.org"
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/bot"+t.Token+"/sendMessage", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	cl := t.Client
	if cl == nil {
		cl = http.DefaultClient
	}
	res, err := cl.Do(req)
	if err != nil {
		// The URL holds the bot token: never log it.
		return fmt.Errorf("telegram: request failed")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 500))
		return fmt.Errorf("telegram: %s: %s", res.Status, strings.TrimSpace(string(b)))
	}
	return nil
}
