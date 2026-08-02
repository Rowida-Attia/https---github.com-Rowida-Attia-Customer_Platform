import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { TiersService } from '../../../core/services/tiers.service';
import { Tier } from '../../../core/models/tier.model';
import { TierThresholdEditModal } from '../tier-threshold-edit-modal/tier-threshold-edit-modal';

/**
 * Self-contained "Final Classifications" card. Loads its own tier configuration so it can be
 * rendered anywhere (e.g. always-visible on the dashboard) without depending on a parent list.
 */
@Component({
  selector: 'app-classification-legend',
  imports: [TierThresholdEditModal],
  templateUrl: './classification-legend.html',
  styleUrl: './classification-legend.scss',
})
export class ClassificationLegend implements OnInit {
  /** Hide the built-in "Edit" button/modal when editing is handled elsewhere on the page. */
  @Input() showEditButton = true;

  private readonly tiersService = inject(TiersService);
  readonly auth = inject(AuthService);

  readonly tiers = signal<Tier[]>([]);
  readonly tier1MinScore = computed(() => this.tiers().find((t) => t.level === 1)?.minScore ?? 75);
  readonly tier2MinScore = computed(() => this.tiers().find((t) => t.level === 2)?.minScore ?? 50);

  readonly showTierThresholdModal = signal(false);

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.tiersService.list().subscribe({
      next: (tiers) => this.tiers.set(tiers),
      error: () => {},
    });
  }

  editTiers(): void {
    this.showTierThresholdModal.set(true);
  }

  closeTierThresholdModal(): void {
    this.showTierThresholdModal.set(false);
  }

  onTierThresholdSaved(): void {
    this.showTierThresholdModal.set(false);
    this.refresh();
  }
}
