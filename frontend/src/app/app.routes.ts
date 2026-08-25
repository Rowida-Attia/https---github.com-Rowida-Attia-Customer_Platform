import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { permissionGuard } from './core/guards/permission.guard';
import { businessEntityEditGuard } from './core/guards/business-entity-edit.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'reports/entity/:id',
    loadComponent: () => import('./features/reports/entity-report/entity-report').then((m) => m.EntityReport),
    canActivate: [authGuard],
  },
  {
    path: 'reports/tier1',
    loadComponent: () => import('./features/reports/tier1-report/tier1-report').then((m) => m.Tier1Report),
    canActivate: [authGuard],
  },
  {
    path: '',
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'groups',
        loadComponent: () => import('./features/groups/groups').then((m) => m.Groups),
        canActivate: [permissionGuard('entityGroups', 'view')],
      },
      {
        path: 'business-entities',
        loadComponent: () =>
          import('./features/business-entities/business-entity-list/business-entity-list').then(
            (m) => m.BusinessEntityList,
          ),
      },
      {
        path: 'business-entities/:id/edit',
        loadComponent: () =>
          import('./features/business-entities/business-entity-edit/business-entity-edit').then(
            (m) => m.BusinessEntityEdit,
          ),
        canActivate: [businessEntityEditGuard],
      },
      {
        path: 'business-entities/:id',
        loadComponent: () =>
          import('./features/business-entities/business-entity-detail/business-entity-detail').then(
            (m) => m.BusinessEntityDetail,
          ),
      },
      {
        path: 'tiers',
        loadComponent: () => import('./features/tiers/tiers').then((m) => m.Tiers),
        canActivate: [permissionGuard('classificationSettings', 'view')],
      },
      {
        path: 'data-management',
        loadComponent: () =>
          import('./features/data-management/data-management').then((m) => m.DataManagement),
        canActivate: [permissionGuard('dataManagement', 'view')],
      },
      {
        path: 'users',
        loadComponent: () => import('./features/users/users').then((m) => m.Users),
        canActivate: [permissionGuard('users', 'view')],
      },
      {
        path: 'communications',
        loadComponent: () => import('./features/communications/communications').then((m) => m.Communications),
      },
      {
        path: 'tasks',
        loadComponent: () => import('./features/tasks/tasks').then((m) => m.Tasks),
        canActivate: [permissionGuard('tasks', 'view')],
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
