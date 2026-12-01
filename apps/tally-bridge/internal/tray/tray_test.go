package tray

import "testing"

func TestNoopTrayTransitions(t *testing.T) {
	ctrl := NewNoopController()
	if err := ctrl.Start(); err != nil {
		t.Fatalf("Start: %v", err)
	}
	ctrl.SetStatus(StatusOnline, "Connected")
	if ctrl.LastStatus != StatusOnline {
		t.Fatalf("expected StatusOnline, got %s", ctrl.LastStatus)
	}
	ctrl.SetStatus(StatusWrongCompany, "Mismatch")
	if ctrl.LastStatus != StatusWrongCompany {
		t.Fatalf("expected StatusWrongCompany, got %s", ctrl.LastStatus)
	}
	if err := ctrl.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
}
