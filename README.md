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
- Shared records are scoped by staff/customer/policy/cashbook ownership. Global and area criteria are visible read-only to SR, SM and SSM; Area Managers may add or modify their own area-specific criteria. The dashboard Criteria & Targets button lets all linked staff set targets for themselves or verified downline members. Senior-assigned targets are read-only to subordinates; target ownership is enforced by D1. All linked staff can add, replace, preview, download and share supported private attachments for existing permitted staff, customer, policy, transaction, file and task records. Linked uploads require an online session, are limited to 20 MB (staff PDF only; other supported records PDF/images), and atomically bind to the D1 record revision. File removal remains Super Admin only. Incomplete upload reservations expire after 24 hours; superseded completed files may remain in private storage. No public attachment links are created. Workflow navigation links remain account-private.
- Premium Calculator reuses the existing proposal engine and quotation report; adding to a selected staff's clients is optional. Staff debit/credit uses one linked cashbook with an explicit duplicate warning. Sync retries preserve conflicting records and provide explicit review rather than force-overwriting them.
- D1 schema migrations 0014 and 0015 are idempotent. Migration 0015 adds record-bound attachment upload reservations, also initialized by the Worker. Migration 0014 is idempotent. The Worker also initializes it in Super Admin account-management/storage operations for existing deployments. It adds linkage, scope epochs and lightweight change markers; no business data is deleted. Business reset is blocked while linked accounts exist.
- Super Admin → Admin Tools → D1 Storage reports D1's live database size and estimated remaining Free-plan single-database capacity. Account-wide quota usage remains in Cloudflare Dashboard.

### Google Super Admin login handover
The active owner is identified by the existing D1 user ID and verified Google subject, not a hard-coded email. Existing active logins remain unchanged. For a **new pending bootstrap owner**, configure `SUPER_ADMIN_EMAIL` as a Cloudflare Worker secret matching the pre-created pending D1 user. Never commit the email or Google credentials into source. Workspace initialization resolves exactly one active verified Super Admin. Previously committed historical Git revisions are not rewritten.

To move an existing NEXURA+ owner to a new Google email, sign out and sign in again to the current Super Admin, then within 10 minutes open Admin Tools → User Management → Transfer Super Admin Google Login. Enter the new email and choose that exact Google account within five minutes. The server requires same-origin initiation, a fresh authenticated old owner, a short-lived single-use OAuth state bound to the same session, Google's verified new email and subject, and no duplicate existing account. The same D1 owner ID, profile, staff links, files and records remain. Former subject sessions stop working immediately; the new account is issued the owner session. Failed verification leaves the old account unchanged. This does not transfer GitHub, Cloudflare, or Google Cloud project ownership; configure those services separately, and keep the old owner until verified access works.

### Premium quotation workflow and staff registration expiry
Both Add Proposal and Premium Calculator use the same ordered form: policy details and installments, basic rate with adjacent official rate confirmation, sum assured / target premium with fee/rebate/riders, calculate buttons and final premium, then quotation and client discussion details. Updates to calculation inputs invalidate stale totals. Existing saving, report and optional client linking are unchanged.

Staff expiry is managed in D1. One task per staff member and expiry date uses the actual expiry as the due date and 09:00 seven days earlier as its reminder. A staff renewal date change archives the previous outstanding task and prepares the next expiry; completing the existing task early suppresses a second reminder. Uncompleted tasks automatically become due and then overdue. Legacy duplicate reminders are consolidated without deleting task records or attachments. D1 creates the migration 0016 schema lazily when task data is first requested; a per-owner dirty marker avoids repeated writes on unchanged reads. Updating an expiry in an offline device takes effect on the next successful D1 synchronization.

### One active premium reminder per policy
The policy's next outstanding due date is the reminder cursor; the stored term schedule is retained as reference, never expanded into separate active tasks. Diary → Premium Reminders and Dashboard → To-Do’s → Today’s To-Do’s read the same virtual reminder for each permitted policy. A reminder appears only from the configured advance notice (one calendar month by default), becomes Due Today and then Overdue, and stays on the same date until the user confirms full payment. Mark Paid advances to the next scheduled date, records completed due dates on the policy, and closes the reminder after the final scheduled installment. Mark Paid does not post business or renewal accounting. During renewal posting, explicitly confirm whether the payment fully settles the displayed due date; declining preserves the outstanding reminder. If a historical/imported record has no term schedule, use its known premium mode to calculate the next date, or request the verified next due date when the mode is unknown. No old policy, renewal, task or financial record is deleted. Historical already-settled due dates must be corrected to the verified next outstanding date rather than guessed from elapsed time.

The account-scoped advance-notice selector defaults to one calendar month and supports 7, 15, 30, 60 and 90 days on the current device. Customers → Policy Records → View / Edit supports a per-policy override that syncs with that policy. Existing scheduled due dates and configured overrides are kept. The on/off preference controls reminder views, not policy data.

### Module tiles and reporting channel

Opening a module displays its function tiles without selecting a default view. Select a tile to open it and select it again to collapse it. Staff Listing is a deliberate selection, not an empty/default screen. Dashboard tiles are Dashboard, Premium Calculator, To-Do’s, Office Assignments and (where permitted) Guest Visitors; Reports is inside Dashboard. Today’s and Pending Office To-Do’s are separately selectable. An office-assignment-only viewer retains their dedicated inbox.

Creation controls appear beside the selected function heading, above live search and advanced filters; related action rows wrap with full-size touch targets. Phones show compatible business tables (including expanded and custom columns) as labeled record cards. Hidden/filtered rows and deselected columns stay hidden, and report totals remain summary cards. Desktop tables and selected-column print/export retain their original row and column indexes. Complex multi-row/merged tables remain horizontally scrollable to avoid mislabeling data.

Staff profiles and the representative’s My Performance view show the currently assigned reporting channel with designation, name and code. Missing levels are identified without requiring a full chain or creating fictitious reporting relationships. Linked staff receive only the minimal, verified reporting-chain identities in their authenticated session; the ancestor records themselves remain outside downline data access.

### Custom Fields & Form Designer

In Admin Tools, open **Custom Fields & Form Designer**, choose a module/table
(and area, for Super Admin), then add a field. Area Managers may design fields
only for their own area; global fields are read-only to them. Other staff can
enter values in the existing record forms they are already permitted to edit.
Designer changes require an online, acknowledged D1 write; record values use
the existing revision-aware synchronization and account-scoped backup.

Supported data-entry tables include tasks, staff, clients, proposals, submissions,
policies, criteria, targets, prior performance, cashbooks, transactions, files,
file movements, dispatches, and custom list details. Custom list row layouts
continue to use their own existing designer. Text, long text, number, PKR currency,
percentage, date, dropdown, Yes/No and two-operand numeric calculations are
supported. Required applies to manual entry, not automated system-generated records.
Table/report visibility can be disabled; original system fields are unaffected.
Use Field order or drag a row onto another to change the sequence. Archive and restore
fields without erasing saved values. Existing field type, table and area are immutable.
Formula results are display-only and never change insurance/financial calculations.
Multiple custom attachment fields, arbitrary formula expressions, and system-generated
report-only table schemas are intentionally not supported; existing secure attachments
remain available. Up to 30 active fields per table and scope, with bounded record payloads.

Migration 0017 adds only the definition table and sync version triggers. Values are
stored by stable generated IDs in the existing scoped record JSON. Custom definitions
are included in JSON backup; archived definitions remain available for history.

### Quick record actions and direct issuance

- Customer lists show Profile, Add Proposal, and Add Submission. An unposted submission changes the third action to Proceed Next; multiple pending payments can be selected on the issuance form. Save & Proceed Next or Save Only are available after entering a submission.
- Direct Policy Issue is available at the top of Customer Profile and Policy Records. The selected customer's active SR is authoritative. Direct and submitted first-year issuance use one writer for the policy and one linked business event, saving together locally before D1 sync. Existing previous performance is unchanged; current live credit uses the recorded reporting channel. A unique policy number, actual risk date, term, plan, sum assured, premium, payment date, and next due date are required. A new policy's initial next due date is proposed using its payment mode and can be corrected to the insurer's date. Existing schedules are preserved.
- Staff Listing provides Profile and View Performance; Add Previous Performance remains immediately available inside the profile and in the existing bulk/independent workflow. The performance view compares recorded totals and criteria/target thresholds, keeping official promotion evidence distinct from live financial preview.
- Expanded report columns remain available and controls appear at the physical end; desktop tables scroll horizontally with readable action buttons and mobile cards retain the same controls. Task rows use View, with editing inside the task view. Repeating task completion advances the same record and archives the previous occurrence; due-time and advance alerts share one occurrence identity.
