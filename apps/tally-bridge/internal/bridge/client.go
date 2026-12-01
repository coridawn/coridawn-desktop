// Package bridge implements the pairing and cloud-relay logic for the Tally Bridge agent.
//
// Architecture:
//   - The web app shows a 6-digit pair code to the user.
//   - The user runs this agent on their Windows PC (where TallyPrime is running).
//   - The agent polls the cloud pairing endpoint with the code (outbound HTTPS only — no inbound ports).
//   - On match, the cloud returns a short-lived, job-scoped HTTPS token.
//   - The agent uses that token to POST company data and stream masters/vouchers to the cloud.
//
// No inbound connections, no UPnP, no NAT traversal. Pure outbound HTTPS.
package bridge

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// PairRequest is sent by the agent to claim a pair code.
type PairRequest struct {
	Code      string `json:"code"`      // 6-digit code shown in UI
	AgentID   string `json:"agentId"`   // stable random UUID stored locally
	AgentOS   string `json:"agentOs"`   // "windows"
	TallyPort int    `json:"tallyPort"` // default 9000
}

// PairResponse is returned by the cloud when the code is valid.
type PairResponse struct {
	JobToken  string `json:"jobToken"`  // short-lived bearer token for this job
	JobID     string `json:"jobId"`     // import job UUID
	ExpiresIn int    `json:"expiresIn"` // seconds
}

// CompanyListPayload is sent to the cloud after pairing.
type CompanyListPayload struct {
	Companies []string `json:"companies"`
}

// CompanyProfilePayload carries the normalised company profile.
type CompanyProfilePayload struct {
	LegalName  string `json:"legalName"`
	Address    string `json:"address"`
	StateName  string `json:"stateName"`
	GSTIN      string `json:"gstin"`
	PAN        string `json:"pan"`
	FYStart    string `json:"fyStart"`    // ISO YYYY-MM-DD
	BooksBegin string `json:"booksBegin"` // ISO YYYY-MM-DD
	Currency   string `json:"currency"`
}

// Client handles communication with the Indisoftpro cloud API.
type Client struct {
	BaseURL    string
	JobToken   string
	JobID      string
	HTTPClient *http.Client
}

// NewClient creates a cloud API client. Call Pair first to populate JobToken.
func NewClient(baseURL string) *Client {
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"),
		HTTPClient: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

// Pair exchanges a 6-digit code for a job token.
func (c *Client) Pair(req PairRequest) (*PairResponse, error) {
	body, err := json.Marshal(req)
	if err != nil {
		return nil, err
	}

	parsed, err := url.Parse(c.BaseURL)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return nil, fmt.Errorf("invalid cloud base URL %q", c.BaseURL)
	}
	host := strings.ToLower(parsed.Hostname())
	isLoopback := host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "localtest.me" || strings.HasSuffix(host, ".localtest.me")
	if parsed.Scheme != "https" && !(parsed.Scheme == "http" && isLoopback) {
		return nil, fmt.Errorf("refusing insecure non-HTTPS cloud URL %q", c.BaseURL)
	}

	resp, err := c.HTTPClient.Post(c.BaseURL+"/api/onboarding/pair/claim", "application/json", bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("pair request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("pair failed with status %d", resp.StatusCode)
	}

	var pr PairResponse
	if err := json.NewDecoder(resp.Body).Decode(&pr); err != nil {
		return nil, fmt.Errorf("decode pair response: %w", err)
	}

	c.JobToken = pr.JobToken
	c.JobID = pr.JobID
	return &pr, nil
}

// post sends an authenticated POST to a cloud endpoint.
func (c *Client) post(path string, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest(http.MethodPost, c.BaseURL+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.JobToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("cloud post %s: %w", path, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		return fmt.Errorf("cloud post %s returned %d", path, resp.StatusCode)
	}
	return nil
}

// SendCompanyList uploads the list of open Tally companies for the user to pick from.
func (c *Client) SendCompanyList(companies []string) error {
	return c.post(fmt.Sprintf("/api/onboarding/bridge/%s/companies", c.JobID),
		CompanyListPayload{Companies: companies})
}

// SendCompanyProfile uploads the normalised profile of the selected company.
func (c *Client) SendCompanyProfile(profile CompanyProfilePayload) error {
	return c.post(fmt.Sprintf("/api/onboarding/bridge/%s/profile", c.JobID), profile)
}

// UploadCollection gzips one raw Tally XML collection and posts it verbatim.
// The cloud runs the same parser for this and for a manually exported file, so
// the two onboarding paths cannot drift.
func (c *Client) UploadCollection(entity string, sequence int, xml []byte) error {
	var compressed bytes.Buffer
	writer := gzip.NewWriter(&compressed)
	if _, err := writer.Write(xml); err != nil {
		return fmt.Errorf("gzip %s: %w", entity, err)
	}
	if err := writer.Close(); err != nil {
		return fmt.Errorf("gzip %s: %w", entity, err)
	}

	endpoint := fmt.Sprintf("%s/api/onboarding/bridge/%s/data?entity=%s&sequence=%d",
		c.BaseURL, c.JobID, url.QueryEscape(entity), sequence)
	req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(compressed.Bytes()))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.JobToken)
	req.Header.Set("Content-Type", "application/xml")
	req.Header.Set("Content-Encoding", "gzip")

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("cloud upload %s: %w", entity, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 400))
		return fmt.Errorf("cloud upload %s returned %d: %s", entity, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

// CompletePayload tells the cloud every collection has been uploaded.
type CompletePayload struct {
	CompanyName string             `json:"companyName"`
	FYFrom      string             `json:"fyFrom,omitempty"`
	FYTo        string             `json:"fyTo,omitempty"`
	Collections []CollectionResult `json:"collections"`
}

// CollectionResult carries the per-collection outcome the cloud echoes in the UI.
type CollectionResult struct {
	Entity string `json:"entity"`
	Bytes  int    `json:"bytes"`
	Error  string `json:"error,omitempty"`
}

// Complete marks the job as fully received. Committing stays a user action in
// the app, so a bridge token can never post vouchers on its own.
func (c *Client) Complete(payload CompletePayload) error {
	return c.post(fmt.Sprintf("/api/onboarding/bridge/%s/complete", c.JobID), payload)
}

// PollSelected polls for the company the user picked in the UI.
// Returns the company name, or "" if not yet selected.
func (c *Client) PollSelected() (string, error) {
	req, err := http.NewRequest(http.MethodGet,
		fmt.Sprintf("%s/api/onboarding/bridge/%s/selected", c.BaseURL, c.JobID), nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+c.JobToken)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("poll selected: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNoContent {
		return "", nil // not selected yet
	}
	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 400))
		return "", fmt.Errorf("poll selected returned %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var result struct {
		CompanyName string `json:"companyName"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", fmt.Errorf("decode selected: %w", err)
	}
	return result.CompanyName, nil
}
