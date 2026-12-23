
# Incident Report – Lead Desk

## Overview

This document describes the root causes, fixes, and regression tests for the six issues identified in the Lead Desk application.

## 1. Late-Night Leads Missing from Daily Digest

**Root cause:**  
The digest date calculation did not correctly account for the Indian Standard Time (IST) timezone. Leads created late at night in IST could be excluded from the previous day's digest.

**Fix:**  
Updated the digest date calculation to use IST calendar dates. The query now uses a start-inclusive and end-exclusive time range to retrieve all leads from the correct IST day.

**Regression test:**  
Added a test that verifies the digest boundaries when the server timezone is UTC.

## 2. Today's Leads Counter Resetting

**Root cause:**  
The dashboard counter used in-memory variables. These values could reset when the server process restarted or a new server instance handled the request.

**Fix:**  
Changed the statistics endpoint to calculate today's lead count directly from the SQLite database using the IST calendar date.

**Regression test:**  
Added a test that inserts a lead into the database and verifies that the statistics endpoint includes it in today's count.

## 3. Slow Leads List

**Root cause:**  
The leads endpoint performed additional database queries for each lead to retrieve owner information and notes counts. This created an N+1 query pattern.

**Fix:**  
Optimized the endpoint using a SQL JOIN to retrieve owner names and a subquery to calculate notes counts in a single database query.

**Regression test:**  
Added a test verifying that the admin leads list includes the correct owner names and notes counts.

## 4. Sales Managers Could Access Other Teams' Leads

**Root cause:**  
Team-based access restrictions were not consistently applied to lead listing and individual lead endpoints.

**Fix:**  
Updated the access-control logic so that:
- Admins can access all leads.
- Managers can access leads belonging to their own team.
- Members can access leads belonging to their own team, subject to ownership restrictions.

Applied access checks to individual lead retrieval and note creation endpoints as well.

**Regression tests:**  
Added tests verifying that a sales manager can only list sales leads and cannot directly access an accounts team's lead.

## 5. Notes Disappearing After Database Migration

**Root cause:**  
Migration `003_notes_content.sql` added a new `content` column but used an incorrect condition:

`WHERE content IS NOT NULL`

Newly added content values were NULL, so existing note text was not copied from the old `body` column.

**Fix:**  
Added migration `004_fix_note_content.sql` to restore existing note content:

`UPDATE notes SET content = body WHERE content IS NULL;`

Existing migrations were left unchanged.

**Regression test:**  
Added a migration test that simulates the previous migration state and verifies that existing note content is restored.

## 6. Duplicate Leads and Duplicate Thank-You Emails

**Root cause:**  
Repeated form submissions, such as multiple taps on a slow mobile connection, could create duplicate leads and send duplicate thank-you emails.

**Fix:**  
Added migration `005_unique_submission_id.sql`, which creates a partial unique index on non-NULL submission IDs.

The enquiry endpoint now uses conflict handling to avoid inserting an already-submitted enquiry. It returns the existing lead ID for repeated submissions and sends the thank-you email only when a new lead is created.

The frontend already generates and sends a submission UUID, reusing it for retries.

**Regression test:**  
Added a test that submits the same enquiry twice and verifies that:
- Only one lead is created.
- Both responses refer to the same lead.
- Only one thank-you email is added to the outbox.

## Validation

Executed the following commands:

```bash
npm.cmd test
npm.cmd run build
```

**Test results:** 11 tests passed, 0 failed.

**Production build:** Successful.

## Summary

All six reported issues have been addressed. Regression tests were added to cover the identified problems, and the production build completed successfully.
