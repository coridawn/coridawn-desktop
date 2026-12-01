//go:build windows

package desktopui

import (
	"fmt"
	"os"
	"strings"
	"syscall"
	"unsafe"
)

const (
	hkcuClasses          uintptr = 0x80000001
	protocolRootKey              = `Software\Classes\coridawn-bridge`
	protocolIconKey              = `Software\Classes\coridawn-bridge\DefaultIcon`
	protocolCommandKey           = `Software\Classes\coridawn-bridge\shell\open\command`
	regKeyQuery                  = 0x0001
	regKeySet                    = 0x0002
	regTypeSZ            uint32  = 1
)

var (
	advapi32Mod        = syscall.NewLazyDLL("advapi32.dll")
	regCreateKeyExWFn  = advapi32Mod.NewProc("RegCreateKeyExW")
	regSetValueExWFn   = advapi32Mod.NewProc("RegSetValueExW")
	regCloseKeyFn      = advapi32Mod.NewProc("RegCloseKey")
)

func setHKCUSZ(subKey, valueName, data string) error {
	subPtr, err := syscall.UTF16PtrFromString(subKey)
	if err != nil {
		return err
	}
	var hKey uintptr
	r0, _, _ := regCreateKeyExWFn.Call(
		hkcuClasses,
		uintptr(unsafe.Pointer(subPtr)),
		0,
		0,
		0,
		regKeySet|regKeyQuery,
		0,
		uintptr(unsafe.Pointer(&hKey)),
		0,
	)
	if r0 != 0 {
		return fmt.Errorf("create registry key %s (code %d)", subKey, r0)
	}
	defer regCloseKeyFn.Call(hKey)

	var namePtr *uint16
	if valueName != "" {
		namePtr, err = syscall.UTF16PtrFromString(valueName)
		if err != nil {
			return err
		}
	}
	u16, err := syscall.UTF16FromString(data)
	if err != nil {
		return err
	}
	r1, _, _ := regSetValueExWFn.Call(
		hKey,
		uintptr(unsafe.Pointer(namePtr)),
		0,
		uintptr(regTypeSZ),
		uintptr(unsafe.Pointer(&u16[0])),
		uintptr(uint32(len(u16)*2)),
	)
	if r1 != 0 {
		return fmt.Errorf("write registry value %s (code %d)", subKey, r1)
	}
	return nil
}

// EnsureProtocolRegistered auto-registers the coridawn-bridge:// custom URL scheme under HKCU
// (zero administrator rights required) pointing to the running executable.
func EnsureProtocolRegistered(devMode bool) error {
	exePath, err := os.Executable()
	if err != nil || strings.TrimSpace(exePath) == "" {
		return fmt.Errorf("locate executable: %w", err)
	}
	if err := setHKCUSZ(protocolRootKey, "", "URL:Coridawn Bridge Protocol"); err != nil {
		return err
	}
	if err := setHKCUSZ(protocolRootKey, "URL Protocol", ""); err != nil {
		return err
	}
	if err := setHKCUSZ(protocolIconKey, "", `"`+exePath+`",0`); err != nil {
		return err
	}
	cmd := `"` + exePath + `"`
	if devMode {
		cmd += ` --dev`
	}
	cmd += ` --open-uri "%1"`
	return setHKCUSZ(protocolCommandKey, "", cmd)
}
