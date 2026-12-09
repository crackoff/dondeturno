package alert

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode"
)

// Throttle forwards at most one alert per kind per Window, and at most MaxPerHour in total. Suppressed
// alerts are counted; when a kind's window ends with suppressed alerts, one summary is forwarded
// ("N more like this in the last 10m; last: …"). The kind is the text with digits removed, cut to 40
// characters, so "SMS 12 … failed" and "SMS 13 … failed" are one kind.
type Throttle struct {
	Next       Notifier
	Window     time.Duration
	MaxPerHour int
	Now        func() time.Time // nil → time.Now
	// AfterFunc schedules the summary (nil → time.AfterFunc); tests replace it.
	AfterFunc func(d time.Duration, f func())

	mu     sync.Mutex
	kinds  map[string]*kindState
	hour   time.Time
	inHour int
}

type kindState struct {
	until      time.Time
	suppressed int
	last       string
	timerSet   bool
}

// NewThrottle returns a throttle in front of next.
func NewThrottle(next Notifier, window time.Duration, maxPerHour int) *Throttle {
	return &Throttle{Next: next, Window: window, MaxPerHour: maxPerHour}
}

func (t *Throttle) now() time.Time {
	if t.Now != nil {
		return t.Now()
	}
	return time.Now()
}

// Kind returns the grouping key of an alert text.
func Kind(text string) string {
	var b strings.Builder
	for _, r := range text {
		if !unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	k := strings.Join(strings.Fields(b.String()), " ")
	if r := []rune(k); len(r) > 40 {
		k = string(r[:40])
	}
	return k
}

// Alert implements Notifier.
func (t *Throttle) Alert(ctx context.Context, text string) {
	now := t.now()
	k := Kind(text)
	t.mu.Lock()
	if t.kinds == nil {
		t.kinds = map[string]*kindState{}
	}
	st := t.kinds[k]
	if st == nil {
		st = &kindState{}
		t.kinds[k] = st
	}
	if now.Before(st.until) || !t.takeHourly(now) {
		st.suppressed++
		st.last = text
		if !st.timerSet && now.Before(st.until) {
			st.timerSet = true
			after := t.AfterFunc
			if after == nil {
				after = func(d time.Duration, f func()) { time.AfterFunc(d, f) }
			}
			after(st.until.Sub(now), func() { t.flush(k) })
		}
		t.mu.Unlock()
		return
	}
	st.until = now.Add(t.Window)
	t.mu.Unlock()
	t.Next.Alert(ctx, text)
}

// takeHourly counts one message against the hourly cap (mu held).
func (t *Throttle) takeHourly(now time.Time) bool {
	if t.MaxPerHour <= 0 {
		return true
	}
	if now.Sub(t.hour) >= time.Hour {
		t.hour, t.inHour = now, 0
	}
	if t.inHour >= t.MaxPerHour {
		return false
	}
	t.inHour++
	return true
}

func (t *Throttle) flush(k string) {
	t.mu.Lock()
	st := t.kinds[k]
	if st == nil || st.suppressed == 0 {
		if st != nil {
			st.timerSet = false
		}
		t.mu.Unlock()
		return
	}
	n, last := st.suppressed, st.last
	st.suppressed, st.last, st.timerSet = 0, "", false
	now := t.now()
	ok := t.takeHourly(now)
	if ok {
		st.until = now.Add(t.Window)
	}
	t.mu.Unlock()
	if ok {
		t.Next.Alert(context.Background(), fmt.Sprintf("%d more like this in the last %s; last: %s", n, t.Window, last))
	}
}
