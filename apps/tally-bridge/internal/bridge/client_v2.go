package bridge

import (
	"bytes"
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"
)

var (
	ErrDeviceRevoked = errors.New("bridge device has been revoked")
	ErrUnauthorized  = errors.New("bridge request unauthorized")
)

type ClaimPairV2Request struct {
	Code         string `json:"code"`
	DeviceName   string `json:"deviceName"`
	OS           string `json:"os"`
	Arch         string `json:"arch,omitempty"`
	AgentVersion string `json:"agentVersion,omitempty"`
	PublicKey    string `json:"publicKey"`
	TallyPort    int    `json:"tallyPort,omitempty"`
}

type ClaimPairV2Response struct {
	DeviceID            string `json:"deviceId"`
	CompanyID           string `json:"companyId"`
	MaskedCompanyLabel  string `json:"maskedCompanyLabel"`
	PollIntervalSeconds int    `json:"pollIntervalSeconds"`
}

type HeartbeatV2Request struct {
	TallyReachable   bool    `json:"tallyReachable"`
	TallyCompanyName *string `json:"tallyCompanyName,omitempty"`
	TallyCompanyGuid *string `json:"tallyCompanyGuid,omitempty"`
	TallyPort        int     `json:"tallyPort,omitempty"`
	AgentVersion     string  `json:"agentVersion,omitempty"`
	LastError        *string `json:"lastError,omitempty"`
}

type HeartbeatV2Response struct {
	OK                   bool    `json:"ok"`
	Status               string  `json:"status"`
	PollIntervalSeconds  int     `json:"pollIntervalSeconds"`
	ExpectedTallyCompany *string `json:"expectedTallyCompany,omitempty"`
}

// ClaimPairV2 pairs a local bridge device using an 8-char Crockford Base32 code and its Ed25519 public key.
func (c *Client) ClaimPairV2(reqPayload ClaimPairV2Request) (*ClaimPairV2Response, error) {
	body, err := json.Marshal(reqPayload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequest(http.MethodPost, strings.TrimRight(c.BaseURL, "/")+"/api/bridge/v2/pair/claim", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "indisoftpro-tally-bridge/2.0")

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("pair claim: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		rawErr, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("pair claim failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(rawErr)))
	}

	var out ClaimPairV2Response
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("decode pair claim response: %w", err)
	}
	return &out, nil
}

// DoSignedV2 executes an Ed25519-signed Bridge v2 JSON request.
func (c *Client) DoSignedV2(deviceID string, priv ed25519.PrivateKey, method, pathname string, payload any, now time.Time) ([]byte, error) {
	var body []byte
	if payload != nil {
		var err error
		body, err = json.Marshal(payload)
		if err != nil {
			return nil, err
		}
	}

	nonce, err := bridgecrypto.NewNonce()
	if err != nil {
		return nil, err
	}
	tsSec := now.UTC().Unix()
	sig := bridgecrypto.SignRequest(priv, method, pathname, tsSec, nonce, body)

	req, err := http.NewRequest(method, strings.TrimRight(c.BaseURL, "/")+pathname, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "indisoftpro-tally-bridge/2.0")
	req.Header.Set("x-bridge-device-id", deviceID)
	req.Header.Set("x-bridge-timestamp", strconv.FormatInt(tsSec, 10))
	req.Header.Set("x-bridge-nonce", nonce)
	req.Header.Set("x-bridge-signature", sig)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		var errBody struct {
			Code  string `json:"code"`
			Error string `json:"error"`
		}
		_ = json.Unmarshal(respBytes, &errBody)
		if errBody.Code == "DEVICE_REVOKED" {
			return nil, ErrDeviceRevoked
		}
		return nil, fmt.Errorf("%w (%s): %s", ErrUnauthorized, errBody.Code, errBody.Error)
	}
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("bridge API %s %s returned %d: %s", method, pathname, resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}
	return respBytes, nil
}

// SendHeartbeatV2 posts a signed device status heartbeat to /api/bridge/v2/heartbeat.
func (c *Client) SendHeartbeatV2(deviceID string, priv ed25519.PrivateKey, reqPayload HeartbeatV2Request, now time.Time) (*HeartbeatV2Response, error) {
	raw, err := c.DoSignedV2(deviceID, priv, http.MethodPost, "/api/bridge/v2/heartbeat", reqPayload, now)
	if err != nil {
		return nil, err
	}
	var out HeartbeatV2Response
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("decode heartbeat response: %w", err)
	}
	return &out, nil
}

type ClaimedWritebackV2Item struct {
	ID                string `json:"id"`
	EntityType        string `json:"entityType"`
	CoridawnID        string `json:"coridawnId"`
	RemoteID          string `json:"remoteId"`
	Action            string `json:"action"`
	TargetCompanyName string `json:"targetCompanyName"`
	XMLPayload        string `json:"xmlPayload"`
	Attempts          int    `json:"attempts"`
}

type AckWritebackV2Request struct {
	ItemID       string `json:"itemId"`
	Success      bool   `json:"success"`
	TallyGUID    string `json:"tallyGuid,omitempty"`
	TallyAlterID *int64 `json:"tallyAlterId,omitempty"`
	ErrorMessage string `json:"errorMessage,omitempty"`
}

// ClaimWritebackItems pulls queued Coridawn->Tally write-back payloads using Ed25519 auth.
func (c *Client) ClaimWritebackItems(deviceID string, priv ed25519.PrivateKey, now time.Time) ([]ClaimedWritebackV2Item, error) {
	raw, err := c.DoSignedV2(deviceID, priv, http.MethodGet, "/api/bridge/v2/writeback/next", nil, now)
	if err != nil {
		if strings.Contains(err.Error(), "returned 204") {
			return nil, nil
		}
		return nil, err
	}
	var out struct {
		Items []ClaimedWritebackV2Item `json:"items"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("decode writeback claim response: %w", err)
	}
	return out.Items, nil
}

// AckWritebackItem reports Tally's CREATED/ALTERED/ERROR result and resolved GUID/AlterID back to cloud.
func (c *Client) AckWritebackItem(deviceID string, priv ed25519.PrivateKey, reqPayload AckWritebackV2Request, now time.Time) error {
	_, err := c.DoSignedV2(deviceID, priv, http.MethodPost, "/api/bridge/v2/writeback/ack", reqPayload, now)
	return err
}
