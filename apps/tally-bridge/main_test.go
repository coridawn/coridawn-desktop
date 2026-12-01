package main

import "testing"

func TestBuildPairRequestUsesRuntimeOS(t *testing.T) {
	orig := currentOS
	currentOS = func() string { return "linux" }
	defer func() { currentOS = orig }()

	req := buildPairRequest("123456", "agent-1", 9000)
	if req.AgentOS != "linux" {
		t.Fatalf("AgentOS = %q, want %q", req.AgentOS, "linux")
	}
}
