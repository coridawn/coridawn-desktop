//go:build !windows

package tray

func NewPlatformController() Controller {
	return NewNoopController()
}
