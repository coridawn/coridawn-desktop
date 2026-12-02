package tray

// Status represents the tray icon tooltip/menu connectivity state.
type Status string

const (
	StatusOnline       Status = "online"
	StatusTallyOffline Status = "tally_offline"
	StatusWrongCompany Status = "wrong_company"
	StatusPaused       Status = "paused"
	StatusRevoked      Status = "revoked"
)

// Controller exposes cross-platform tray lifecycle operations.
type Controller interface {
	Start() error
	SetStatus(status Status, tooltip string)
	Close() error
}

// NoopController records transitions cleanly in tests and headless environments.
type NoopController struct {
	LastStatus  Status
	LastTooltip string
}

func NewNoopController() *NoopController {
	return &NoopController{LastStatus: StatusTallyOffline}
}

func (n *NoopController) Start() error { return nil }
func (n *NoopController) SetStatus(status Status, tooltip string) {
	n.LastStatus = status
	n.LastTooltip = tooltip
}
func (n *NoopController) Close() error { return nil }
