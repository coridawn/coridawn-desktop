package desktopui

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/indisoftpro/tally-bridge/internal/app"
	"github.com/indisoftpro/tally-bridge/internal/bridge"
)

//go:embed ui.html
var uiHTML []byte

const uiCookieName = "coridawn_bridge_ui"

// Server exposes a hardened 127.0.0.1-only UI HTTP server guarded by:
// 1) Host header equality with bound 127.0.0.1:<port> (DNS rebinding defence)
// 2) Per-launch 256-bit cryptographic token (?token= or X-Bridge-Token or HttpOnly cookie)
// 3) Strict Origin verification on state-changing POST requests with zero CORS headers
type Server struct {
	rt        *app.Runtime
	ln        net.Listener
	srv       *http.Server
	addr      string
	token     string
	onQuit    func()
	openBrowser func(string) error
}

func NewServer(rt *app.Runtime, onQuit func()) (*Server, error) {
	rawTok := make([]byte, 32)
	if _, err := rand.Read(rawTok); err != nil {
		return nil, err
	}
	token := hex.EncodeToString(rawTok)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}

	s := &Server{
		rt:          rt,
		ln:          ln,
		addr:        ln.Addr().String(),
		token:       token,
		onQuit:      onQuit,
		openBrowser: OpenInDefaultBrowser,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/", s.handleIndex)
	mux.HandleFunc("/api/status", s.handleStatus)
	mux.HandleFunc("/api/probe", s.handleProbe)
	mux.HandleFunc("/api/pair", s.handlePair)
	mux.HandleFunc("/api/pair/dismiss", s.handlePairDismiss)
	mux.HandleFunc("/api/sync-now", s.handleSyncNow)
	mux.HandleFunc("/api/settings", s.handleSettings)
	mux.HandleFunc("/api/companies/select", s.handleSelectCompany)
	mux.HandleFunc("/api/diagnostics", s.handleDiagnostics)
	mux.HandleFunc("/api/error/dismiss", s.handleErrorDismiss)
	mux.HandleFunc("/api/open-web", s.handleOpenWeb)
	mux.HandleFunc("/api/disconnect", s.handleDisconnect)
	mux.HandleFunc("/api/quit", s.handleQuit)

	s.srv = &http.Server{
		Handler:           s.securityMiddleware(mux),
		ReadHeaderTimeout: 5 * time.Second,
	}
	go func() {
		_ = s.srv.Serve(ln)
	}()

	return s, nil
}

func (s *Server) URL() string {
	return "http://" + s.addr + "/?token=" + s.token
}

func (s *Server) Addr() string {
	return s.addr
}

func (s *Server) Token() string {
	return s.token
}

func (s *Server) Close(ctx context.Context) error {
	if s.srv == nil {
		return nil
	}
	return s.srv.Shutdown(ctx)
}

func (s *Server) tokenMatch(candidate string) bool {
	if len(candidate) != len(s.token) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(candidate), []byte(s.token)) == 1
}

func (s *Server) authorized(r *http.Request) bool {
	if q := r.URL.Query().Get("token"); q != "" && s.tokenMatch(q) {
		return true
	}
	if hdr := r.Header.Get("X-Bridge-Token"); hdr != "" && s.tokenMatch(hdr) {
		return true
	}
	if c, err := r.Cookie(uiCookieName); err == nil && s.tokenMatch(c.Value) {
		return true
	}
	return false
}

func (s *Server) securityMiddleware(next http.Handler) http.Handler {
	allowedOrigin := "http://" + s.addr
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self' 'unsafe-inline'")

		// 1. DNS-rebinding defence: Host header MUST exactly match bound 127.0.0.1:<port>.
		if !strings.EqualFold(strings.TrimSpace(r.Host), s.addr) {
			http.Error(w, "Forbidden host", http.StatusForbidden)
			return
		}

		// 2. Origin defence on state-changing requests (zero CORS headers ever sent).
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			origin := strings.TrimSpace(r.Header.Get("Origin"))
			if origin != "" && !strings.EqualFold(origin, allowedOrigin) {
				http.Error(w, "Forbidden origin", http.StatusForbidden)
				return
			}
		}

		// 3. Per-launch session token authentication.
		if !s.authorized(r) {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     uiCookieName,
		Value:    s.token,
		Path:     "/",
		HttpOnly: true,
		SameSite: http.SameSiteStrictMode,
	})
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(uiHTML)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeFriendlyError(w http.ResponseWriter, statusCode int, err error) {
	msg := bridge.UserFriendlyError(err)
	diag := bridge.DiagnosticDetail(err)
	writeJSON(w, statusCode, map[string]string{
		"error":      msg,
		"diagnostic": diag,
	})
}

func (s *Server) handleStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handleProbe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		TallyPort        int  `json:"tallyPort"`
		RefreshCompanies bool `json:"refreshCompanies"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	if body.RefreshCompanies {
		_, _ = s.rt.ProbeTallyForce(body.TallyPort)
	} else {
		_, _ = s.rt.ProbeTally(body.TallyPort)
	}
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handlePair(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		Code      string `json:"code"`
		ServerURL string `json:"serverUrl"`
		TallyPort int    `json:"tallyPort"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Could not read pairing form data."})
		return
	}
	if err := s.rt.Pair(body.Code, body.ServerURL, body.TallyPort); err != nil {
		writeFriendlyError(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handlePairDismiss(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	s.rt.DismissPendingProtocol()
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handleSyncNow(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, err := s.rt.TriggerSyncNow(r.Context()); err != nil {
		writeFriendlyError(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handleSettings(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body app.AutomationSettings
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Could not read settings update."})
		return
	}
	if err := s.rt.UpdateSettings(body); err != nil {
		writeFriendlyError(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handleSelectCompany(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		Name string `json:"name"`
		Sync bool   `json:"sync"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid company selection."})
		return
	}
	s.rt.SelectCompany(body.Name)
	if body.Sync && s.rt.IsPaired() {
		if _, err := s.rt.TriggerSyncNow(r.Context()); err != nil {
			writeFriendlyError(w, http.StatusBadRequest, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handleDiagnostics(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"summary": s.rt.DiagnosticSummary(),
	})
}

func (s *Server) handleErrorDismiss(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	s.rt.ClearError()
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handleOpenWeb(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var body struct {
		Target string `json:"target"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request payload."})
		return
	}
	switch body.Target {
	case "inbox", "pair":
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Unsupported target."})
		return
	}
	targetURL, err := s.rt.ResolveBridgeWebURL(body.Target)
	if err != nil {
		writeFriendlyError(w, http.StatusBadRequest, err)
		return
	}
	openFn := s.openBrowser
	if openFn == nil {
		openFn = OpenInDefaultBrowser
	}
	if err := openFn(targetURL); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Could not open your web browser."})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "url": targetURL})
}

func (s *Server) handleDisconnect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	_ = s.rt.Disconnect()
	writeJSON(w, http.StatusOK, s.rt.StatusSnapshot())
}

func (s *Server) handleQuit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	if s.onQuit != nil {
		go s.onQuit()
	}
}
