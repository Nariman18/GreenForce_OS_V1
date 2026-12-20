import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission, User } from '@greenforce/shared';
import type { Request } from 'express';

export const IS_PUBLIC = 'isPublic';

/** Marks a route as reachable without a session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const REQUIRED_PERMISSIONS = 'requiredPermissions';

/** Restricts a route (or controller) to users whose role grants every listed permission; others get 403. */
export const RequirePermission = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

export type AuthenticatedRequest = Request & { user: User };

/** Injects the user resolved by the AuthGuard. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): User =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
