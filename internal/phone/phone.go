// Package phone parses phone numbers typed by people into E.164 mobile numbers of allowed countries.
package phone

import (
	"errors"
	"strings"

	"github.com/nyaruka/phonenumbers"
)

// Countries is the one list of allowed phone (and gym) countries. The SPA mirrors it.
var Countries = []string{"UY", "AR", "BR"}

// Errors map 1:1 to API error codes.
var (
	ErrInvalid             = errors.New("phone_invalid")
	ErrCountryNotSupported = errors.New("phone_country_not_supported")
)

// Allowed reports whether a country code is in Countries.
func Allowed(country string) bool {
	for _, c := range Countries {
		if c == country {
			return true
		}
	}
	return false
}

// Parse turns a number typed with a chosen country into E.164 ("+59899123456").
// A leading "+" (or "00") overrides the country. The number must be a valid mobile of an allowed country.
// Argentine numbers are normalized to the mobile form +54 9 … (local 0 and 15 dropped).
func Parse(country, typed string) (string, error) {
	country = strings.ToUpper(strings.TrimSpace(country))
	if !Allowed(country) {
		return "", ErrCountryNotSupported
	}
	s := strings.TrimSpace(typed)
	if strings.HasPrefix(s, "00") {
		s = "+" + s[2:]
	}
	digits := 0
	for _, r := range s {
		if r >= '0' && r <= '9' {
			digits++
		}
	}
	if digits < 6 || digits > 17 {
		return "", ErrInvalid
	}
	num, err := phonenumbers.Parse(s, country)
	if err != nil {
		return "", ErrInvalid
	}
	region := phonenumbers.GetRegionCodeForNumber(num)
	if region == "" {
		region = phonenumbers.GetRegionCodeForCountryCode(int(num.GetCountryCode()))
	}
	if !Allowed(region) {
		return "", ErrCountryNotSupported
	}
	if region == "AR" {
		num = argentineMobile(num)
	}
	if !phonenumbers.IsValidNumber(num) || !isMobile(num) {
		return "", ErrInvalid
	}
	return phonenumbers.Format(num, phonenumbers.E164), nil
}

// MustParse is Parse for constants (seed data, tests); it panics on error.
func MustParse(country, typed string) string {
	e, err := Parse(country, typed)
	if err != nil {
		panic("phone.MustParse(" + country + ", " + typed + "): " + err.Error())
	}
	return e
}

func isMobile(num *phonenumbers.PhoneNumber) bool {
	switch phonenumbers.GetNumberType(num) {
	case phonenumbers.MOBILE, phonenumbers.FIXED_LINE_OR_MOBILE:
		return true
	}
	return false
}

// argentineMobile rewrites AR numbers to the international mobile form "9 + area + number".
// libphonenumber already turns national "0AA 15 NNNN" into "9AANNNN"; numbers typed without
// the 9 (e.g. "+54 11 5555 0106" or "11 5555 0106") parse as fixed lines, so we try adding it,
// and we drop a "15" that people put after the area code in international form.
func argentineMobile(num *phonenumbers.PhoneNumber) *phonenumbers.PhoneNumber {
	if isMobile(num) && phonenumbers.IsValidNumber(num) {
		return num
	}
	nsn := phonenumbers.GetNationalSignificantNumber(num)
	try := func(n string) *phonenumbers.PhoneNumber {
		p, err := phonenumbers.Parse("+54"+n, "AR")
		if err == nil && phonenumbers.IsValidNumber(p) && isMobile(p) {
			return p
		}
		return nil
	}
	if !strings.HasPrefix(nsn, "9") {
		if p := try("9" + nsn); p != nil {
			return p
		}
	}
	// "+54 11 15 5555 0106" / "+54 9 11 15 5555 0106": drop the 15 after a 2–4 digit area code.
	base := strings.TrimPrefix(nsn, "9")
	for areaLen := 2; areaLen <= 4; areaLen++ {
		if len(base) > areaLen+2 && base[areaLen:areaLen+2] == "15" {
			if p := try("9" + base[:areaLen] + base[areaLen+2:]); p != nil {
				return p
			}
		}
	}
	return num
}
