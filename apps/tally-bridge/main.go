// Indisoftpro Tally Bridge Agent
//
// Run this on the same Windows PC as TallyPrime.
// Usage: tally-bridge --cloud https://accounts.indisoftpro.com --code <6-digit-code>
//
// TallyPrime configuration (one-time setup):
//   1. Open TallyPrime → F1 (Help) → Settings → Connectivity
//   2. Set "TallyPrime acts as" to "Both" (or "Server")
//   3. Set Port to 9000 (default)
//   4. Accept and restart TallyPrime
//   Reference: https://help.tallysolutions.com/tally-prime/connectivity-tally-prime/tallyprime-as-client-and-server/
package main

import (
	"flag"
	"fmt"
	"log"
	"net"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/indisoftpro/tally-bridge/internal/bridge"
	"github.com/indisoftpro/tally-bridge/internal/tally"
)

const (
	defaultTallyPort = 9000
	agentIDFile      = "agent-id.txt"
)

func main() {
	cloudURL := flag.String("cloud", "", "Cloud API base URL (default: auto-detects localhost:3001 in dev, else https://accounts.indisoftpro.com)")
	code := flag.String("code", "", "6-digit pairing code shown on the web (required)")
	tallyPort := flag.Int("tally-port", defaultTallyPort, "TallyPrime HTTP port (default 9000)")
	flag.Parse()

	if *code == "" {
		fmt.Fprintln(os.Stderr, "Error: --code is required")
		fmt.Fprintln(os.Stderr, "Run: tally-bridge --code <6-digit-code>")
		os.Exit(1)
	}

	targetCloudURL := resolveCloudURL(*cloudURL)
	agentID := loadOrCreateAgentID()
	tallyBaseURL := fmt.Sprintf("http://localhost:%d", *tallyPort)

	log.Printf("Indisoftpro Tally Bridge v1")
	log.Printf("Tally URL  : %s", tallyBaseURL)
	log.Printf("Cloud URL  : %s", targetCloudURL)
	log.Printf("Agent ID   : %s", agentID)

	// 1. Verify TallyPrime is reachable
	tc := tally.NewClient(tallyBaseURL)
	log.Print("Checking TallyPrime connection...")
	if err := tc.Ping(); err != nil {
		log.Fatalf("Cannot reach TallyPrime at %s: %v\n\nSetup steps:\n  1. Open TallyPrime\n  2. Press F1 → Settings → Connectivity\n  3. Set 'TallyPrime acts as' = Both\n  4. Set Port = %d\n  5. Restart TallyPrime", tallyBaseURL, err, *tallyPort)
	}
	log.Print("TallyPrime reachable ✓")

	// 2. Pair with cloud
	bc := bridge.NewClient(targetCloudURL)
	log.Printf("Pairing with cloud (code: %s)...", *code)
	_, err := bc.Pair(bridge.PairRequest{
		Code:      *code,
		AgentID:   agentID,
		AgentOS:   "windows",
		TallyPort: *tallyPort,
	})
	if err != nil {
		log.Fatalf("Pairing failed: %v", err)
	}
	log.Printf("Paired ✓ (job: %s)", bc.JobID)

	// 3. List open companies and send to cloud
	companies, err := tc.ListCompanies()
	if err != nil {
		log.Fatalf("Cannot list Tally companies: %v", err)
	}
	if len(companies) == 0 {
		log.Fatal("No companies are open in TallyPrime. Please open a company and retry.")
	}
	log.Printf("Found %d company(ies): %v", len(companies), companies)

	if err := bc.SendCompanyList(companies); err != nil {
		log.Fatalf("Send company list: %v", err)
	}

	// 4. Poll until the user picks a company in the web UI
	log.Print("Waiting for you to select a company in the browser...")
	selected := ""
	for i := 0; i < 120; i++ { // poll for up to 10 minutes
		time.Sleep(5 * time.Second)
		selected, err = bc.PollSelected()
		if err != nil {
			log.Printf("Poll error (retrying): %v", err)
			continue
		}
		if selected != "" {
			break
		}
		if i%6 == 5 {
			log.Print("Still waiting...")
		}
	}

	if selected == "" {
		log.Fatal("Timed out waiting for company selection in browser")
	}
	log.Printf("Company selected: %s", selected)

	// 5. Fetch company profile and send
	profile, err := tc.GetCompanyProfile(selected)
	if err != nil {
		log.Fatalf("Get company profile: %v", err)
	}
	log.Printf("Sending company profile: %s (GSTIN: %s)", profile.Name, profile.GSTIN)

	if err := bc.SendCompanyProfile(bridge.CompanyProfilePayload{
		LegalName:  profile.Name,
		Address:    profile.Address,
		StateName:  profile.StateName,
		GSTIN:      profile.GSTIN,
		PAN:        profile.PAN,
		FYStart:    profile.FYStart,
		BooksBegin: profile.BooksBegin,
		Currency:   profile.Currency,
	}); err != nil {
		log.Fatalf("Send company profile: %v", err)
	}

	log.Print("Company profile sent ✓")

	// 6. Export every master collection and the Day Book, uploading raw XML.
	//    One request per collection (and one per month of vouchers) keeps each
	//    upload small and lets an interrupted run resume where it stopped: the
	//    cloud de-duplicates by content hash and Tally GUID, so a retry is safe.
	results := make([]bridge.CollectionResult, 0, len(tally.MasterCollections)+1)

	for _, collection := range tally.MasterCollections {
		log.Printf("Exporting %s...", collection.Report)
		xmlBytes, err := tc.ExportCollection(selected, collection)
		if err != nil {
			log.Printf("  %s failed: %v", collection.Report, err)
			results = append(results, bridge.CollectionResult{Entity: collection.Entity, Error: err.Error()})
			continue
		}
		if err := bc.UploadCollection(collection.Entity, 0, xmlBytes); err != nil {
			log.Fatalf("Upload %s: %v", collection.Report, err)
		}
		log.Printf("  %s uploaded (%.1f KB)", collection.Report, float64(len(xmlBytes))/1024)
		results = append(results, bridge.CollectionResult{Entity: collection.Entity, Bytes: len(xmlBytes)})
	}

	booksFrom := profile.BooksBegin
	if booksFrom == "" {
		booksFrom = profile.FYStart
	}
	if booksFrom == "" {
		log.Fatal("Tally did not report a books-from date, so the voucher period is unknown")
	}
	today := time.Now().Format("2006-01-02")
	months, err := tally.MonthsBetween(booksFrom, today)
	if err != nil {
		log.Fatalf("Voucher period: %v", err)
	}

	log.Printf("Exporting Day Book for %d month(s): %s to %s", len(months), booksFrom, today)
	voucherSeq := 0
	for _, month := range months {
		chunks, err := tc.ExportVouchersAdaptive(selected, month[0], month[1])
		if err != nil {
			log.Printf("  Day Book %s..%s failed: %v", month[0], month[1], err)
			results = append(results, bridge.CollectionResult{
				Entity: "voucher",
				Error:  fmt.Sprintf("%s..%s: %v", month[0], month[1], err),
			})
			continue
		}
		for _, xmlBytes := range chunks {
			if err := bc.UploadCollection("voucher", voucherSeq, xmlBytes); err != nil {
				log.Fatalf("Upload Day Book %s..%s (chunk %d): %v", month[0], month[1], voucherSeq, err)
			}
			voucherSeq++
			log.Printf("  Day Book %s..%s uploaded (%.1f KB)", month[0], month[1], float64(len(xmlBytes))/1024)
			results = append(results, bridge.CollectionResult{Entity: "voucher", Bytes: len(xmlBytes)})
		}
	}

	if err := bc.Complete(bridge.CompletePayload{
		CompanyName: profile.Name,
		FYFrom:      profile.FYStart,
		FYTo:        today,
		Collections: results,
	}); err != nil {
		log.Fatalf("Mark import complete: %v", err)
	}

	failures := 0
	for _, result := range results {
		if result.Error != "" {
			failures++
		}
	}
	if failures > 0 {
		log.Printf("Data sent with %d collection(s) Tally refused to export — the browser lists them.", failures)
	} else {
		log.Print("All Tally data sent ✓")
	}
	log.Print("Return to the browser and press Start import to commit the data into your books.")
}

// loadOrCreateAgentID returns a stable UUID for this machine, creating it on first run.
func loadOrCreateAgentID() string {
	if data, err := os.ReadFile(agentIDFile); err == nil {
		id := string(data)
		if len(id) > 0 {
			return id
		}
	}
	id := uuid.New().String()
	_ = os.WriteFile(agentIDFile, []byte(id), 0600)
	return id
}

// resolveCloudURL resolves the target Indisoftpro Cloud API base URL:
// 1. Explicit CLI argument (--cloud)
// 2. Environment variables (ACCOUNTS_URL, INDISOFTPRO_CLOUD_URL)
// 3. Auto-detected local development server on port 3001
// 4. Fallback to production accounts.indisoftpro.com
func resolveCloudURL(explicit string) string {
	if explicit != "" {
		return strings.TrimRight(explicit, "/")
	}
	if env := os.Getenv("ACCOUNTS_URL"); env != "" {
		return strings.TrimRight(env, "/")
	}
	if env := os.Getenv("INDISOFTPRO_CLOUD_URL"); env != "" {
		return strings.TrimRight(env, "/")
	}

	// Auto-detect local development: check if port 3001 is listening
	localCandidate := "http://localhost:3001"
	if isServerAvailable("127.0.0.1:3001") || isServerAvailable("localhost:3001") {
		log.Printf("Auto-detected local development accounts server at %s", localCandidate)
		return localCandidate
	}

	return "https://accounts.indisoftpro.com"
}

func isServerAvailable(addr string) bool {
	conn, err := net.DialTimeout("tcp", addr, 300*time.Millisecond)
	if err == nil {
		_ = conn.Close()
		return true
	}
	return false
}
