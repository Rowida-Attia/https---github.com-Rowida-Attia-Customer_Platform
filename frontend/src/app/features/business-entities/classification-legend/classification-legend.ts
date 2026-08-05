import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { TiersService } from '../../../core/services/tiers.service';
import { Tier } from '../../../core/models/tier.model';

/**
 * Self-contained "Final Classifications" card. Loads its own tier configuration so it can be
 * rendered anywhere without depending on a parent list. Editing happens on /tiers only.
 */
@Component({
  selector: 'app-classification-legend',
  templateUrl: './classification-legend.html',
  styleUrl: './classification-legend.scss',
})
export class ClassificationLegend implements OnInit {
  private readonly tiersService = inject(TiersService);

  readonly tiers = signal<Tier[]>([]);
  readonly tier1 = computed(() => this.tiers().find((t) => t.level === 1) ?? null);
  readonly tier2 = computed(() => this.tiers().find((t) => t.level === 2) ?? null);
  readonly tier3 = computed(() => this.tiers().find((t) => t.level === 3) ?? null);

  readonly tier1MinScore = computed(() => this.tier1()?.minScore ?? 75);
  readonly tier2MinScore = computed(() => this.tier2()?.minScore ?? 50);

  readonly tier1Description = computed(
    () => this.tier1()?.description || 'Strategic Partner: direct contact from the CEO',
  );
  readonly tier2Description = computed(() => this.tier2()?.description || 'Advanced Partner');
  readonly tier3Description = computed(() => this.tier3()?.description || 'Emerging Partner');

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.tiersService.list().subscribe({
      next: (tiers) => this.tiers.set(tiers),
      error: () => {},
    });
  }
}
