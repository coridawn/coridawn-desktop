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
	"encoding/json"
	"fmt"
	"net/http"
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
	JobToken  string `json:"jobToken"` // short-lived bearer token for this job
	JobID     string `json:"jobId"`    // import job UUID
	ExpiresIn int    `json:"expiresIn"` // seconds
}

// CompanyListPayload is sent to the cloud after pairing.
type CompanyListPayload struct {
	Companies []string `json:"companies"`
}

// CompanyProfilePayload carries the normalised company profile.
type CompanyProfilePayload struct {
	LegalName   string `json:"legalName"`
	Address     string `json:"address"`
	StateName   string `json:"stateName"`
	GSTIN       string `json:"gstin"`
	PAN         string `json:"pan"`
	FYStart     string `json:"fyStart"`     // ISO YYYY-MM-DD
	BooksBegin  string `json:"booksBegin"`  // ISO YYYY-MM-DD
	Currency    string `json:"currency"`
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
		BaseURL: baseURL,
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

	resp, err := http.Post(c.BaseURL+"/api/onboarding/pair/claim", "application/json", bytes.NewReader(body))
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

	var result struct {
		CompanyName string `json:"companyName"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", fmt.Errorf("decode selected: %w", err)
	}
	return result.CompanyName, nil
}
