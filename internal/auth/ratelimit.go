package auth

import (
	"sync"
	"time"
)

// Limiter is an in-memory sliding-window rate limiter (one app instance, §5.2).
type Limiter struct {
	mu   sync.Mutex
	hits map[string][]time.Time
	now  func() time.Time
	ops  int
}

// NewLimiter returns an empty limiter. now is the time source (nil → time.Now).
func NewLimiter(now ...func() time.Time) *Limiter {
	l := &Limiter{hits: map[string][]time.Time{}, now: time.Now}
	if len(now) > 0 && now[0] != nil {
		l.now = now[0]
	}
	return l
}

// Allow records a hit for key and reports whether it is within limit hits per window.
// A denied hit is not recorded.
func (l *Limiter) Allow(key string, limit int, window time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	cut := now.Add(-window)
	h := l.hits[key]
	i := 0
	for i < len(h) && !h[i].After(cut) {
		i++
	}
	h = h[i:]
	if len(h) >= limit {
		l.hits[key] = h
		return false
	}
	l.hits[key] = append(h, now)
	l.ops++
	if l.ops%1000 == 0 {
		l.gc(now)
	}
	return true
}

// Reset forgets all hits (tests).
func (l *Limiter) Reset() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.hits = map[string][]time.Time{}
}

// gc drops keys whose newest hit is older than the longest window we use (1 hour).
func (l *Limiter) gc(now time.Time) {
	for k, h := range l.hits {
		if len(h) == 0 || now.Sub(h[len(h)-1]) > time.Hour {
			delete(l.hits, k)
		}
	}
}
