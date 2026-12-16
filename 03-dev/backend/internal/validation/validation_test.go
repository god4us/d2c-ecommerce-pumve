package validation

import "testing"

func TestValidateRegister(t *testing.T) {
	if errs := ValidateRegister("R", "bad", "123", "12"); len(errs) != 4 {
		t.Fatalf("expected 4 validation errors, got %d: %+v", len(errs), errs)
	}
	if errs := ValidateRegister("Rifky Firdaus", "rifky@pumve.id", "password123", "081234567890"); errs != nil {
		t.Fatalf("expected valid register, got %+v", errs)
	}
}

func TestValidateAddress(t *testing.T) {
	errs := ValidateAddress("A", "081", "4419", "", "Jl")
	for _, key := range []string{"recipientName", "phone", "postalCode", "biteshipAreaId", "addressDetail"} {
		if _, ok := errs[key]; !ok {
			t.Fatalf("expected error for %s", key)
		}
	}
	if errs := ValidateAddress("Rifky Firdaus", "081234567890", "44191", "IDNP6JBR44191", "Jl. Pembangunan No. 18"); errs != nil {
		t.Fatalf("expected valid address, got %+v", errs)
	}
}
