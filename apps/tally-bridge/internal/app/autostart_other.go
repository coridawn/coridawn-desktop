//go:build !windows

package app

// SetAutoStart is a no-op outside Windows (persisted in state.json for UI consistency).
func SetAutoStart(_ bool, _ bool) error {
	return nil
}

// IsAutoStartEnabled returns false outside Windows.
func IsAutoStartEnabled() bool {
	return false
}
