import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { LocaleService } from '../../core/services/locale.service';
import { PermissionModule, PermissionsService } from '../../core/services/permissions.service';

interface NavItem {
  label: string;
  path: string;
  icon: string;
  module: PermissionModule;
}

interface NavCategory {
  label: string;
  items: NavItem[];
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    label: 'nav.overview',
    items: [{ label: 'nav.dashboard', path: '/dashboard', icon: 'pi pi-home', module: 'dashboard' }],
  },
  {
    label: 'nav.customerManagement',
    items: [
      { label: 'nav.businessEntities', path: '/business-entities', icon: 'pi pi-building', module: 'businessEntities' },
      { label: 'nav.businessEntityGroups', path: '/groups', icon: 'pi pi-sitemap', module: 'entityGroups' },
    ],
  },
  {
    label: 'nav.engagement',
    items: [
      { label: 'nav.communications', path: '/communications', icon: 'pi pi-calendar', module: 'communications' },
      { label: 'nav.tasks', path: '/tasks', icon: 'pi pi-check-square', module: 'tasks' },
    ],
  },
  {
    label: 'nav.administration',
    items: [
      { label: 'nav.elmMembers', path: '/users', icon: 'pi pi-users', module: 'users' },
      { label: 'nav.classificationSettings', path: '/tiers', icon: 'pi pi-th-large', module: 'classificationSettings' },
      { label: 'nav.dataManagement', path: '/data-management', icon: 'pi pi-database', module: 'dataManagement' },
    ],
  },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslateModule],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  readonly navCategories = NAV_CATEGORIES;
  readonly locale = inject(LocaleService);
  private readonly permissions = inject(PermissionsService);

  constructor(readonly auth: AuthService) {}

  visibleItems(items: NavItem[]): NavItem[] {
    return items.filter((item) => this.permissions.canView(item.module));
  }

  toggleLanguage(): void {
    this.locale.toggle();
  }

  roleLabel(role: string): string {
    return `presentation.role.${role.toLowerCase()}`;
  }

  logout(): void {
    this.auth.logout();
  }
}
