//go:build !windows

package desktopui

// EnsureProtocolRegistered is a no-op on non-Windows platforms.
func EnsureProtocolRegistered(_ bool) error {
	return nil
}
