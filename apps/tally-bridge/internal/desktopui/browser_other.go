//go:build !windows

package desktopui

import (
	"fmt"
	"net/url"
	"os/exec"
	"runtime"
	"strings"
)

// FocusWindow is a no-op outside Windows and always returns false.
func FocusWindow() bool {
	return false
}

// FocusOrLaunchWindow opens the Bridge Connector UI in non-Windows environments.
func FocusOrLaunchWindow(targetURL, profileDir string) error {
	return LaunchWindow(targetURL, profileDir)
}

// LaunchWindow opens the Bridge Connector UI in non-Windows environments.
func LaunchWindow(targetURL, _ string) error {
	return OpenInDefaultBrowser(targetURL)
}

func OpenInDefaultBrowser(targetURL string) error {
	clean := strings.TrimSpace(targetURL)
	u, err := url.Parse(clean)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return fmt.Errorf("refusing to open non-web URL in browser")
	}
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", clean).Start()
	default:
		return exec.Command("xdg-open", clean).Start()
	}
}
