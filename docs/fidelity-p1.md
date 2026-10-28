# P1 fidelity check — app shell and patterns

Method: `apps/app/scripts/p1-screenshots.mjs` captures production builds at the reference viewport (1568×882). Each composite in `docs/fidelity/p1/` stacks the reference (top) over ours (bottom). Visual review by eye, not a pixel diff. Product names, logos and illustrations from the references are deliberately not reproduced (lucide icons instead).

| Screen       | Ours                   | Reference | Result                                                                                                                                                                                                                                                 |
| ------------ | ---------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Home         | `/`                    | 124       | Match: info banner + chunky CTA + dismiss, centred greeting, purple AI notice, prompt input with Tab hint, chip buttons, ASK AI / PINNED DASHBOARDS columns.                                                                                           |
| Reports list | `/reports`             | 134, 135  | Match: scene header (icon, title, star, Quick start, amber "New" CTA with chevron, AI toggle), underline saved-view tabs, search + chunky filters, white table card with uppercase headers, two-line name cell, row menu; selection bar on check.      |
| Dashboard    | `/dashboard`           | 131       | Match: tabs, filter bar (refresh, period, compare / filters), 5 KPI tiles with "vs. … prior", area chart blue `--chart-1` + purple `--chart-2` with light blue fill, Sample data badge, card meta line. Adds Show details table toggle and right rail. |
| Settings     | `/settings`            | 133       | Match: settings tree panel with search and grouped sections, "Settings - General" heading, section heading with link icon, white cards with mono read-only inputs and copy buttons, two-column cards.                                                  |
| Onboarding   | accounts `/onboarding` | 122       | Match: green tinted gradient, product mark above, wide white card, numbered stepper with orange active step, token-style row, divider, large title + status badge, footer Skip setup / Skip for now / Next.                                            |

## Known deltas

- Sidebar: references show a dark browser/OS rail and a promo card; not reproduced (out of scope / brand art). Our sidebar adds an "Accounting" group.
- Onboarding "Next": reference uses a light amber fill; ours uses the default amber-edge CTA from the P0 owner round.
- Chart line colours: reference lines are slightly desaturated blue/purple; ours use the exact palette tokens.
- Dashboard chart "Interval" select and "Open as insight" not reproduced; replaced by Show details toggle (P1 requirement).
