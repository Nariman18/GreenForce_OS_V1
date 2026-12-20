'use client';

import { isStaff, type Permission, type ProjectDetail } from '@greenforce/shared';
import { useMe } from './queries';

/** Whether the signed-in user's role grants a permission (UX only — the API enforces every permission). */
export function useCan(permission: Permission): boolean {
  const { data: user } = useMe();
  return user?.permissions.includes(permission) ?? false;
}

export function useIsStaff(): boolean {
  const { data: user } = useMe();
  return user ? isStaff(user.role) : false;
}

/**
 * Whether the current user may change this project right now, and why not. Mirrors the API: staff never edit,
 * clients need `project.edit`, and nobody edits while Green Wave reviews a locked snapshot (409).
 */
export function useProjectEditable(project: ProjectDetail | undefined): {
  editable: boolean;
  reason: string | null;
} {
  const canEdit = useCan('project.edit');
  const staff = useIsStaff();
  if (!project) return { editable: false, reason: null };
  if (staff) return { editable: false, reason: 'Green Wave staff review projects but do not edit them.' };
  if (!canEdit) return { editable: false, reason: 'Your role can view this project but not change it.' };
  if (project.review.locked) {
    return {
      editable: false,
      reason: `Read-only while Green Wave reviews submission #${project.review.current?.number}.`,
    };
  }
  return { editable: true, reason: null };
}
