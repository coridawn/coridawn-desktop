//go:build windows

package desktopui

import (
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"unsafe"
)

var (
	user32DLL                = syscall.NewLazyDLL("user32.dll")
	procEnumWindows          = user32DLL.NewProc("EnumWindows")
	procIsWindowVisible      = user32DLL.NewProc("IsWindowVisible")
	procIsIconic             = user32DLL.NewProc("IsIconic")
	procGetWindowTextLengthW = user32DLL.NewProc("GetWindowTextLengthW")
	procGetWindowTextW       = user32DLL.NewProc("GetWindowTextW")
	procShowWindow           = user32DLL.NewProc("ShowWindow")
	procSetForegroundWindow  = user32DLL.NewProc("SetForegroundWindow")

	shell32DLL        = syscall.NewLazyDLL("shell32.dll")
	procShellExecuteW = shell32DLL.NewProc("ShellExecuteW")

	focusWindowMu       sync.Mutex
	focusTargetHWND     uintptr
	focusWindowCallback = syscall.NewCallback(enumBridgeWindowProc)
)

const (
	swShow    = 5
	swRestore = 9
)

func enumBridgeWindowProc(hwnd uintptr, _ uintptr) uintptr {
	visible, _, _ := procIsWindowVisible.Call(hwnd)
	if visible == 0 {
		return 1
	}
	length, _, _ := procGetWindowTextLengthW.Call(hwnd)
	if length <= 0 || length > 512 {
		return 1
	}
	buf := make([]uint16, int(length)+1)
	_, _, _ = procGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	title := strings.TrimSpace(syscall.UTF16ToString(buf))
	if title == "Coridawn Bridge" || strings.HasPrefix(title, "Coridawn Bridge ") {
		focusTargetHWND = hwnd
		return 0
	}
	return 1
}

// FocusWindow brings an existing visible "Coridawn Bridge" app window to the foreground.
func FocusWindow() bool {
	focusWindowMu.Lock()
	focusTargetHWND = 0
	_, _, _ = procEnumWindows.Call(focusWindowCallback, 0)
	hwnd := focusTargetHWND
	focusWindowMu.Unlock()

	if hwnd == 0 {
		return false
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		_, _, _ = procShowWindow.Call(hwnd, swRestore)
	} else {
		_, _, _ = procShowWindow.Call(hwnd, swShow)
	}
	_, _, _ = procSetForegroundWindow.Call(hwnd)
	return true
}

// FocusOrLaunchWindow reuses and focuses an already-open Coridawn Bridge window if present,
// spawning an Edge/Chrome App Mode window only when none exists yet.
func FocusOrLaunchWindow(targetURL, profileDir string) error {
	if FocusWindow() {
		return nil
	}
	return LaunchWindow(targetURL, profileDir)
}

func findBrowserExe(candidates []string) string {
	for _, p := range candidates {
		if p == "" {
			continue
		}
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

// LaunchWindow opens the Bridge Connector UI in Edge App Mode (falling back to Chrome App Mode
// or default Windows shell handler) with an isolated --user-data-dir under LOCALAPPDATA.
func LaunchWindow(targetURL, profileDir string) error {
	pf86 := os.Getenv("ProgramFiles(x86)")
	pf := os.Getenv("ProgramFiles")
	local := os.Getenv("LOCALAPPDATA")

	edgeCandidates := []string{
		filepath.Join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(local, "Microsoft", "Edge", "Application", "msedge.exe"),
	}
	if p, err := exec.LookPath("msedge.exe"); err == nil {
		edgeCandidates = append(edgeCandidates, p)
	}
	if edge := findBrowserExe(edgeCandidates); edge != "" {
		cmd := exec.Command(
			edge,
			"--app="+targetURL,
			"--window-size=860,620",
			"--user-data-dir="+profileDir,
			"--no-first-run",
		)
		return cmd.Start()
	}

	chromeCandidates := []string{
		filepath.Join(pf, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(local, "Google", "Chrome", "Application", "chrome.exe"),
	}
	if p, err := exec.LookPath("chrome.exe"); err == nil {
		chromeCandidates = append(chromeCandidates, p)
	}
	if chrome := findBrowserExe(chromeCandidates); chrome != "" {
		cmd := exec.Command(
			chrome,
			"--app="+targetURL,
			"--window-size=860,620",
			"--user-data-dir="+profileDir,
			"--no-first-run",
		)
		return cmd.Start()
	}

	return OpenInDefaultBrowser(targetURL)
}

// OpenInDefaultBrowser launches the given http/https URL in the user's OS default browser via ShellExecuteW.
func OpenInDefaultBrowser(targetURL string) error {
	clean := strings.TrimSpace(targetURL)
	u, err := url.Parse(clean)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return fmt.Errorf("refusing to open non-web URL in browser")
	}

	verbPtr, err := syscall.UTF16PtrFromString("open")
	if err != nil {
		return err
	}
	urlPtr, err := syscall.UTF16PtrFromString(clean)
	if err != nil {
		return err
	}
	ret, _, callErr := procShellExecuteW.Call(
		0,
		uintptr(unsafe.Pointer(verbPtr)),
		uintptr(unsafe.Pointer(urlPtr)),
		0,
		0,
		1, // SW_SHOWNORMAL
	)
	if ret > 32 {
		return nil
	}
	return fmt.Errorf("ShellExecuteW failed (%d): %w", ret, callErr)
}
