import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { TiersService } from '../../../core/services/tiers.service';
import { Tier } from '../../../core/models/tier.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

@Component({
  selector: 'app-tier-threshold-edit-modal',
  imports: [ReactiveFormsModule, Modal, ModalFooter],
  templateUrl: './tier-threshold-edit-modal.html',
  styleUrl: './tier-threshold-edit-modal.scss',
})
export class TierThresholdEditModal implements OnInit {
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  private readonly fb = inject(FormBuilder);
  private readonly tiersService = inject(TiersService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  private tier1: Tier | null = null;
  private tier2: Tier | null = null;
  private tier3: Tier | null = null;

  readonly form = this.fb.group({
    tier1Min: [75, [Validators.required, Validators.min(1), Validators.max(100)]],
    tier2Min: [50, [Validators.required, Validators.min(0), Validators.max(99)]],
  });

  /** Live preview values for the "Final Classifications" card, reflecting unsaved form edits. */
  get tier1MinScore(): number {
    return this.form.get('tier1Min')?.value ?? 75;
  }

  get tier2MinScore(): number {
    return this.form.get('tier2Min')?.value ?? 50;
  }

  ngOnInit(): void {
    this.tiersService.list().subscribe({
      next: (tiers) => {
        this.tier1 = tiers.find((t) => t.level === 1) ?? null;
        this.tier2 = tiers.find((t) => t.level === 2) ?? null;
        this.tier3 = tiers.find((t) => t.level === 3) ?? null;
        this.form.setValue({
          tier1Min: this.tier1?.minScore ?? 75,
          tier2Min: this.tier2?.minScore ?? 50,
        });
        this.loading.set(false);
        if (!this.tier1 || !this.tier2) {
          this.errorMessage.set('Tier 1 and Tier 2 must be configured before editing thresholds.');
        }
      },
      error: () => {
        this.errorMessage.set('Failed to load tier configuration.');
        this.loading.set(false);
      },
    });
  }

  submit(): void {
    if (this.form.invalid || !this.tier1 || !this.tier2) {
      this.form.markAllAsTouched();
      return;
    }

    const { tier1Min, tier2Min } = this.form.getRawValue();
    if (tier2Min! >= tier1Min!) {
      this.errorMessage.set('The Tier 2 threshold must be lower than the Tier 1 threshold.');
      return;
    }

    this.errorMessage.set(null);
    this.saving.set(true);
    const requests = [
      this.tiersService.update(this.tier1.id, { minScore: tier1Min, maxScore: 100 }),
      this.tiersService.update(this.tier2.id, { minScore: tier2Min, maxScore: tier1Min! - 1 }),
    ];
    if (this.tier3) {
      requests.push(this.tiersService.update(this.tier3.id, { maxScore: tier2Min! - 1 }));
    }
    forkJoin(requests).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.emit();
      },
      error: () => {
        this.errorMessage.set('Failed to save tier thresholds.');
        this.saving.set(false);
      },
    });
  }

  close(): void {
    this.closed.emit();
  }
}
