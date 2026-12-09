// Package schedule holds the rules for schedules, weekly templates and sessions (§6.3): template expansion
// (gym-local wall time + IANA timezone → UTC, DST-safe), template and session edits that move bookings, and the
// confirm-then-cancel flows for deletes.
package schedule

import (
	"fmt"
	"sync"
	"time"
	_ "time/tzdata" // gym timezones work even where the OS has no zoneinfo
)

// WindowDays is the rolling expansion window (8 weeks), counted from today in the gym's timezone.
const WindowDays = 56

// Dates are time.Time values at 00:00 UTC (what the driver returns for DATE columns).

// Day returns the date y-m-d.
func Day(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }

// DateOf drops the clock of t, keeping its calendar date as written.
func DateOf(t time.Time) time.Time { return Day(t.Year(), t.Month(), t.Day()) }

// LocalDate is the calendar date of instant t in loc.
func LocalDate(t time.Time, loc *time.Location) time.Time { return DateOf(t.In(loc)) }

// ISOWeekday returns 1 = Monday … 7 = Sunday.
func ISOWeekday(d time.Time) int {
	w := int(d.Weekday())
	if w == 0 {
		return 7
	}
	return w
}

// Monday returns the Monday of d's week.
func Monday(d time.Time) time.Time { return d.AddDate(0, 0, 1-ISOWeekday(d)) }

// MaxDate / MinDate.
func MaxDate(a time.Time, b ...time.Time) time.Time {
	for _, x := range b {
		if x.After(a) {
			a = x
		}
	}
	return a
}

func MinDate(a time.Time, b ...time.Time) time.Time {
	for _, x := range b {
		if x.Before(a) {
			a = x
		}
	}
	return a
}

// ParseClock parses "HH:MM" or "HH:MM:SS" (TIME column) into hour and minute.
func ParseClock(s string) (h, m int, err error) {
	var sec int
	switch len(s) {
	case 5:
		_, err = fmt.Sscanf(s, "%02d:%02d", &h, &m)
	case 8:
		_, err = fmt.Sscanf(s, "%02d:%02d:%02d", &h, &m, &sec)
	default:
		err = fmt.Errorf("bad time %q", s)
	}
	if err == nil && (h < 0 || h > 23 || m < 0 || m > 59) {
		err = fmt.Errorf("bad time %q", s)
	}
	return
}

// DBClock formats a TIME value.
func DBClock(h, m int) string { return fmt.Sprintf("%02d:%02d:00", h, m) }

// HHMM turns a TIME value ("08:00:00") into the API's "08:00".
func HHMM(s string) string {
	if len(s) >= 5 {
		return s[:5]
	}
	return s
}

// LocalClock is the "HH:MM" wall time of instant t in loc.
func LocalClock(t time.Time, loc *time.Location) string { return t.In(loc).Format("15:04") }

// LocalToUTC converts a gym-local date and wall time to a UTC instant. DST-safe: an ambiguous wall time
// (clocks going back) takes the first occurrence; a wall time inside a gap (clocks going forward) is moved
// forward by the gap (02:30 → 03:30).
func LocalToUTC(d time.Time, h, m int, loc *time.Location) time.Time {
	wall := time.Date(d.Year(), d.Month(), d.Day(), h, m, 0, 0, time.UTC)
	offsets := []int{}
	_, o := time.Date(d.Year(), d.Month(), d.Day(), h, m, 0, 0, loc).Zone()
	offsets = append(offsets, o)
	for _, probe := range []time.Time{wall.Add(-26 * time.Hour), wall.Add(26 * time.Hour)} {
		_, o := probe.In(loc).Zone()
		offsets = append(offsets, o)
	}
	var best time.Time
	found := false
	for _, off := range offsets {
		u := wall.Add(-time.Duration(off) * time.Second)
		lt := u.In(loc)
		if lt.Year() == d.Year() && lt.YearDay() == d.YearDay() && lt.Hour() == h && lt.Minute() == m {
			if !found || u.Before(best) {
				best, found = u, true
			}
		}
	}
	if found {
		return best.UTC()
	}
	// Gap: use the offset in effect before the transition.
	_, off := wall.Add(-26 * time.Hour).In(loc).Zone()
	return wall.Add(-time.Duration(off) * time.Second).UTC()
}

var (
	locMu    sync.Mutex
	locCache = map[string]*time.Location{}
)

// Location loads (and caches) an IANA timezone.
func Location(name string) (*time.Location, error) {
	locMu.Lock()
	defer locMu.Unlock()
	if l, ok := locCache[name]; ok {
		return l, nil
	}
	l, err := time.LoadLocation(name)
	if err != nil {
		return nil, fmt.Errorf("gym timezone %q: %w", name, err)
	}
	locCache[name] = l
	return l, nil
}
