import type { APIRequestContext, APIResponse } from '@playwright/test';
import { z } from 'zod';
import { authCookie } from './schemas.ts';

/** The list only carries a summary; the full message comes from GET by id. */
export const messageSummarySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  subject: z.string(),
  read: z.boolean(),
});
export const messageListSchema = z.object({ messages: z.array(messageSummarySchema) });
/** `Message` in the message service's OpenAPI (/api/message/v3/api-docs): no `read`, and the id is `messageid`. */
export const messageSchema = z.object({
  messageid: z.number().int().positive(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  subject: z.string(),
  description: z.string(),
});
/** Unlike the other resources, a 400 here is a bare array of messages. */
export const messageErrorsSchema = z.array(z.string());

export type NewMessage = {
  name: string;
  email: string;
  phone: string;
  subject: string;
  description: string;
};

/** Client for /ui-api/message. Sending is public; reading should need the admin token (KI-2). */
export class MessageApi {
  constructor(private readonly request: APIRequestContext) {}

  create(message: NewMessage): Promise<APIResponse> {
    return this.request.post('/ui-api/message', { data: message });
  }

  list(token?: string): Promise<APIResponse> {
    return this.request.get('/ui-api/message', { headers: authCookie(token) });
  }

  get(id: number, token: string): Promise<APIResponse> {
    return this.request.get(`/ui-api/message/${String(id)}`, { headers: authCookie(token) });
  }

  async delete(id: number, token: string): Promise<APIResponse> {
    const response = await this.request.delete(`/ui-api/message/${String(id)}`, {
      headers: authCookie(token),
    });
    if (response.ok()) {
      this.deleted.add(id);
    }
    return response;
  }

  /**
   * Whether this client deleted the message: tells a test's own delete from
   * one by the shared environment or another user.
   */
  hasDeleted(id: number): boolean {
    return this.deleted.has(id);
  }

  private readonly deleted = new Set<number>();
}
