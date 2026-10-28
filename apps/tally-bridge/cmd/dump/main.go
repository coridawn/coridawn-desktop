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
		fmt.Printf("%s\t%d bytes\n", name, len(body))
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
	for i, month := range months {
		body, err := client.ExportVouchers(*company, month[0], month[1])
		if err != nil {
			log.Fatalf("export vouchers %s..%s: %v", month[0], month[1], err)
		}
		name := fmt.Sprintf("1%02d-voucher-%s.xml", i, month[0])
		if err := os.WriteFile(filepath.Join(*out, name), body, 0o644); err != nil {
			log.Fatalf("write %s: %v", name, err)
		}
		fmt.Printf("%s\t%d bytes\n", name, len(body))
	}
}
