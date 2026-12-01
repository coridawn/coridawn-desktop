//go:build windows

package desktopui

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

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
			"--window-size=480,680",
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
			"--window-size=480,680",
			"--user-data-dir="+profileDir,
			"--no-first-run",
		)
		return cmd.Start()
	}

	return OpenInDefaultBrowser(targetURL)
}

func OpenInDefaultBrowser(targetURL string) error {
	clean := strings.TrimSpace(targetURL)
	return exec.Command("rundll32", "url.dll,FileProtocolHandler", clean).Start()
}
