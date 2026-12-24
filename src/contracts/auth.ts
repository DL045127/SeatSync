import { z } from "zod";

export const instanceSchema = z.uuid().transform(value => value.toLowerCase());
export const emailSchema = z.string().trim().min(1).max(254)
  .regex(/^[\x21-\x7e]+$/).pipe(z.email()).transform(value => value.toLowerCase());
export const emailRequestSchema = z.strictObject({
  email: emailSchema,
  expectedInstance: instanceSchema.nullable(),
  resendChallengeId: instanceSchema.optional(),
});
export const emailVerifySchema = z.strictObject({
  email: emailSchema,
  challengeId: instanceSchema,
  code: z.string().regex(/^\d{6}$/),
  expectedInstance: instanceSchema.nullable(),
  attemptId: instanceSchema,
});
export const expectedSessionSchema = z.strictObject({ expectedInstance: instanceSchema });

export interface OrganizerIdentity { id: string; email: string }
export interface SessionInfo {
  user: OrganizerIdentity;
  instance: string;
  attemptId: string;
  expiresAt: string;
}
