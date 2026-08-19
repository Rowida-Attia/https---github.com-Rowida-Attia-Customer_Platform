import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { PermissionsService, PermissionAction, PermissionModule } from '../services/permissions.service';

/**
 * Generic route guard driven by the permission matrix — replaces the
 * purpose-built adminGuard/ceoGuard so new roles/modules don't need a new
 * guard written for them.
 */
export function permissionGuard(module: PermissionModule, action: PermissionAction): CanActivateFn {
  return () => {
    const authService = inject(AuthService);
    const permissions = inject(PermissionsService);
    const router = inject(Router);

    if (authService.isAuthenticated() && permissions.can(module, action)) {
      return true;
    }

    router.navigate(['/dashboard']);
    return false;
  };
}
