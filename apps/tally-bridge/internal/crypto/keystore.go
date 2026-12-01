package bridgecrypto

import (
	"crypto/ed25519"
	"errors"
	"sync"
)

var ErrKeyNotFound = errors.New("bridge private key not found")

// KeyStore persists and loads the per-device Ed25519 private key cleanly across platforms.
type KeyStore interface {
	Load(deviceID string) (ed25519.PrivateKey, error)
	Save(deviceID string, priv ed25519.PrivateKey) error
	Delete(deviceID string) error
}

// MemoryKeyStore is an in-memory KeyStore implementation for tests and ephemeral agents.
type MemoryKeyStore struct {
	mu   sync.RWMutex
	keys map[string]ed25519.PrivateKey
}

func NewMemoryKeyStore() *MemoryKeyStore {
	return &MemoryKeyStore{keys: make(map[string]ed25519.PrivateKey)}
}

func (m *MemoryKeyStore) Load(deviceID string) (ed25519.PrivateKey, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	k, ok := m.keys[deviceID]
	if !ok {
		return nil, ErrKeyNotFound
	}
	out := make(ed25519.PrivateKey, len(k))
	copy(out, k)
	return out, nil
}

func (m *MemoryKeyStore) Save(deviceID string, priv ed25519.PrivateKey) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cp := make(ed25519.PrivateKey, len(priv))
	copy(cp, priv)
	m.keys[deviceID] = cp
	return nil
}

func (m *MemoryKeyStore) Delete(deviceID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.keys, deviceID)
	return nil
}
