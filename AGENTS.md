# Project rules

- Enforce player-review read access in the database policy, not frontend filtering, so every signed-in review path keeps the complete rating input set.
- Keep review-access regression assertions in the migration transaction; verify signed-out denial, missing-identity denial, signed-in visibility, and unchanged rating aggregates without modifying user rows.
- Coordinate password recovery above ordinary routes and legal checks using shared, expiring browser markers; markers gate UX only, while Cloud validates identity and password changes.
