//go:build !windows

package desktopui

import (
	"os/exec"
	"runtime"
)

// LaunchWindow opens the Bridge Connector UI in non-Windows environments.
func LaunchWindow(targetURL, _ string) error {
	return OpenInDefaultBrowser(targetURL)
}

func OpenInDefaultBrowser(targetURL string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", targetURL).Start()
	default:
		return exec.Command("xdg-open", targetURL).Start()
	}
}
