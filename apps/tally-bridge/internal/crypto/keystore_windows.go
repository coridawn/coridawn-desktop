//go:build windows

package bridgecrypto

import (
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

var (
	modCrypt32         = syscall.NewLazyDLL("crypt32.dll")
	modKernel32        = syscall.NewLazyDLL("kernel32.dll")
	procCryptProtect   = modCrypt32.NewProc("CryptProtectData")
	procCryptUnprotect = modCrypt32.NewProc("CryptUnprotectData")
	procLocalFree      = modKernel32.NewProc("LocalFree")
	dpapiEntropy       = []byte("indisoftpro-bridge-v2-ed25519")
)

type dataBlob struct {
	cbData uint32
	pbData *byte
}

func bytesToBlob(b []byte) *dataBlob {
	if len(b) == 0 {
		return &dataBlob{}
	}
	return &dataBlob{
		cbData: uint32(len(b)),
		pbData: &b[0],
	}
}

func (d *dataBlob) toBytes() []byte {
	if d.cbData == 0 || d.pbData == nil {
		return nil
	}
	out := make([]byte, d.cbData)
	copy(out, unsafe.Slice(d.pbData, d.cbData))
	return out
}

func dpapiProtect(plain []byte) ([]byte, error) {
	in := bytesToBlob(plain)
	entropy := bytesToBlob(dpapiEntropy)
	var out dataBlob
	r, _, err := procCryptProtect.Call(
		uintptr(unsafe.Pointer(in)),
		0,
		uintptr(unsafe.Pointer(entropy)),
		0,
		0,
		0x01, // CRYPTPROTECT_UI_FORBIDDEN
		uintptr(unsafe.Pointer(&out)),
	)
	if r == 0 {
		return nil, err
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(out.pbData)))
	return out.toBytes(), nil
}

func dpapiUnprotect(cipher []byte) ([]byte, error) {
	in := bytesToBlob(cipher)
	entropy := bytesToBlob(dpapiEntropy)
	var out dataBlob
	r, _, err := procCryptUnprotect.Call(
		uintptr(unsafe.Pointer(in)),
		0,
		uintptr(unsafe.Pointer(entropy)),
		0,
		0,
		0x01, // CRYPTPROTECT_UI_FORBIDDEN
		uintptr(unsafe.Pointer(&out)),
	)
	if r == 0 {
		return nil, err
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(out.pbData)))
	return out.toBytes(), nil
}

// DPAPIKeyStore encrypts Ed25519 private keys using Windows CryptProtectData (user-scoped DPAPI).
type DPAPIKeyStore struct {
	Dir string
}

func NewPlatformKeyStore(dir string) KeyStore {
	return &DPAPIKeyStore{Dir: dir}
}

func (d *DPAPIKeyStore) pathFor(deviceID string) string {
	safe := strings.NewReplacer("/", "_", "\\", "_", "..", "_").Replace(strings.TrimSpace(deviceID))
	return filepath.Join(d.Dir, safe+".dpapi")
}

func (d *DPAPIKeyStore) Save(deviceID string, priv ed25519.PrivateKey) error {
	if len(priv) != ed25519.PrivateKeySize {
		return errors.New("invalid Ed25519 private key length")
	}
	if err := os.MkdirAll(d.Dir, 0o700); err != nil {
		return err
	}
	encoded := []byte(base64.StdEncoding.EncodeToString(priv))
	sealed, err := dpapiProtect(encoded)
	if err != nil {
		return err
	}
	return os.WriteFile(d.pathFor(deviceID), sealed, 0o600)
}

func (d *DPAPIKeyStore) Load(deviceID string) (ed25519.PrivateKey, error) {
	sealed, err := os.ReadFile(d.pathFor(deviceID))
	if err != nil {
		if os.IsNotExist(err) {
			return nil, ErrKeyNotFound
		}
		return nil, err
	}
	plain, err := dpapiUnprotect(sealed)
	if err != nil {
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(string(plain))
	if err != nil {
		return nil, err
	}
	if len(raw) != ed25519.PrivateKeySize {
		return nil, errors.New("corrupt Ed25519 private key length")
	}
	return ed25519.PrivateKey(raw), nil
}

func (d *DPAPIKeyStore) Delete(deviceID string) error {
	err := os.Remove(d.pathFor(deviceID))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}
