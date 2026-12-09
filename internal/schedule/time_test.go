package schedule_test

import (
	"testing"
	"time"

	"dondeturno/internal/schedule"
)

func TestLocalToUTC(t *testing.T) {
	t.Parallel()
	mvd, _ := schedule.Location("America/Montevideo")
	ny, _ := schedule.Location("America/New_York")
	cases := []struct {
		name string
		loc  *time.Location
		day  time.Time
		h, m int
		want string
	}{
		{"montevideo", mvd, schedule.Day(2026, 12, 8), 8, 0, "2026-12-08T11:00:00Z"},
		{"ny winter", ny, schedule.Day(2027, 3, 13), 8, 0, "2027-03-13T13:00:00Z"},
		{"ny summer", ny, schedule.Day(2027, 3, 15), 8, 0, "2027-03-15T12:00:00Z"},
		{"ny gap moves forward", ny, schedule.Day(2027, 3, 14), 2, 30, "2027-03-14T07:30:00Z"}, // 03:30 EDT
		{"ny ambiguous takes first", ny, schedule.Day(2026, 11, 1), 1, 30, "2026-11-01T05:30:00Z"},
		{"ny midnight", ny, schedule.Day(2027, 3, 14), 0, 0, "2027-03-14T05:00:00Z"},
	}
	for _, c := range cases {
		got := schedule.LocalToUTC(c.day, c.h, c.m, c.loc).Format(time.RFC3339)
		if got != c.want {
			t.Errorf("%s: got %s want %s", c.name, got, c.want)
		}
	}
}

func TestDateHelpers(t *testing.T) {
	t.Parallel()
	d := schedule.Day(2026, 12, 13) // Sunday
	if schedule.ISOWeekday(d) != 7 || schedule.Monday(d) != schedule.Day(2026, 12, 7) {
		t.Fatal(schedule.ISOWeekday(d), schedule.Monday(d))
	}
	if h, m, err := schedule.ParseClock("08:30:00"); err != nil || h != 8 || m != 30 {
		t.Fatal(h, m, err)
	}
	if _, _, err := schedule.ParseClock("24:00"); err == nil {
		t.Fatal("24:00 accepted")
	}
}
