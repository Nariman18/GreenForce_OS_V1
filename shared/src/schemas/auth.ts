import { z } from 'zod';
import { PERMISSIONS, ROLES } from '../constants/access.js';
import { IdSchema } from './common.js';

export const LoginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserSchema = z.object({
  id: IdSchema,
  email: z.email(),
  name: z.string(),
  role: z.enum(ROLES),
  organization: z.object({ id: IdSchema, name: z.string(), kind: z.enum(['CLIENT', 'GREEN_WAVE']) }),
  /** Convenience for the UI; the API checks permissions itself on every request. */
  permissions: z.array(z.enum(PERMISSIONS)),
});
export type User = z.infer<typeof UserSchema>;
