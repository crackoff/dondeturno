package alert

import (
	"sync"
	"time"
)

// Spike detects bursts: Hit records one event and reports true when Threshold events happened within
// Window (then it starts counting again).
type Spike struct {
	Threshold int
	Window    time.Duration

	mu    sync.Mutex
	times []time.Time
}

// NewSpike returns a detector.
func NewSpike(threshold int, window time.Duration) *Spike {
	return &Spike{Threshold: threshold, Window: window}
}

// Hit records an event at now; returns whether the threshold was reached and the count in the window.
func (s *Spike) Hit(now time.Time) (bool, int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cut := now.Add(-s.Window)
	i := 0
	for i < len(s.times) && !s.times[i].After(cut) {
		i++
	}
	s.times = append(s.times[i:], now)
	n := len(s.times)
	if n >= s.Threshold {
		s.times = s.times[:0]
		return true, n
	}
	return false, n
}
