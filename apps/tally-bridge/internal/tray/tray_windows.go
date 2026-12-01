//go:build windows

package tray

import (
	"sync"
	"syscall"
	"unsafe"
)

var (
	modShell32          = syscall.NewLazyDLL("shell32.dll")
	modUser32           = syscall.NewLazyDLL("user32.dll")
	procShellNotifyIcon = modShell32.NewProc("Shell_NotifyIconW")
	procLoadIconW       = modUser32.NewProc("LoadIconW")
	procCreateWindowExW = modUser32.NewProc("CreateWindowExW")
	procDestroyWindow   = modUser32.NewProc("DestroyWindow")
	procDefWindowProcW  = modUser32.NewProc("DefWindowProcW")
	procRegisterClassW  = modUser32.NewProc("RegisterClassW")
)

const (
	nimAdd         = 0x00000000
	nimModify      = 0x00000001
	nimDelete      = 0x00000002
	nifMessage     = 0x00000001
	nifIcon        = 0x00000002
	nifTip         = 0x00000004
	wmApp          = 0x8000 + 1
	idiApplication = 32512
)

type notifyIconDataW struct {
	cbSize            uint32
	hWnd              uintptr
	uID               uint32
	uFlags            uint32
	uCallbackMessage  uint32
	hIcon             uintptr
	szTip             [128]uint16
	dwState           uint32
	dwStateMask       uint32
	szInfo            [256]uint16
	uVersionOrTimeout uint32
	szInfoTitle       [64]uint16
	dwInfoFlags       uint32
}

type wndClassW struct {
	style         uint32
	lpfnWndProc   uintptr
	cbClsExtra    int32
	cbWndExtra    int32
	hInstance     uintptr
	hIcon         uintptr
	hCursor       uintptr
	hbrBackground uintptr
	lpszMenuName  *uint16
	lpszClassName *uint16
}

// WindowsTray uses Win32 Shell_NotifyIconW without CGO.
type WindowsTray struct {
	mu    sync.Mutex
	hwnd  uintptr
	added bool
}

func NewPlatformController() Controller {
	return &WindowsTray{}
}

func copyUTF16(dst []uint16, s string) {
	u, err := syscall.UTF16FromString(s)
	if err != nil {
		return
	}
	n := len(u)
	if n > len(dst) {
		n = len(dst)
		u[n-1] = 0
	}
	copy(dst, u[:n])
}

func (w *WindowsTray) Start() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.added {
		return nil
	}

	className, _ := syscall.UTF16PtrFromString("IndisoftproBridgeTrayClass")
	title, _ := syscall.UTF16PtrFromString("Coridawn Tally Bridge")
	wc := wndClassW{
		lpfnWndProc:   procDefWindowProcW.Addr(),
		lpszClassName: className,
	}
	_, _, _ = procRegisterClassW.Call(uintptr(unsafe.Pointer(&wc)))

	hwnd, _, err := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(title)),
		0,
		0, 0, 0, 0,
		0, 0, 0, 0,
	)
	if hwnd == 0 {
		return err
	}
	w.hwnd = hwnd

	hIcon, _, _ := procLoadIconW.Call(0, uintptr(idiApplication))
	var nid notifyIconDataW
	nid.cbSize = uint32(unsafe.Sizeof(nid))
	nid.hWnd = hwnd
	nid.uID = 1
	nid.uFlags = nifMessage | nifIcon | nifTip
	nid.uCallbackMessage = wmApp
	nid.hIcon = hIcon
	copyUTF16(nid.szTip[:], "Coridawn Tally Bridge: Starting")

	r, _, notifyErr := procShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&nid)))
	if r == 0 {
		_, _, _ = procDestroyWindow.Call(hwnd)
		w.hwnd = 0
		return notifyErr
	}
	w.added = true
	return nil
}

func (w *WindowsTray) SetStatus(status Status, tooltip string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if !w.added || w.hwnd == 0 {
		return
	}
	var nid notifyIconDataW
	nid.cbSize = uint32(unsafe.Sizeof(nid))
	nid.hWnd = w.hwnd
	nid.uID = 1
	nid.uFlags = nifTip
	copyUTF16(nid.szTip[:], "Coridawn Bridge ("+string(status)+"): "+tooltip)
	_, _, _ = procShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&nid)))
}

func (w *WindowsTray) Close() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.added && w.hwnd != 0 {
		var nid notifyIconDataW
		nid.cbSize = uint32(unsafe.Sizeof(nid))
		nid.hWnd = w.hwnd
		nid.uID = 1
		_, _, _ = procShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
		_, _, _ = procDestroyWindow.Call(w.hwnd)
		w.hwnd = 0
		w.added = false
	}
	return nil
}
