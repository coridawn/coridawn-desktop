// Dump TallyPrime collections to disk for offline import verification.
//
// This is a developer tool, not part of the shipped bridge. It writes exactly
// the bytes the bridge would upload (one file per collection, plus one file per
// month of the Day Book) so a live Tally company can be replayed into the
// importer without a running cloud app or a pairing code.
//
// Usage:
//
//	go run ./cmd/dump -list
//	go run ./cmd/dump -company "My Co" -out ../../.tmp/tally -from 2025-04-01 -to 2026-03-31
package main

import (
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/indisoftpro/tally-bridge/internal/tally"
)

func main() {
	list := flag.Bool("list", false, "list open companies and exit")
	company := flag.String("company", "", "company name exactly as Tally reports it")
	out := flag.String("out", "", "output directory")
	from := flag.String("from", "", "voucher range start, YYYY-MM-DD")
	to := flag.String("to", "", "voucher range end, YYYY-MM-DD")
	only := flag.String("only", "", "export a single entity (an Entity from MasterCollections, or \"voucher\")")
	port := flag.Int("port", 9000, "TallyPrime HTTP port")
	flag.Parse()

	client := tally.NewClient(fmt.Sprintf("http://localhost:%d", *port))
	if err := client.Ping(); err != nil {
		log.Fatalf("TallyPrime is not reachable: %v", err)
	}

	if *list {
		companies, err := client.ListCompanies()
		if err != nil {
			log.Fatalf("list companies: %v", err)
		}
		for _, name := range companies {
			fmt.Println(name)
		}
		return
	}

	if *company == "" || *out == "" || *from == "" || *to == "" {
		log.Fatal("--company, --out, --from and --to are required (or use --list)")
	}

	// Tally answers every voucher and balance query with an empty result while no
	// company is open, so refuse to run rather than write 278-byte "empty" files
	// that look like a successful import of a company without vouchers.
	open, err := client.ListCompanies()
	if err != nil {
		log.Fatalf("checking open companies: %v", err)
	}
	if !containsCompany(open, *company) {
		log.Fatalf("company %q is not open in TallyPrime; open one of: %s", *company, strings.Join(open, ", "))
	}

	if err := os.MkdirAll(*out, 0o755); err != nil {
		log.Fatalf("create output dir: %v", err)
	}

	matched := false
	for i, collection := range tally.MasterCollections {
		if *only != "" && *only != collection.Entity && *only != "voucher" {
			continue
		}
		if *only == "voucher" {
			break
		}
		matched = true
		body, err := client.ExportCollection(*company, collection)
		if err != nil {
			log.Fatalf("export %s: %v", collection.Entity, err)
		}
		name := fmt.Sprintf("%03d-%s.xml", i, collection.Entity)
		if err := os.WriteFile(filepath.Join(*out, name), body, 0o644); err != nil {
			log.Fatalf("write %s: %v", name, err)
		}
		objects, guids := countTag(body, collection.TDLType), countTag(body, "GUID")
		fmt.Printf("%s\t%d bytes\t%d objects\t%d with GUID\n", name, len(body), objects, guids)
		if objects > 0 && guids == 0 && collection.TDLType != "" {
			// A collection with no FETCH still enumerates objects but emits them as
			// `<LEDGER NAME="x"> </LEDGER>`: no fields, no balances.
			log.Printf("WARNING %s: objects have no GUID, the collection is probably missing its FETCH list", collection.Entity)
		}
	}

	if *only != "" && *only != "voucher" && !matched {
		entities := make([]string, 0, len(tally.MasterCollections)+1)
		for _, collection := range tally.MasterCollections {
			entities = append(entities, collection.Entity)
		}
		entities = append(entities, "voucher")
		log.Fatalf("unknown -only %q; choose one of: %s", *only, strings.Join(entities, ", "))
	}

	if *only != "" && *only != "voucher" {
		return
	}

	months, err := tally.MonthsBetween(*from, *to)
	if err != nil {
		log.Fatalf("months: %v", err)
	}
	vouchers, err := dumpVouchers(client, *company, *out, months)
	if err != nil {
		log.Fatal(err)
	}
	if vouchers == 0 {
		log.Printf(
			"WARNING: Tally returned no vouchers for %s..%s. The export succeeded, so the company "+
				"itself holds no vouchers in that period — check the company and the date range.",
			*from, *to,
		)
	}
}

func dumpVouchers(client *tally.Client, company, out string, months [][2]string) (int, error) {
	vouchers := 0
	for i, month := range months {
		chunks, err := client.ExportVouchersAdaptive(company, month[0], month[1])
		if err != nil {
			return 0, fmt.Errorf("export vouchers %s..%s: %w", month[0], month[1], err)
		}
		for cIdx, body := range chunks {
			name := fmt.Sprintf("1%02d-voucher-%s.xml", i, month[0])
			if len(chunks) > 1 {
				name = fmt.Sprintf("1%02d-voucher-%s-p%02d.xml", i, month[0], cIdx+1)
			}
			if err := os.WriteFile(filepath.Join(out, name), body, 0o644); err != nil {
				return 0, fmt.Errorf("write %s: %w", name, err)
			}
			count := countTag(body, "VOUCHER")
			vouchers += count
			fmt.Printf("%s\t%d bytes\t%d vouchers\n", name, len(body), count)
		}
	}
	return vouchers, nil
}

// containsCompany reports whether name is one of the companies Tally has open,
// ignoring surrounding whitespace and case.
func containsCompany(open []string, name string) bool {
	for _, candidate := range open {
		if strings.EqualFold(strings.TrimSpace(candidate), strings.TrimSpace(name)) {
			return true
		}
	}
	return false
}

// countTag counts `<TAG ` occurrences, i.e. objects that carry attributes. Using
// the trailing space keeps VOUCHER from matching VOUCHERTYPE.
func countTag(body []byte, tag string) int {
	return strings.Count(string(body), "<"+strings.ToUpper(tag)+" ")
}
