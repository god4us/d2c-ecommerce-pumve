package security

import "testing"

func TestIssueAndParseToken(t *testing.T) {
	secret := "test-secret-key-minimum-32-characters-long"
	tok, err := IssueToken(secret, "user-123", "ADMIN", 24)
	if err != nil {
		t.Fatalf("unexpected issue error: %v", err)
	}
	claims, err := ParseToken(secret, tok)
	if err != nil {
		t.Fatalf("unexpected parse error: %v", err)
	}
	if claims.UserID != "user-123" || claims.Role != "ADMIN" {
		t.Fatalf("unexpected claims: %+v", claims)
	}
	if _, err := ParseToken("wrong-secret", tok); err == nil {
		t.Fatal("expected error for wrong secret")
	}
}
