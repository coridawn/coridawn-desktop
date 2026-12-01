package desktopui

import "testing"

func TestParseProtocolURI(t *testing.T) {
	// Valid 8-char Crockford Base32 code in release mode ignores server override.
	got, err := ParseProtocolURI("coridawn-bridge://pair?code=jd57tgaj&server=http://evil.local:3000", false)
	if err != nil {
		t.Fatalf("ParseProtocolURI release valid: %v", err)
	}
	if got.Action != "pair" || got.Code != "JD57-TGAJ" || got.ServerURL != "" {
		t.Fatalf("release parse mismatch (must ignore server override): %+v", got)
	}

	// Dev mode accepts valid loopback server URL while ignoring unsafe non-loopback plain HTTP.
	gotDev, err := ParseProtocolURI("coridawn-bridge://pair?code=JD57-TGAJ&server=http://localhost:3000", true)
	if err != nil {
		t.Fatalf("ParseProtocolURI dev loopback: %v", err)
	}
	if gotDev.ServerURL != "http://localhost:3000" {
		t.Fatalf("dev ServerURL = %q, want http://localhost:3000", gotDev.ServerURL)
	}

	gotEvilDev, err := ParseProtocolURI("coridawn-bridge://pair?code=JD57-TGAJ&server=http://attacker.example.com", true)
	if err != nil {
		t.Fatalf("ParseProtocolURI dev non-loopback should strip unsafe server: %v", err)
	}
	if gotEvilDev.ServerURL != "" {
		t.Fatalf("expected unsafe plain HTTP server stripped in dev mode, got %q", gotEvilDev.ServerURL)
	}

	// Invalid codes, wrong scheme, unknown actions rejected.
	badCases := []string{
		"",
		"javascript:alert(1)",
		"http://app.coridawn.com",
		"coridawn-bridge://pair?code=123456",
		"coridawn-bridge://pair?code=INVALID!",
		"coridawn-bridge://exec?cmd=calc",
	}
	for _, tc := range badCases {
		if _, err := ParseProtocolURI(tc, true); err == nil {
			t.Fatalf("expected error for malicious/invalid URI %q", tc)
		}
	}
}
