package security

import "testing"

func TestHashAndVerifyPassword(t *testing.T) {
	hash, err := HashPassword("password123")
	if err != nil {
		t.Fatalf("unexpected hash error: %v", err)
	}
	if !VerifyPassword(hash, "password123") {
		t.Fatal("expected password to verify")
	}
	if VerifyPassword(hash, "wrongpassword") {
		t.Fatal("expected wrong password not to verify")
	}
}
