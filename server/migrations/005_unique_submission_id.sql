
-- Prevent duplicate leads from the same form submission.
-- Multiple NULL submission IDs remain allowed.
CREATE UNIQUE INDEX idx_leads_submission_id
ON leads (submission_id)
WHERE submission_id IS NOT NULL;
