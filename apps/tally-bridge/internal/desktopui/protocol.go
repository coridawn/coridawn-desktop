package desktopui

import (
	"errors"
	"net/url"
	"strings"

	"github.com/indisoftpro/tally-bridge/internal/app"
)

// ParsedProtocolURI holds validated fields from a coridawn-bridge:// launch URI.
type ParsedProtocolURI struct {
	Action    string // "pair" or "open"
	Code      string // Normalized XXXX-XXXX Crockford Base32 code (when Action == "pair")
	ServerURL string // Empty unless devMode=true AND valid loopback HTTPS/HTTP URL
	Path      string // Validated workspace bridge path (e.g. "/c/co-xxxx/settings/bridge")
}

// ParseProtocolURI validates and sanitizes an incoming coridawn-bridge:// URI.
// Security rules:
// 1. Only accepts the coridawn-bridge:// scheme and actions "pair" or "open".
// 2. Validates "pair" code with app.NormalizePairCode (strict 8-char Crockford Base32).
// 3. Ignores any "server" query param outside --dev; in --dev validates via app.ValidateServerURL.
func ParseProtocolURI(raw string, devMode bool) (*ParsedProtocolURI, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("empty protocol URI")
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return nil, errors.New("invalid protocol URI")
	}
	if !strings.EqualFold(u.Scheme, "coridawn-bridge") {
		return nil, errors.New("unsupported protocol scheme")
	}

	action := strings.ToLower(strings.TrimSpace(u.Host))
	if action == "" {
		action = strings.ToLower(strings.Trim(u.Path, "/"))
	}
	switch action {
	case "open", "":
		return &ParsedProtocolURI{Action: "open"}, nil
	case "pair":
		q := u.Query()
		rawCode := q.Get("code")
		normalized, codeErr := app.NormalizePairCode(rawCode)
		if codeErr != nil {
			return nil, errors.New("invalid pairing link code")
		}
		serverURL := ""
		if devMode {
			if candidate := strings.TrimSpace(q.Get("server")); candidate != "" {
				if validated, urlErr := app.ValidateServerURL(candidate, true); urlErr == nil {
					serverURL = validated
				}
			}
		}
		return &ParsedProtocolURI{
			Action:    "pair",
			Code:      normalized,
			ServerURL: serverURL,
			Path:      app.NormalizeBridgeWorkspacePath(q.Get("path")),
		}, nil
	default:
		return nil, errors.New("unsupported protocol action")
	}
}

// IsProtocolURI returns true if arg looks like a coridawn-bridge:// URI invocation.
func IsProtocolURI(arg string) bool {
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(arg)), "coridawn-bridge://")
}
