import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { LocaleService } from '../../core/services/locale.service';

interface NavItem {
  label: string;
  path: string;
  icon: string;
  adminOnly?: boolean;
  ceoOnly?: boolean;
}

interface NavCategory {
  label: string;
  items: NavItem[];
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    label: 'nav.overview',
    items: [{ label: 'nav.dashboard', path: '/dashboard', icon: 'pi pi-home' }],
  },
  {
    label: 'nav.customerManagement',
    items: [
      { label: 'nav.businessEntities', path: '/business-entities', icon: 'pi pi-building' },
      { label: 'nav.businessEntityGroups', path: '/groups', icon: 'pi pi-sitemap' },
    ],
  },
  {
    label: 'nav.engagement',
    items: [
      { label: 'nav.communications', path: '/communications', icon: 'pi pi-calendar' },
      { label: 'nav.tasks', path: '/tasks', icon: 'pi pi-check-square' },
      { label: 'nav.ceoOffice', path: '/ceo-office', icon: 'pi pi-inbox', ceoOnly: true },
    ],
  },
  {
    label: 'nav.administration',
    items: [{ label: 'nav.classificationSettings', path: '/tiers', icon: 'pi pi-th-large', adminOnly: true }],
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

  constructor(readonly auth: AuthService) {}

  visibleItems(items: NavItem[]): NavItem[] {
    return items.filter((item) => {
      if (item.adminOnly && !this.auth.isAdmin()) return false;
      if (item.ceoOnly && !this.auth.isCeo()) return false;
      return true;
    });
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
