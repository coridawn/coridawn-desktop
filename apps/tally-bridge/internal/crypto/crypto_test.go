package bridgecrypto

import (
	"crypto/ed25519"
	"encoding/base64"
	"testing"
)

func TestGenerateAndSignGoldenPayload(t *testing.T) {
	seed := make([]byte, ed25519.SeedSize)
	for i := range seed {
		seed[i] = byte(i + 1)
	}
	priv := ed25519.NewKeyFromSeed(seed)
	pub := priv.Public().(ed25519.PublicKey)

	body := []byte(`{"tallyReachable":true}`)
	sigB64 := SignRequest(priv, "post", "/api/bridge/v2/heartbeat", 1764590000, "nonce-1234567890abcdef", body)
	sig, err := base64.StdEncoding.DecodeString(sigB64)
	if err != nil {
		t.Fatalf("decode signature: %v", err)
	}
	canonical := BuildCanonicalPayload("post", "/api/bridge/v2/heartbeat", 1764590000, "nonce-1234567890abcdef", body)
	if !ed25519.Verify(pub, []byte(canonical), sig) {
		t.Fatal("Ed25519 verification failed")
	}
}

func TestPlatformKeyStoreRoundTrip(t *testing.T) {
	store := NewPlatformKeyStore(t.TempDir())
	_, priv, _, err := GenerateKeyPair()
	if err != nil {
		t.Fatalf("GenerateKeyPair: %v", err)
	}

	const devID = "device-001"
	if err := store.Save(devID, priv); err != nil {
		t.Fatalf("Save: %v", err)
	}
	loaded, err := store.Load(devID)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if !priv.Equal(loaded) {
		t.Fatal("loaded private key does not match saved private key")
	}
	if err := store.Delete(devID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := store.Load(devID); err != ErrKeyNotFound {
		t.Fatalf("expected ErrKeyNotFound after delete, got %v", err)
	}
}
