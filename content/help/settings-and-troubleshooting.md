---
id: settings-and-troubleshooting
title: Settings, Permissions & Troubleshooting Errors
route: /settings
actionLabel: Open Settings
relatedRoutes:
  - /settings
  - /settings/books
  - /settings/team
  - /settings/assistant
  - /settings/templates
keywords:
  - settings
  - viewer
  - permission
  - role
  - books
  - fiscal year
  - numbering
  - negative stock
  - error
  - draft
  - hosted ai
  - limit
  - troubleshooting
---

# Settings, Roles & Common Errors

Manage company-wide books behavior, print templates, messaging channels, team permissions, and Indi settings from **Settings** (`/settings`).

## Key Settings Sections

- **Business profile** (`/settings/profile`): Company legal name, GSTIN, PAN, contact info, and a live **Company setup checklist** computed directly from your books.
- **Books & periods** (`/settings/books`): Fiscal years, voucher numbering series, negative stock policy, and books health checks.
- **Print & PDF templates** (`/settings/templates`): Invoice branding, bank details, and terms/footer text.
- **Messaging & Reminders** (`/settings/messaging`): Email (Resend) and reminder channel settings.
- **Users & roles** (`/settings/team`): Invite team members, inspect the **Role permission matrix** (**Owner**, **Accountant**, **Staff**, **External CA (Read-Only)**, and **Viewer**), and monitor or revoke **Active login sessions**.
- **Assistant & AI Settings** (`/settings/assistant`): Manage Indi co-pilot preferences (including Hindi/Hinglish mode) and review/edit confirmed business memory notes.
- **Developer & lifecycle** (`/settings/developer`): Configure a verified **Custom domain**, inspect audit security checks, and schedule or cancel a **30-day grace soft delete** (requiring exact typed company name confirmation while protecting statutory 8-FY books).

## Troubleshooting Common Messages & Errors

- **"Viewers have read-only access and cannot create drafts."** / **"Draft not permitted"**: Users with the **Viewer** role can ask read-only questions and view reports, but cannot create draft items, parties, or vouchers. Ask a company **Owner** to update your role in **Users & roles** (`/settings/team`).
- **"Negative stock is not allowed"** / **Insufficient stock warning**: Check available godown quantity on **Stock** (`/stock`) or adjust the negative stock preference under **Books & periods** (`/settings/books`).
- **"Period is locked"** / **"Fiscal year closed"**: Transactions cannot be posted into a closed or locked financial period; check active fiscal years in **Books & periods** (`/settings/books`).
- **"AI has reached this business's monthly token budget" / Rate limit**: Wait a minute if per-minute requests exceeded `20 RPM`, or continue using instant route navigation and standard report screens while usage resets.
- **Draft vs Posted Vouchers**: AI actions always create **Draft** vouchers, items, or reminders—open the prepared draft card and click **Post** / **Save** after verifying figures.
