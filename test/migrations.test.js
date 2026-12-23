
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDb, migrate } from '../server/db.js';

test('migration 004 restores existing notes content from body', () => {
  const db = openDb(':memory:');

  try {
    // Recreate the database after migrations 001, 002 and 003.
    for (const file of [
      '001_init.sql',
      '002_notes.sql',
      '003_notes_content.sql',
    ]) {
      db.exec(
        readFileSync(
          new URL(`../server/migrations/${file}`, import.meta.url),
          'utf8',
        ),
      );
    }

    // Record the first three migrations as already applied.
    db.exec(`
      CREATE TABLE schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      )
    `);

    for (const name of [
      '001_init.sql',
      '002_notes.sql',
      '003_notes_content.sql',
    ]) {
      db.prepare(
        'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)',
      ).run(name, new Date().toISOString());
    }

    // Add a legacy note whose content column is still NULL.
    db.prepare(
      `INSERT INTO users (id, name, email, role, team)
       VALUES (1, 'Test User', 'test@example.com', 'admin', 'sales')`,
    ).run();

    const lead = db.prepare(
      `INSERT INTO leads (name, email, message, team)
       VALUES (?, ?, ?, ?)`,
    ).run('Test Lead', 'lead@example.com', 'Hello', 'sales');

    db.prepare(
      `INSERT INTO notes (lead_id, author_id, body)
       VALUES (?, ?, ?)`,
    ).run(Number(lead.lastInsertRowid), 1, 'Important follow-up note');

    // Apply migrations 004 and 005.
    const applied = migrate(db);

    assert.deepEqual(applied, [
      '004_fix_note_content.sql',
      '005_unique_submission_id.sql',
    ]);

    // Verify that the old note content was restored.
    const note = db.prepare(
      'SELECT body, content FROM notes WHERE id = 1',
    ).get();

    assert.equal(note.content, 'Important follow-up note');
    assert.equal(note.content, note.body);

    // Verify that the unique submission ID index exists.
    const indexes = db.prepare(
      'PRAGMA index_list(leads)',
    ).all();

    assert.ok(
      indexes.some((index) => index.name === 'idx_leads_submission_id'),
    );
  } finally {
    db.close();
  }
});
