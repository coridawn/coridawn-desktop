// Package tally implements the TallyPrime XML/HTTP client.
//
// TallyPrime must be configured with F1 > Settings > Connectivity:
//   - "TallyPrime acts as": Both (or Server)
//   - Port: 9000 (default)
//
// Reference: https://help.tallysolutions.com/tally-prime/connectivity-tally-prime/tallyprime-as-client-and-server/
// Reference: https://help.tallysolutions.com/tally-prime/integration-tally-prime/xml-tally-prime/
// Accessed: 2026-10-27
package tally

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"time"
)

// Client talks to a local TallyPrime instance via XML/HTTP.
type Client struct {
	BaseURL    string // e.g. http://localhost:9000
	HTTPClient *http.Client
}

// NewClient creates a Tally client targeting the given base URL.
func NewClient(baseURL string) *Client {
	return &Client{
		BaseURL: baseURL,
		HTTPClient: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

// Envelope is the root element for Tally XML requests/responses.
type Envelope struct {
	XMLName xml.Name `xml:"ENVELOPE"`
	Header  Header   `xml:"HEADER"`
	Body    Body     `xml:"BODY"`
}

// Header specifies the request type.
type Header struct {
	TallyRequest string `xml:"TALLYREQUEST"`
}

// Body wraps the export or import data.
type Body struct {
	ExportData *ExportData `xml:"EXPORTDATA,omitempty"`
}

// ExportData holds the report specification.
type ExportData struct {
	RequestDesc RequestDesc `xml:"REQUESTDESC"`
}

// RequestDesc names the report to export.
type RequestDesc struct {
	ReportName string `xml:"REPORTNAME"`
}

// doRequest sends an XML request to TallyPrime and returns the raw response body.
func (c *Client) doRequest(payload []byte) ([]byte, error) {
	req, err := http.NewRequest(http.MethodPost, c.BaseURL, bytes.NewReader(payload))
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("Content-Type", "text/xml;charset=utf-8")

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("tally request: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("tally returned %d: %s", resp.StatusCode, string(body))
	}

	return body, nil
}

// buildXMLRequest serialises an Envelope to XML bytes with the XML header.
func buildXMLRequest(env Envelope) ([]byte, error) {
	data, err := xml.MarshalIndent(env, "", "  ")
	if err != nil {
		return nil, err
	}
	return append([]byte(xml.Header), data...), nil
}

// Ping checks whether TallyPrime is reachable by requesting the License Info report.
func (c *Client) Ping() error {
	env := Envelope{
		Header: Header{TallyRequest: "Export"},
		Body: Body{
			ExportData: &ExportData{
				RequestDesc: RequestDesc{ReportName: "List of Companies"},
			},
		},
	}
	payload, err := buildXMLRequest(env)
	if err != nil {
		return fmt.Errorf("build ping payload: %w", err)
	}
	_, err = c.doRequest(payload)
	return err
}

// CompanyInfo contains the key fields from a Tally company header.
type CompanyInfo struct {
	Name          string
	Address       string
	StateName     string
	GSTIN         string
	PAN           string
	FYStart       string // YYYY-MM-DD
	BooksBegin    string // YYYY-MM-DD
	Currency      string
}

// ListCompanies returns the names of companies currently open in TallyPrime.
// Tally only exposes companies that are loaded. The user must open them first.
func (c *Client) ListCompanies() ([]string, error) {
	env := Envelope{
		Header: Header{TallyRequest: "Export"},
		Body: Body{
			ExportData: &ExportData{
				RequestDesc: RequestDesc{ReportName: "List of Companies"},
			},
		},
	}
	payload, err := buildXMLRequest(env)
	if err != nil {
		return nil, fmt.Errorf("build list-companies: %w", err)
	}

	body, err := c.doRequest(payload)
	if err != nil {
		return nil, err
	}

	// Parse company names from the XML response.
	// The exact structure depends on Tally version; we look for <COMPANY> elements.
	var result struct {
		XMLName   xml.Name `xml:"ENVELOPE"`
		Companies []struct {
			Name string `xml:"NAME"`
		} `xml:"BODY>DATA>COLLECTION>COMPANY"`
	}
	if err := xml.Unmarshal(body, &result); err != nil {
		// Tally sometimes returns non-standard XML; try a simpler fallback.
		return nil, fmt.Errorf("parse company list: %w (body: %.200s)", err, string(body))
	}

	names := make([]string, 0, len(result.Companies))
	for _, c := range result.Companies {
		if c.Name != "" {
			names = append(names, c.Name)
		}
	}
	return names, nil
}

// GetCompanyProfile fetches the profile of the named company.
// The caller must ensure the company is loaded in TallyPrime.
func (c *Client) GetCompanyProfile(companyName string) (*CompanyInfo, error) {
	// Build a Tally request for company master info
	type RequestBody struct {
		XMLName     xml.Name    `xml:"ENVELOPE"`
		Header      Header      `xml:"HEADER"`
		Body        struct {
			ExportData struct {
				RequestDesc struct {
					ReportName     string `xml:"REPORTNAME"`
					StaticVariables struct {
						SVCurrentCompany string `xml:"SVCURRENTCOMPANY"`
					} `xml:"STATICVARIABLES"`
				} `xml:"REQUESTDESC"`
			} `xml:"EXPORTDATA"`
		} `xml:"BODY"`
	}

	var req RequestBody
	req.Header.TallyRequest = "Export"
	req.Body.ExportData.RequestDesc.ReportName = "Company"
	req.Body.ExportData.RequestDesc.StaticVariables.SVCurrentCompany = companyName

	data, err := xml.MarshalIndent(req, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("marshal company profile request: %w", err)
	}
	payload := append([]byte(xml.Header), data...)

	body, err := c.doRequest(payload)
	if err != nil {
		return nil, err
	}

	// Parse the response — Tally returns company master fields
	var resp struct {
		XMLName xml.Name `xml:"ENVELOPE"`
		Body    struct {
			Data struct {
				Collection struct {
					Company struct {
						Name       string `xml:"NAME"`
						Address    string `xml:"MAILINGNAME"`
						StateName  string `xml:"STATENAME"`
						GSTRegType string `xml:"GSTREGISTRATIONTYPE"`
						GSTIN      string `xml:"GSTIN"`
						PAN        string `xml:"INCOMETAXNUMBER"`
						FYStart    string `xml:"BOOKSBEGINNINGFROM"` // Tally date YYYYMMDD
						Currency   string `xml:"BASECURRENCYNAME"`
					} `xml:"COMPANY"`
				} `xml:"COLLECTION"`
			} `xml:"DATA"`
		} `xml:"BODY"`
	}
	if err := xml.Unmarshal(body, &resp); err != nil {
		return nil, fmt.Errorf("parse company profile: %w", err)
	}

	co := resp.Body.Data.Collection.Company
	info := &CompanyInfo{
		Name:       co.Name,
		Address:    co.Address,
		StateName:  co.StateName,
		GSTIN:      co.GSTIN,
		PAN:        co.PAN,
		Currency:   co.Currency,
		BooksBegin: tallyDateToISO(co.FYStart),
	}
	return info, nil
}

// tallyDateToISO converts Tally's YYYYMMDD date to ISO YYYY-MM-DD.
func tallyDateToISO(d string) string {
	if len(d) == 8 {
		return d[:4] + "-" + d[4:6] + "-" + d[6:]
	}
	return d
}
