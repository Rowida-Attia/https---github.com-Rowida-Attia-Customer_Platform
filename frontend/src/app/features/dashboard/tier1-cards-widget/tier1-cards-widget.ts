import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { DashboardService } from '../../../core/services/dashboard.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Tier1Card } from '../../../core/models/summary-card.model';

@Component({
  selector: 'app-tier1-cards-widget',
  imports: [DatePipe, RouterLink, TranslateModule],
  templateUrl: './tier1-cards-widget.html',
  styleUrl: './tier1-cards-widget.scss',
})
export class Tier1CardsWidget implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  readonly locale = inject(LocaleService);

  readonly cards = signal<Tier1Card[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.dashboardService.getTier1Cards().subscribe({
      next: (cards) => {
        this.cards.set(cards);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.dashboard.tier1LoadFailed');
        this.loading.set(false);
      },
    });
  }
}
