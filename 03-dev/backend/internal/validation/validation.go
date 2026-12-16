package validation

import (
	"regexp"
	"strings"
)

var (
	emailRegex  = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)
	postalRegex = regexp.MustCompile(`^\d{5}$`)
	digitsRegex = regexp.MustCompile(`[^0-9+]`)
)

func ValidateRegister(fullName, email, password, phone string) map[string]string {
	errs := map[string]string{}
	if len(strings.TrimSpace(fullName)) < 2 {
		errs["fullName"] = "Nama lengkap minimal 2 karakter."
	}
	if !emailRegex.MatchString(strings.TrimSpace(email)) {
		errs["email"] = "Format email tidak valid."
	}
	if len(password) < 8 {
		errs["password"] = "Password minimal 8 karakter."
	}
	cleanPhone := digitsRegex.ReplaceAllString(strings.TrimSpace(phone), "")
	if len(cleanPhone) < 10 || len(cleanPhone) > 15 {
		errs["phone"] = "Format nomor WhatsApp tidak valid (10–15 digit)."
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
}

func ValidateLogin(email, password string) map[string]string {
	errs := map[string]string{}
	if !emailRegex.MatchString(strings.TrimSpace(email)) {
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
	if len(strings.TrimSpace(fullName)) < 2 {
		errs["fullName"] = "Nama lengkap minimal 2 karakter."
	}
	cleanPhone := digitsRegex.ReplaceAllString(strings.TrimSpace(phone), "")
	if len(cleanPhone) < 10 || len(cleanPhone) > 15 {
		errs["phone"] = "Nomor WhatsApp minimal 10 digit."
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
}

func ValidateAddress(recipientName, phone, postalCode, biteshipAreaID, addressDetail string) map[string]string {
	errs := map[string]string{}
	if len(strings.TrimSpace(recipientName)) < 2 {
		errs["recipientName"] = "Nama penerima wajib diisi."
	}
	cleanPhone := digitsRegex.ReplaceAllString(strings.TrimSpace(phone), "")
	if len(cleanPhone) < 10 || len(cleanPhone) > 15 {
		errs["phone"] = "Nomor telepon tidak valid (min. 10 digit)."
	}
	if !postalRegex.MatchString(strings.TrimSpace(postalCode)) {
		errs["postalCode"] = "Kode pos wajib tepat 5 digit angka."
	}
	if strings.TrimSpace(biteshipAreaID) == "" {
		errs["biteshipAreaId"] = "Pilih kecamatan / kode pos dari daftar Biteship."
	}
	if len(strings.TrimSpace(addressDetail)) < 6 {
		errs["addressDetail"] = "Detail alamat jalan wajib diisi lengkap."
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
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
