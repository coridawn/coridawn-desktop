//go:build windows

package app

import (
	"fmt"
	"os"
	"strings"
	"syscall"
	"unsafe"
)

const (
	hkcu            uintptr = 0x80000001
	runSubKey               = `Software\Microsoft\Windows\CurrentVersion\Run`
	runValueName            = "CoridawnDesktopBridge"
	keyQueryValue           = 0x0001
	keySetValue             = 0x0002
	regSZ           uint32  = 1
)

var (
	modAdvapi32          = syscall.NewLazyDLL("advapi32.dll")
	procRegCreateKeyExW  = modAdvapi32.NewProc("RegCreateKeyExW")
	procRegOpenKeyExW    = modAdvapi32.NewProc("RegOpenKeyExW")
	procRegSetValueExW   = modAdvapi32.NewProc("RegSetValueExW")
	procRegQueryValueExW = modAdvapi32.NewProc("RegQueryValueExW")
	procRegDeleteValueW  = modAdvapi32.NewProc("RegDeleteValueW")
	procRegCloseKey      = modAdvapi32.NewProc("RegCloseKey")
)

// SetAutoStart writes or removes HKCU\Software\Microsoft\Windows\CurrentVersion\Run\CoridawnDesktopBridge.
// Requires zero administrator privileges.
func SetAutoStart(enabled bool, devMode bool) error {
	subKeyPtr, err := syscall.UTF16PtrFromString(runSubKey)
	if err != nil {
		return err
	}
	valPtr, err := syscall.UTF16PtrFromString(runValueName)
	if err != nil {
		return err
	}

	var hKey uintptr
	r0, _, _ := procRegCreateKeyExW.Call(
		hkcu,
		uintptr(unsafe.Pointer(subKeyPtr)),
		0,
		0,
		0,
		keySetValue|keyQueryValue,
		0,
		uintptr(unsafe.Pointer(&hKey)),
		0,
	)
	if r0 != 0 {
		return fmt.Errorf("could not update Windows startup setting (code %d)", r0)
	}
	defer procRegCloseKey.Call(hKey)

	if !enabled {
		// Ignore ERROR_FILE_NOT_FOUND (2) when deleting a value that doesn't exist.
		delRet, _, _ := procRegDeleteValueW.Call(hKey, uintptr(unsafe.Pointer(valPtr)))
		if delRet != 0 && delRet != 2 {
			return fmt.Errorf("could not remove Windows startup entry (code %d)", delRet)
		}
		return nil
	}

	exePath, err := os.Executable()
	if err != nil || strings.TrimSpace(exePath) == "" {
		return fmt.Errorf("locate executable: %w", err)
	}
	cmdLine := `"` + exePath + `" --tray-start`
	if devMode {
		cmdLine += " --dev"
	}
	u16, err := syscall.UTF16FromString(cmdLine)
	if err != nil {
		return err
	}
	cbData := uint32(len(u16) * 2)
	setRet, _, _ := procRegSetValueExW.Call(
		hKey,
		uintptr(unsafe.Pointer(valPtr)),
		0,
		uintptr(regSZ),
		uintptr(unsafe.Pointer(&u16[0])),
		uintptr(cbData),
	)
	if setRet != 0 {
		return fmt.Errorf("could not save Windows startup entry (code %d)", setRet)
	}
	return nil
}

// IsAutoStartEnabled checks HKCU\Software\Microsoft\Windows\CurrentVersion\Run\CoridawnDesktopBridge.
func IsAutoStartEnabled() bool {
	subKeyPtr, err := syscall.UTF16PtrFromString(runSubKey)
	if err != nil {
		return false
	}
	valPtr, err := syscall.UTF16PtrFromString(runValueName)
	if err != nil {
		return false
	}
	var hKey uintptr
	r0, _, _ := procRegOpenKeyExW.Call(
		hkcu,
		uintptr(unsafe.Pointer(subKeyPtr)),
		0,
		keyQueryValue,
		uintptr(unsafe.Pointer(&hKey)),
	)
	if r0 != 0 {
		return false
	}
	defer procRegCloseKey.Call(hKey)

	var cbData uint32
	qRet, _, _ := procRegQueryValueExW.Call(
		hKey,
		uintptr(unsafe.Pointer(valPtr)),
		0,
		0,
		0,
		uintptr(unsafe.Pointer(&cbData)),
	)
	return qRet == 0 && cbData > 2
}
