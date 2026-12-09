package phone

import "testing"

func TestParse(t *testing.T) {
	ok := []struct{ country, typed, want string }{
		// Uruguay
		{"UY", "099 123 456", "+59899123456"},
		{"UY", "99 123 456", "+59899123456"},
		{"UY", "+598 99 123 456", "+59899123456"},
		{"UY", "0059899123456", "+59899123456"},
		{"UY", "094-310-553", "+59894310553"},
		// Argentina: all forms end as +54 9 …
		{"AR", "+54 9 11 5555-0106", "+5491155550106"},
		{"AR", "011 15 5555-0106", "+5491155550106"},
		{"AR", "011 15-5555-0106", "+5491155550106"},
		{"AR", "11 15 5555 0106", "+5491155550106"},
		{"AR", "11 5555 0106", "+5491155550106"},
		{"AR", "+54 11 5555 0106", "+5491155550106"},
		{"AR", "+54 11 15 5555 0106", "+5491155550106"},
		{"AR", "0351 15 555 1234", "+5493515551234"},
		{"AR", "9 11 5555 0106", "+5491155550106"},
		// Brazil
		{"BR", "11 91234-0107", "+5511912340107"},
		{"BR", "(11) 91234-0107", "+5511912340107"},
		{"BR", "+55 11 91234 0107", "+5511912340107"},
		// The + overrides the chosen country.
		{"UY", "+54 9 11 5555 0106", "+5491155550106"},
	}
	for _, c := range ok {
		got, err := Parse(c.country, c.typed)
		if err != nil || got != c.want {
			t.Errorf("Parse(%q, %q) = %q, %v; want %q", c.country, c.typed, got, err, c.want)
		}
	}
	bad := []struct {
		country, typed string
		want           error
	}{
		{"UY", "", ErrInvalid},
		{"UY", "abc", ErrInvalid},
		{"UY", "123", ErrInvalid},
		{"UY", "2900 1234", ErrInvalid},    // Montevideo landline
		{"BR", "11 3123-4567", ErrInvalid}, // São Paulo landline
		{"UY", "+1 415 555 2671", ErrCountryNotSupported},
		{"US", "415 555 2671", ErrCountryNotSupported},
		{"UY", "+34 612 345 678", ErrCountryNotSupported},
	}
	for _, c := range bad {
		got, err := Parse(c.country, c.typed)
		if err != c.want {
			t.Errorf("Parse(%q, %q) = %q, %v; want %v", c.country, c.typed, got, err, c.want)
		}
	}
}
