package bridge

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"
)

// APIError is a beginner-friendly, HTML-free representation of a cloud bridge API or transport failure.
type APIError struct {
	Action     string
	Endpoint   string
	StatusCode int
	Code       string
	UserMsg    string
	Diagnostic string
	Err        error
}

func (e *APIError) Error() string {
	return e.UserMsg
}

func (e *APIError) Unwrap() error {
	return e.Err
}

// DiagnosticDetail returns redacted technical metadata (never raw HTML or secrets) for clipboard copy.
func DiagnosticDetail(err error) string {
	if err == nil {
		return ""
	}
	var apiErr *APIError
	if errors.As(err, &apiErr) && apiErr.Diagnostic != "" {
		return apiErr.Diagnostic
	}
	return SanitizeRawText(err.Error())
}

// UserFriendlyError translates any error (raw HTML responses, network timeouts, Go net.OpError, etc.)
// into calm, non-technical SMB copy suitable for display in the desktop UI.
func UserFriendlyError(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, ErrDeviceRevoked) {
		return "This computer was disconnected in Coridawn. Generate a new code to reconnect."
	}
	var apiErr *APIError
	if errors.As(err, &apiErr) && apiErr.UserMsg != "" {
		return apiErr.UserMsg
	}

	lower := strings.ToLower(err.Error())
	if looksLikeHTML(lower) {
		return "Couldn't reach the Coridawn sync service. Make sure your app is updated or check your Server URL."
	}

	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return "The connection to Coridawn timed out. Check your internet connection and retry."
	}
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		return translateTransportError(urlErr.Err)
	}
	return translateTransportError(err)
}

func translateTransportError(err error) string {
	if err == nil {
		return ""
	}
	lower := strings.ToLower(err.Error())
	switch {
	case strings.Contains(lower, "tally http:") || strings.Contains(lower, "tally connection:") || strings.Contains(lower, "tally returned"):
		return "TallyPrime stopped responding while syncing. Make sure TallyPrime is open with no error popups, then click Retry."
	case strings.Contains(lower, "tally error:"):
		clean := SanitizeRawText(err.Error())
		if clean == "" {
			return "TallyPrime reported an issue. Check TallyPrime and try again."
		}
		return clean
	case strings.Contains(lower, "no company is open in tallyprime"):
		return "Please open your company inside TallyPrime, then click Retry."
	case strings.Contains(lower, "connection refused"),
		strings.Contains(lower, "connectex"),
		strings.Contains(lower, "actively refused"),
		strings.Contains(lower, "no such host"),
		strings.Contains(lower, "network is unreachable"),
		strings.Contains(lower, "dial tcp"):
		return "Cannot reach Coridawn right now. Check your internet connection and retry."
	case strings.Contains(lower, "timeout"),
		strings.Contains(lower, "deadline exceeded"):
		return "The connection to Coridawn timed out. Check your internet connection and retry."
	case strings.Contains(lower, "certificate"),
		strings.Contains(lower, "tls"),
		strings.Contains(lower, "x509"):
		return "Could not verify a secure connection to Coridawn. Check your computer's date/time and retry."
	case looksLikeHTML(lower):
		return "Couldn't reach the Coridawn sync service. Make sure your app is updated or check your Server URL."
	default:
		clean := SanitizeRawText(err.Error())
		if clean == "" {
			return "Something went wrong while talking to Coridawn. Please try again."
		}
		return clean
	}
}

func newHTTPAPIError(action, method, endpoint string, statusCode int, body []byte) error {
	var parsed struct {
		Error   string `json:"error"`
		Message string `json:"message"`
		Code    string `json:"code"`
	}
	_ = json.Unmarshal(body, &parsed)

	if strings.EqualFold(strings.TrimSpace(parsed.Code), "DEVICE_REVOKED") {
		return ErrDeviceRevoked
	}

	jsonMsg := strings.TrimSpace(parsed.Error)
	if jsonMsg == "" {
		jsonMsg = strings.TrimSpace(parsed.Message)
	}
	if looksLikeHTML(strings.ToLower(jsonMsg)) {
		jsonMsg = ""
	} else {
		jsonMsg = SanitizeRawText(jsonMsg)
	}

	userMsg := mapHTTPStatusToMessage(action, statusCode, parsed.Code, jsonMsg)
	diag := fmt.Sprintf("action=%s method=%s endpoint=%s status=%d code=%s",
		action, method, endpoint, statusCode, safeCode(parsed.Code))
	if jsonMsg != "" {
		diag += " message=" + jsonMsg
	}

	var baseErr error
	if statusCode == 401 || statusCode == 403 {
		baseErr = ErrUnauthorized
	}
	return &APIError{
		Action:     action,
		Endpoint:   endpoint,
		StatusCode: statusCode,
		Code:       strings.TrimSpace(parsed.Code),
		UserMsg:    userMsg,
		Diagnostic: diag,
		Err:        baseErr,
	}
}

func newTransportAPIError(action, method, endpoint string, err error) error {
	msg := UserFriendlyError(err)
	return &APIError{
		Action:     action,
		Endpoint:   endpoint,
		UserMsg:    msg,
		Diagnostic: fmt.Sprintf("action=%s method=%s endpoint=%s transport_error=%s", action, method, endpoint, SanitizeRawText(err.Error())),
		Err:        err,
	}
}

func mapHTTPStatusToMessage(action string, statusCode int, code, jsonMsg string) string {
	lowerMsg := strings.ToLower(jsonMsg)
	switch statusCode {
	case 404:
		return "Couldn't reach the Coridawn sync service. Make sure your app is updated or check your Server URL."
	case 401, 403:
		if action == "pair" {
			return "That pairing code expired or was already used. Generate a new code in Coridawn."
		}
		if code == "BRIDGE_DISABLED" {
			return "Desktop Bridge is turned off for this workspace. Ask your administrator to enable it."
		}
		return "Your desktop connection is no longer authorized. Generate a new code in Coridawn to reconnect."
	case 400, 422:
		if action == "pair" {
			if strings.Contains(lowerMsg, "expired") || strings.Contains(lowerMsg, "invalid") || strings.Contains(lowerMsg, "used") {
				return "That pairing code expired or was already used. Generate a new code in Coridawn."
			}
			if jsonMsg != "" {
				return jsonMsg
			}
			return "Please check the 8-character pairing code and try again."
		}
		if jsonMsg != "" {
			return jsonMsg
		}
		return "Coridawn could not accept that request. Please retry."
	case 429:
		return "Too many attempts right now. Please wait a minute and try again."
	}
	if statusCode >= 500 {
		return "Coridawn's sync service is temporarily unavailable. Please try again in a moment."
	}
	if jsonMsg != "" {
		return jsonMsg
	}
	return fmt.Sprintf("Coridawn returned an unexpected response (%d). Please try again.", statusCode)
}

func safeCode(code string) string {
	c := strings.TrimSpace(code)
	if c == "" {
		return "none"
	}
	return c
}

func looksLikeHTML(lower string) bool {
	return strings.Contains(lower, "<!doctype") ||
		strings.Contains(lower, "<html") ||
		strings.Contains(lower, "<head") ||
		strings.Contains(lower, "<body") ||
		strings.Contains(lower, "<title>") ||
		strings.Contains(lower, "<script")
}

// SanitizeRawText prevents raw HTML documents, tag soup, or oversized blobs from ever reaching UI banners.
func SanitizeRawText(s string) string {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return ""
	}
	if looksLikeHTML(strings.ToLower(trimmed)) {
		return "Couldn't reach the Coridawn sync service. Make sure your app is updated or check your Server URL."
	}
	// Strip single-line control characters and collapse whitespace.
	trimmed = strings.Join(strings.Fields(trimmed), " ")
	if len(trimmed) > 220 {
		trimmed = strings.TrimSpace(trimmed[:217]) + "..."
	}
	return trimmed
}
