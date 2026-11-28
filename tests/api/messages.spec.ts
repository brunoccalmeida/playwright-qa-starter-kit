import { expectFound, expectJson, expectStatus } from '../../src/api/expect-json.ts';
import {
  messageErrorsSchema,
  messageListSchema,
  messageSchema,
} from '../../src/api/message-api.ts';
import { successSchema } from '../../src/api/schemas.ts';
import { NEVER_ASSIGNED_ID, newMessage } from '../../src/data/factories.ts';
import { expect, knownIssue, test } from '../fixtures.ts';

test.describe('POST /ui-api/message', () => {
  test('accepts a valid message', async ({ messageApi, deleteMessageAfterTest }) => {
    const message = newMessage();
    const sent = deleteMessageAfterTest(message.name);

    const body = await expectJson(await messageApi.create(message), 200, successSchema);
    sent();

    expect(body.success).toBe(true);
  });

  test('rejects invalid fields with 400 and a plain list of errors', async ({ messageApi }) => {
    const message = { ...newMessage(), email: 'not-an-email', phone: '123', subject: 'Hi' };

    const errors = await expectJson(await messageApi.create(message), 400, messageErrorsSchema);

    expect(errors).toEqual(
      expect.arrayContaining([
        'must be a well-formed email address',
        'Phone must be between 11 and 21 characters.',
        'Subject must be between 5 and 100 characters.',
      ]),
    );
  });
});

test.describe('GET /ui-api/message', () => {
  test('lists the new message for an admin', async ({
    messageApi,
    deleteMessageAfterTest,
    adminToken,
  }) => {
    const message = newMessage();
    const sent = deleteMessageAfterTest(message.name);
    await expectJson(await messageApi.create(message), 200, successSchema);
    sent();

    const { messages } = await expectJson(
      await messageApi.list(adminToken),
      200,
      messageListSchema,
    );

    expect(messages).toContainEqual(
      expect.objectContaining({ name: message.name, subject: message.subject, read: false }),
    );
  });

  test(
    'requires authentication',
    knownIssue('KI-2', /Expected HTTP 401, received 200/),
    async ({ messageApi }) => {
      const response = await messageApi.list();

      test.fail();
      // The fixed response is unknown: assert only the status (not even JSON)
      await expectStatus(response, 401);
    },
  );
});

test.describe('GET /ui-api/message/{id}', () => {
  test('returns the full message', async ({ messageApi, deleteMessageAfterTest, adminToken }) => {
    const message = newMessage();
    const sent = deleteMessageAfterTest(message.name);
    await expectJson(await messageApi.create(message), 200, successSchema);
    sent();
    const { messages } = await expectJson(
      await messageApi.list(adminToken),
      200,
      messageListSchema,
    );
    const created = expectFound(messages, (m) => m.name === message.name, message.name);

    const response = await messageApi.get(created.id, adminToken);

    const body = await expectJson(response, 200, messageSchema);
    expect(body).toMatchObject(message);
  });

  test(
    'an unknown id is not found',
    knownIssue('KI-10', /received 500/),
    async ({ messageApi, adminToken }) => {
      // The 500 takes about 31 s (part of KI-10). Without the extra time the
      // test would time out, a failure that proves nothing about the bug.
      test.slow();

      test.fail();
      await expectStatus(await messageApi.get(NEVER_ASSIGNED_ID, adminToken), 404);
    },
  );
});

test.describe('DELETE /ui-api/message/{id}', () => {
  test(
    'answers an unknown id with 404, 200 or 204',
    knownIssue('KI-10', /received 500/),
    async ({ messageApi, adminToken }) => {
      test.fail();
      // A fix may answer 404 (Google AIP-135) or a success with no effect
      // (Microsoft REST API guidelines: 204), since RFC 9110 lets a repeated
      // DELETE's response differ: only the server error is the bug
      await expectStatus(await messageApi.delete(NEVER_ASSIGNED_ID, adminToken), [404, 200, 204]);
    },
  );

  test(
    'rejects an invalidated token with 401 or 403',
    knownIssue('KI-11', /received 500/),
    async ({ messageApi, deleteMessageAfterTest, adminToken, invalidatedToken }) => {
      const message = newMessage();
      const sent = deleteMessageAfterTest(message.name);
      await expectJson(await messageApi.create(message), 200, successSchema);
      sent();
      const { messages } = await expectJson(
        await messageApi.list(adminToken),
        200,
        messageListSchema,
      );
      const { id } = expectFound(messages, (m) => m.name === message.name, message.name);

      test.fail();
      // Status only, and either one: a fix that passes on the message service's
      // empty 403, or answers 401 as without a token, must be reported
      await expectStatus(await messageApi.delete(id, invalidatedToken), [401, 403]);
    },
  );
});
