import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('health check responds', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  await t.close();
});

test('enquiry form creates a lead and sends a thank-you email', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/leads', {
    method: 'POST',
    body: { name: 'Test Person', email: 'test@mail.example', message: 'Hello' },
  });
  assert.equal(res.status, 201);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  await t.close();
});

test('enquiry form rejects a missing email', async () => {
  const t = await startTestServer();
  const res = await t.request('/api/leads', { method: 'POST', body: { name: 'A', message: 'Hi' } });
  assert.equal(res.status, 400);
  await t.close();
});

test('admin can list leads', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  await t.request('/api/leads', { method: 'POST', body: { name: 'A', email: 'a@mail.example', message: 'Hi' } });
  const res = await t.request('/api/leads', { userId: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  await t.close();
});

test('sales manager can only see sales team leads', async () => {
  const t = await startTestServer();

  addUser(t.db, { id: 1, role: 'manager', team: 'sales' });

  // Create one Sales lead and one Accounts lead.
  t.db.prepare(
    `INSERT INTO leads (name, email, message, team)
     VALUES (?, ?, ?, ?)`
  ).run('Sales Person', 'sales@mail.example', 'Sales enquiry', 'sales');

  t.db.prepare(
    `INSERT INTO leads (name, email, message, team)
     VALUES (?, ?, ?, ?)`
  ).run('Accounts Person', 'accounts@mail.example', 'Accounts enquiry', 'accounts');

  const res = await t.request('/api/leads', { userId: 1 });

  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].team, 'sales');

  await t.close();
});


test('sales manager cannot view an accounts lead directly', async () => {
  const t = await startTestServer();

  addUser(t.db, { id: 1, role: 'manager', team: 'sales' });

  const result = t.db.prepare(
    `INSERT INTO leads (name, email, message, team)
     VALUES (?, ?, ?, ?)`
  ).run('Accounts Person', 'accounts@mail.example', 'Accounts enquiry', 'accounts');

  const leadId = Number(result.lastInsertRowid);

  const res = await t.request(`/api/leads/${leadId}`, { userId: 1 });

  assert.equal(res.status, 404);

  await t.close();
});


test('today leads count includes leads already stored in the database', async () => {
  const t = await startTestServer();

  t.db.prepare(
    `INSERT INTO leads (name, email, message, team)
     VALUES (?, ?, ?, ?)`,
  ).run('Existing Lead', 'existing@mail.example', 'Hello', 'sales');

  const res = await t.request('/api/stats');

  assert.equal(res.status, 200);
  assert.equal(res.body.leadsToday, 1);

  await t.close();
});


test('admin lead list includes owner names and notes counts', async () => {
  const t = await startTestServer();

  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  addUser(t.db, { id: 2, role: 'member', team: 'sales' });

  const result = t.db.prepare(
    `INSERT INTO leads (name, email, message, team, owner_id)
     VALUES (?, ?, ?, ?, ?)`,
  ).run('Test Lead', 'lead@mail.example', 'Hello', 'sales', 2);

  const leadId = Number(result.lastInsertRowid);

  t.db.prepare(
    `INSERT INTO notes (lead_id, author_id, body, content)
     VALUES (?, ?, ?, ?)`,
  ).run(leadId, 1, 'Follow up', 'Follow up');

  const res = await t.request('/api/leads', { userId: 1 });

  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].owner_name, 'User 2');
  assert.equal(res.body[0].notes_count, 1);

  await t.close();
});


test('duplicate enquiry submissions create only one lead and one thank-you email', async () => {
  const t = await startTestServer();

  try {
    const submission = {
      name: 'Varsha',
      email: 'varsha@example.com',
      message: 'I am interested',
      team: 'sales',
      submission_id: 'duplicate-test-001',
    };

    const first = await t.request('/api/leads', {
      method: 'POST',
      body: submission,
    });

    const second = await t.request('/api/leads', {
      method: 'POST',
      body: submission,
    });

    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(second.body.id, first.body.id);

    const leadCount = t.db
      .prepare('SELECT COUNT(*) AS count FROM leads')
      .get().count;

    const emailCount = t.db
      .prepare('SELECT COUNT(*) AS count FROM outbox')
      .get().count;

    assert.equal(leadCount, 1);
    assert.equal(emailCount, 1);
  } finally {
    await t.close();
  }
});
