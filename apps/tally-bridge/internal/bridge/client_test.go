package bridge

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPollSelectedReturnsErrorOnHTTPFailure(t *testing.T) {
	for _, code := range []int{http.StatusForbidden, http.StatusInternalServerError} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(code)
			_, _ = w.Write([]byte(`{"error":"forbidden"}`))
		}))
		c := NewClient(srv.URL)
		c.JobID = "00000000-0000-0000-0000-000000000001"
		c.JobToken = "tok"

		company, err := c.PollSelected()
		srv.Close()
		if err == nil {
			t.Fatalf("PollSelected on HTTP %d returned nil error (company=%q), want error", code, company)
		}
	}
}
