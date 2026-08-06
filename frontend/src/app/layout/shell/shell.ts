import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

interface NavItem {
  label: string;
  path: string;
  icon: string;
  adminOnly?: boolean;
}

interface NavCategory {
  label: string;
  items: NavItem[];
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', path: '/dashboard', icon: 'pi pi-home' }],
  },
  {
    label: 'Customer Management',
    items: [
      { label: 'Business Entities', path: '/business-entities', icon: 'pi pi-building' },
      { label: 'Business Entity Groups', path: '/groups', icon: 'pi pi-sitemap' },
    ],
  },
  {
    label: 'Engagement',
    items: [
      { label: 'Communications', path: '/communications', icon: 'pi pi-calendar' },
      { label: 'Tasks', path: '/tasks', icon: 'pi pi-check-square' },
    ],
  },
  {
    label: 'Administration',
    items: [{ label: 'Classification Settings', path: '/tiers', icon: 'pi pi-th-large', adminOnly: true }],
  },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  readonly navCategories = NAV_CATEGORIES;

  constructor(readonly auth: AuthService) {}

  visibleItems(items: NavItem[]): NavItem[] {
    return items.filter((item) => !item.adminOnly || this.auth.isAdmin());
  }

  logout(): void {
    this.auth.logout();
  }
}
