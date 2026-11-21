# CA / Statutory Review Status

All statutory rates, HSN/SAC codes, and TDS sections used in the demo seeder are **AI-verified** against the repository's seeded master tables (`DEFAULT_TAX_SLABS_SEED`, `DEFAULT_TDS_SECTIONS_SEED`, `seedHsnSacMaster`) and require formal **CA/CMA-reviewed** sign-off before any production template reuse.

| Area                                      | Seeded Rate / Rule               | Status              | Notes                                                                                  |
| :---------------------------------------- | :------------------------------- | :------------------ | :------------------------------------------------------------------------------------- |
| Active GST Slabs (FY 25-26 / 26-27)       | `0%`, `5%`, `18%`                | `AI-verified`       | `12%` & `28%` slabs expired `2025-09-21` in repo tax rules; items avoid expired slabs  |
| HSN 4420 / 8306 / 6912 / 4819             | Mapped to active `18%` / `5%`    | `CA-review pending` | Presentational craft items; verify against latest CBIC tariff schedule before live use |
| TDS Sections `194C` (GTA) & `194I` (Rent) | Standard repo section codes      | `AI-verified`       | Computed via `@indisoftpro/tax`                                                        |
| Composition Scheme (`sharma-tiffin`)      | `0%` invoice tax (`composition`) | `AI-verified`       | Matches starter proprietorship demo scope                                              |
| e-Invoice IRN / e-Way / GSTIN Lookup      | Mock deterministic providers     | `Synthetic Demo`    | Forced mock mode when `company.is_demo = true`; never hits NIC/GSTN live APIs          |
