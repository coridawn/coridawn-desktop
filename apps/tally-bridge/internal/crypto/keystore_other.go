//go:build !windows

package bridgecrypto

import (
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// FileKeyStore stores base64-encoded Ed25519 private keys with 0600 permissions on non-Windows OSes.
type FileKeyStore struct {
	Dir string
}

func NewPlatformKeyStore(dir string) KeyStore {
	return &FileKeyStore{Dir: dir}
}

func (f *FileKeyStore) pathFor(deviceID string) string {
	safe := strings.NewReplacer("/", "_", "\\", "_", "..", "_").Replace(strings.TrimSpace(deviceID))
	return filepath.Join(f.Dir, safe+".key")
}

func (f *FileKeyStore) Save(deviceID string, priv ed25519.PrivateKey) error {
	if len(priv) != ed25519.PrivateKeySize {
		return errors.New("invalid Ed25519 private key length")
	}
	if err := os.MkdirAll(f.Dir, 0o700); err != nil {
		return err
	}
	encoded := []byte(base64.StdEncoding.EncodeToString(priv))
	return os.WriteFile(f.pathFor(deviceID), encoded, 0o600)
}

func (f *FileKeyStore) Load(deviceID string) (ed25519.PrivateKey, error) {
	data, err := os.ReadFile(f.pathFor(deviceID))
	if err != nil {
		if os.IsNotExist(err) {
			return nil, ErrKeyNotFound
		}
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(data)))
	if err != nil {
		return nil, err
	}
	if len(raw) != ed25519.PrivateKeySize {
		return nil, errors.New("corrupt Ed25519 private key length")
	}
	return ed25519.PrivateKey(raw), nil
}

func (f *FileKeyStore) Delete(deviceID string) error {
	err := os.Remove(f.pathFor(deviceID))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}
