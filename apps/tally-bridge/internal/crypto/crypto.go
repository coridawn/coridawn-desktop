package bridgecrypto

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"strings"
)

// BuildCanonicalPayload produces the exact v1 canonical string verified by the Node server:
// v1\nMETHOD\nPATHNAME\nTIMESTAMP_SEC\nNONCE\nBODY_SHA256_HEX
func BuildCanonicalPayload(method, pathname string, timestampSec int64, nonce string, body []byte) string {
	sum := sha256.Sum256(body)
	return fmt.Sprintf(
		"v1\n%s\n%s\n%d\n%s\n%s",
		strings.ToUpper(strings.TrimSpace(method)),
		pathname,
		timestampSec,
		strings.TrimSpace(nonce),
		hex.EncodeToString(sum[:]),
	)
}

// GenerateKeyPair creates a fresh Ed25519 keypair and returns the base64-encoded 32-byte raw public key.
func GenerateKeyPair() (ed25519.PublicKey, ed25519.PrivateKey, string, error) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, nil, "", err
	}
	return pub, priv, base64.StdEncoding.EncodeToString(pub), nil
}

// SignRequest signs an HTTP request using the canonical bridge v2 payload format.
func SignRequest(priv ed25519.PrivateKey, method, pathname string, timestampSec int64, nonce string, body []byte) string {
	canonical := BuildCanonicalPayload(method, pathname, timestampSec, nonce, body)
	sig := ed25519.Sign(priv, []byte(canonical))
	return base64.StdEncoding.EncodeToString(sig)
}

// NewNonce generates a 24-byte URL-safe nonce string for replay protection.
func NewNonce() (string, error) {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
