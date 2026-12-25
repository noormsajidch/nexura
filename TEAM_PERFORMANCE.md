# Team performance and promotion review

The browser calculates team achievements from existing policy business events, renewal receipts and previous-performance records. No extra policy, event or database row is created for supervisors. Each source is credited once to the staff member and each recorded supervisor (SR → SM → SSM → AM).

- New issuance uses the saved reporting channel. Old records use a resolvable code snapshot, otherwise the current hierarchy. Historical records saved after this update preserve their reporting channel.
- Prior performance can be **Personal only** (individual credit rolls up), or **Inclusive team total** (already includes juniors). Existing manager history without a scope is treated as inclusive; existing SR history is treated as personal. Edit the scope if needed.
- Baselines and dated previous-performance totals cover their dates. Overlapping totals and covered live events are not double counted. Partially overlapping totals cannot be safely allocated and raise a review warning. Manual adjustments are additive unless already covered by an inclusive supervisor total.
- Historical policy CSV imports do not create fresh business events; valid new renewal receipts remain creditable. Renewals do not increase policy count.
- Percentages, distinct-lives attestations, qualifications, training and other non-additive evidence are not summed up the hierarchy. Verified annual evidence remains necessary for official promotion eligibility.

Open **Admin Tools → Promotion Review → Promotion Review By Team**. Choose any active staff member, optionally filter the figures by dates, and expand each team member's detailed requirements. The review shows direct recorded totals, additional junior contributions, current hierarchy, historical versus live totals, annual figures and recorded/required/remaining criteria. Do not sum manager rows, which already contain credited juniors. The date filter applies to business summary; criteria use their own dates. Official and provisional figures are distinguished.

No database migration is required. Refresh the workspace after deployment; calculation uses the existing synchronized records.
