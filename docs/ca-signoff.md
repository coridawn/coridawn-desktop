# CA/CMA Sign-off Log

This document tracks accounting rules, tax rates, statutory formats, and dates that require CA/CMA review before production approval.

## UNRESOLVED ITEMS

### GSTIN Checksum Validation
- **Status**: UNRESOLVED
- **Requirement**: Validate GSTIN format and checksum per official CBIC specification
- **Current implementation**: Basic length validation (15 characters) in onboarding
- **Needs**: Official CBIC GSTIN format specification and checksum algorithm
- **Reference**: CBIC official documentation required
- **Implemented in**: `apps/accounts/src/lib/onboarding-actions.ts`
- **Date added**: 2026-10-25

## AI-VERIFIED
None

## ENGINEERING-VERIFIED
None

## CA/CMA-REVIEWED
None

## PRODUCTION-APPROVED
None
