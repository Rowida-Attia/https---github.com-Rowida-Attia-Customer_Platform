import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { forkJoin, map, catchError, of } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { PermissionsService } from '../services/permissions.service';
import { BusinessEntitiesService } from '../services/business-entities.service';
import { GroupsService } from '../services/groups.service';
import { canEditEntity, myGroupIds } from '../utils/group-access.util';

/**
 * Admins may always edit. Members and Customer Experience Group may only edit
 * a business entity that belongs to a group they're assigned to; everyone
 * else (e.g. CEO, CEO Office — module-level view-only) is redirected back to
 * the entity detail page.
 */
export const businessEntityEditGuard: CanActivateFn = (route) => {
  const authService = inject(AuthService);
  const permissions = inject(PermissionsService);
  const entitiesService = inject(BusinessEntitiesService);
  const groupsService = inject(GroupsService);
  const router = inject(Router);

  if (!authService.isAuthenticated()) {
    router.navigate(['/login']);
    return false;
  }

  if (!permissions.canEdit('businessEntities')) {
    router.navigate(['/business-entities', route.paramMap.get('id')!]);
    return false;
  }

  if (authService.isAdmin()) {
    return true;
  }

  const entityId = route.paramMap.get('id')!;
  const userId = authService.currentUser()?.id;

  return forkJoin({
    entity: entitiesService.get(entityId),
    groups: groupsService.list(),
  }).pipe(
    map(({ entity, groups }) => {
      const memberGroupIds = userId ? myGroupIds(groups, userId) : new Set<string>();
      const allowed = canEditEntity(entity, false, memberGroupIds);
      if (!allowed) {
        router.navigate(['/business-entities', entityId]);
      }
      return allowed;
    }),
    catchError(() => {
      router.navigate(['/business-entities']);
      return of(false);
    }),
  );
};
