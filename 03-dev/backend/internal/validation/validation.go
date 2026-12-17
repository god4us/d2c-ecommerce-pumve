package validation

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

var (
	emailRegex    = regexp.MustCompile(`^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$`)
	idPhoneRegex  = regexp.MustCompile(`^(08|\+?628)[0-9]{8,13}$`)
	postalRegex   = regexp.MustCompile(`^[0-9]{5}$`)
	nonSlugRegex  = regexp.MustCompile(`[^a-z0-9]+`)
	phoneStripper = strings.NewReplacer(" ", "", "-", "", "(", "", ")", "", "\t", "")
)

func NormalizeEmail(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

func NormalizePhone(raw string) string {
	return phoneStripper.Replace(strings.TrimSpace(raw))
}

func IsValidEmail(raw string) bool {
	email := NormalizeEmail(raw)
	if len(email) == 0 || len(email) > 120 {
		return false
	}
	if strings.Contains(email, "..") {
		return false
	}
	return emailRegex.MatchString(email)
}

func IsValidIndonesianPhone(raw string) bool {
	clean := NormalizePhone(raw)
	if !idPhoneRegex.MatchString(clean) {
		return false
	}
	digits := strings.TrimPrefix(clean, "+")
	return len(digits) >= 10 && len(digits) <= 15
}

func ValidateName(raw string, label string) string {
	trimmed := strings.TrimSpace(raw)
	runeCount := utf8.RuneCountInString(trimmed)
	if runeCount < 2 || runeCount > 100 {
		return label + " harus terdiri dari 2–100 karakter."
	}
	hasLetter := false
	for _, r := range trimmed {
		if unicode.IsLetter(r) {
			hasLetter = true
			break
		}
	}
	if !hasLetter {
		return label + " harus mengandung huruf dan tidak boleh hanya angka atau simbol."
	}
	return ""
}

func ValidatePassword(password string) string {
	if len(password) < 8 || len(password) > 72 {
		return "Kata sandi harus terdiri dari 8–72 karakter."
	}
	var hasLetter, hasDigit bool
	for _, r := range password {
		if unicode.IsLetter(r) {
			hasLetter = true
		} else if unicode.IsDigit(r) {
			hasDigit = true
		}
	}
	if !hasLetter || !hasDigit {
		return "Kata sandi harus mengandung minimal 1 huruf dan 1 angka."
	}
	return ""
}

func ValidateRegister(fullName, email, password, phone string) map[string]string {
	errs := map[string]string{}
	if msg := ValidateName(fullName, "Nama lengkap"); msg != "" {
		errs["fullName"] = msg
	}
	if !IsValidEmail(email) {
		errs["email"] = "Format email tidak valid (maksimal 120 karakter)."
	}
	if msg := ValidatePassword(password); msg != "" {
		errs["password"] = msg
	}
	if !IsValidIndonesianPhone(phone) {
		errs["phone"] = "Nomor HP harus nomor Indonesia yang valid (10–15 digit, diawali 08, 628, atau +628)."
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
}

func ValidateLogin(email, password string) map[string]string {
	errs := map[string]string{}
	if !IsValidEmail(email) {
		errs["email"] = "Email wajib diisi dengan format benar."
	}
	if password == "" {
		errs["password"] = "Password wajib diisi."
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
}

func ValidateProfile(fullName, phone string) map[string]string {
	errs := map[string]string{}
	if msg := ValidateName(fullName, "Nama lengkap"); msg != "" {
		errs["fullName"] = msg
	}
	if !IsValidIndonesianPhone(phone) {
		errs["phone"] = "Nomor HP harus nomor Indonesia yang valid (10–15 digit, diawali 08, 628, atau +628)."
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
}

func ValidateAddress(recipientName, phone, postalCode, biteshipAreaID, addressDetail string) map[string]string {
	errs := map[string]string{}
	if msg := ValidateName(recipientName, "Nama penerima"); msg != "" {
		errs["recipientName"] = msg
	}
	if !IsValidIndonesianPhone(phone) {
		errs["phone"] = "Nomor HP penerima harus nomor Indonesia yang valid (10–15 digit, diawali 08, 628, atau +628)."
	}
	if !postalRegex.MatchString(strings.TrimSpace(postalCode)) {
		errs["postalCode"] = "Kode pos wajib tepat 5 digit angka."
	}
	if strings.TrimSpace(biteshipAreaID) == "" {
		errs["biteshipAreaId"] = "Pilih kecamatan / kode pos dari daftar."
	}
	detailLen := utf8.RuneCountInString(strings.TrimSpace(addressDetail))
	if detailLen < 10 || detailLen > 300 {
		errs["addressDetail"] = "Alamat detail harus terdiri dari 10–300 karakter."
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
}

func Slugify(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = nonSlugRegex.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	return s
}

func IsValidGender(g string) bool {
	return g == "UNISEX" || g == "MEN" || g == "WOMEN"
}

func IsValidCutting(c string) bool {
	c = strings.TrimSpace(c)
	return c == "" || c == "BOXY" || c == "OVERSIZED" || c == "REGULAR" || c == "BAGGY"
}

func IsValidSize(s string) bool {
	trimmed := strings.TrimSpace(s)
	return len(trimmed) > 0 && len(trimmed) <= 32
}
