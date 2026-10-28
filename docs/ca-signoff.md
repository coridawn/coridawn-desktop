# CA/CMA Sign-off Log

This document tracks accounting rules, tax rates, statutory formats, and dates that require CA/CMA review before production approval.

## UNRESOLVED ITEMS

### Proprietary Desktop Accounting Formats (Busy, Vyapar, Zoho Books desktop, QuickBooks)

- **Status**: UNRESOLVED
- **Requirement**: Native binary database/folder reading for non-cloud accounting systems.
- **Current status**: Proprietary storage structures are undocumented and unstable. Standard interchange formats (XML, Excel/CSV, ZIP) are provided as the supported alternative.

## AI-VERIFIED

### GSTIN Checksum Validation & State Code Mapping

- **Status**: AI-VERIFIED
- **Requirement**: Validate GSTIN format, state code consistency, PAN derivation, and Mod-36 checksum per official CBIC / GSTN specification.
- **Specification Source**:
  - CBIC / GSTN GST Identification Number structure: 15 alphanumeric characters.
    - Characters 1-2: State Code (01-38, 97 per Indian Census 2011 / CBIC State Code directory).
    - Characters 3-12: Permanent Account Number (PAN) of the entity (5 letters, 4 digits, 1 letter).
    - Character 13: Entity number (1-9, A-Z) indicating registration serial count for the PAN in that State.
    - Character 14: Default character 'Z'.
    - Character 15: Checksum digit / character computed via Mod-36 Luhn-variant algorithm.
  - Checksum Algorithm:
    - Base-36 characters: `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ` (indices 0..35).
    - Alternating weights 1 and 2 applied to indices 0..13.
    - For each character: `product = codePoint * weight`.
    - Quotient and remainder addition: `term = floor(product / 36) + (product % 36)`.
    - `remainder = sum(term) % 36`.
    - `checkCode = (36 - remainder) % 36`.
    - 15th character must equal `BASE36[checkCode]`.
  - Official URLs:
    - https://www.gst.gov.in/
    - https://cbic-gst.gov.in/
  - Access Date: 2026-10-27
  - Implementation: `@indisoftpro/tax` (or shared validation module) with comprehensive test vectors (valid & invalid).

## ENGINEERING-VERIFIED

None

## CA/CMA-REVIEWED

None

## PRODUCTION-APPROVED

None
