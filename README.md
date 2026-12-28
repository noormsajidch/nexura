# NEXURA+

Tech That Works Your Way.

Development is connected to Cloudflare.

## Workspace identity and reporting controls

- **Staff / Team → Hierarchy / Transfers → Hierarchy Check** lists actual reporting chains and missing senior levels. Missing Area Manager is the default filter. Direct reporting to a higher level is supported; confirm incomplete assignments explicitly.
- Escape closes a secondary screen. On an edited record or office profile, choose Save & Close, Discard changes, or Keep editing. A top-center confirmation identifies successful local saves; cloud synchronization remains independently visible.
- After verified Google sign-in, users without an office name are invited to set their account-specific office profile. The office name appears in the workspace and report headings/filenames; the NEXURA+ signature retains the tagline. Profile synchronization uses the existing revision/conflict protocol.
- NEXURA+ uses blue and teal with the dual-color N+ monogram in `public/brand-mark.svg`. Existing account storage keys, backup format and historical policy/performance snapshots remain unchanged.

## Fusion identity and responsiveness
The Fusion N+ monogram is a scalable blue/teal vector with a transparent plus-shaped cutout. The account's office name is the sole header brand; the NEXURA+ signature is placed after every module. Guest branding and favicon use the same mark.

The workspace now scopes DOM enhancement to changed subtrees, coalesces expensive live-search redraws, throttles history updates, and defers background view refreshes during active taps/typing or open editors. Cloud record synchronization uses bounded slices, avoids rewriting unchanged revision metadata, batches downloads before yielding, and retains conflict/approval checks. Explicit saves still persist locally before showing success. Authentication and the account-scoped schema are unchanged.

## Previous performance
Staff / Team provides Add Previous Performance in its header, in each active staff row and directly inside individual profiles, as well as a Previous Performance subtab under Targets / Performance / Criteria. All active designations are selectable. Opening baselines, dated previous performance and adjustments are credited solely to the selected staff profile, including existing historical entries that previously carried a hierarchy snapshot. No historical entry is deleted or duplicated. Only actual live policy and renewal records flow through their recorded reporting channels; existing period-overlap protection is retained for the selected profile.

### Team access & cloud-first sessions (Dec 2026)

- Super Admin: open Admin Tools → User Management, sync the active staff roster first, then approve or link a Google email using the exact Registration/National ID or Code Number. Each staff account has one verified, stable staff record ID. SM/SSM share the internal manager role but access is derived from the actual designation and valid reporting links. Missing or mismatched staff linkage fails closed.
- Existing individual account records are not deleted or silently merged. Existing unlinked staff accounts require explicit linking; old isolated records need a separately authorized migration if they should be part of the shared team roster.
- Linked accounts fetch the authorized staff subtree and record relationships from D1. They use ephemeral session memory for records, not persistent business-data caches; internet is required. Server-side scope, authentication, current hierarchy epoch and revision checks protect writes. Historic performance belongs to the selected member; new policy channels are computed on the server.
- Shared records are scoped by staff/customer/policy/cashbook ownership. Global criteria are read-only templates for linked accounts; Area Managers may add or modify their area-specific criteria and targets. Binary attachment uploads/removal require Super Admin; linked users can read supported attachments through a permitted record. Workflow navigation links remain account-private.
- Premium Calculator reuses the existing proposal engine and quotation report; adding to a selected staff's clients is optional. Staff debit/credit uses one linked cashbook with an explicit duplicate warning. Sync retries preserve conflicting records and provide explicit review rather than force-overwriting them.
- D1 schema migration 0014 is idempotent. The Worker also initializes it in Super Admin account-management/storage operations for existing deployments. It adds linkage, scope epochs and lightweight change markers; no business data is deleted. Business reset is blocked while linked accounts exist.
- Super Admin → Admin Tools → D1 Storage reports D1's live database size and estimated remaining Free-plan single-database capacity. Account-wide quota usage remains in Cloudflare Dashboard.
