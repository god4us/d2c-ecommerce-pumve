package validation

import (
	"strings"
	"testing"
)

func TestValidateRegister(t *testing.T) {
	if errs := ValidateRegister("R", "bad", "123", "12"); len(errs) != 4 {
		t.Fatalf("expected 4 validation errors, got %d: %+v", len(errs), errs)
	}
	if errs := ValidateRegister("123456", "bad@", "abcdefgh", "07123456789"); len(errs) != 4 {
		t.Fatalf("expected 4 strict validation errors (digits-only name, bad email, no-digit password, non-08 phone), got %d: %+v", len(errs), errs)
	}
	if errs := ValidateRegister("Alya Pratama", "alya@pumve.id", "password123", "+62 812-3456-7890"); errs != nil {
		t.Fatalf("expected valid register with formatted Indonesian phone, got %+v", errs)
	}
	if got := NormalizePhone("+62 812-3456-7890"); got != "+6281234567890" {
		t.Fatalf("expected normalized phone +6281234567890, got %s", got)
	}
	if errs := ValidateRegister("Alya Pratama", strings.Repeat("a", 115)+"@pumve.id", "password123", "081234567890"); errs == nil || errs["email"] == "" {
		t.Fatalf("expected email >120 chars to fail validation")
	}
	if msg := ValidatePassword("onlyletters"); msg == "" {
		t.Fatalf("expected password without digit to fail")
	}
	if msg := ValidatePassword("12345678"); msg == "" {
		t.Fatalf("expected password without letter to fail")
	}
	if errs := ValidateLogin("alya@pumve.id", "legacy"); errs != nil {
		t.Fatalf("ValidateLogin must not enforce register password complexity, got %+v", errs)
	}
}

func TestValidateAddress(t *testing.T) {
	errs := ValidateAddress("A", "081", "1211", "", "Jl. Aja")
	for _, key := range []string{"recipientName", "phone", "postalCode", "biteshipAreaId", "addressDetail"} {
		if _, ok := errs[key]; !ok {
			t.Fatalf("expected error for %s", key)
		}
	}
	if errs := ValidateAddress("Alya Pratama", "081234567890", "12110", "IDNP6JKT12110", "Jl. Senopati No. 18, Jakarta Selatan"); errs != nil {
		t.Fatalf("expected valid address, got %+v", errs)
	}
}
