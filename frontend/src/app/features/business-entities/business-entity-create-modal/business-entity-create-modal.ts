import { Component, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { TiersService } from '../../../core/services/tiers.service';
import {
  BusinessEntity,
  BusinessEntityType,
  calculateClassification,
  classificationHint,
} from '../../../core/models/business-entity.model';
import { Tier } from '../../../core/models/tier.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { typeLabel } from '../entity-presentation.util';

@Component({
  selector: 'app-business-entity-create-modal',
  imports: [ReactiveFormsModule, Modal, ModalFooter],
  templateUrl: './business-entity-create-modal.html',
  styleUrl: './business-entity-create-modal.scss',
})
export class BusinessEntityCreateModal implements OnInit {
  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<BusinessEntity>();

  private readonly fb = inject(FormBuilder);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly tiersService = inject(TiersService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly types: BusinessEntityType[] = ['END_USER', 'CLIENT', 'PARTNER'];
  readonly tiers = signal<Tier[]>([]);

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    type: ['CLIENT' as BusinessEntityType, [Validators.required]],
    phone: ['', [Validators.required]],
    totalRevenue: [null as number | null, [Validators.min(0)]],
    successfulOpportunityRate: [null as number | null, [Validators.min(0), Validators.max(100)]],
    partnershipDurationMonths: [null as number | null, [Validators.min(0)]],
    strategicAlignment: [null as number | null, [Validators.min(0), Validators.max(100)]],
    customerBudgetSize: [null as number | null, [Validators.min(0)]],
    points: [null as number | null, [Validators.min(0), Validators.max(100)]],
    satisfactionScore: [null as number | null, [Validators.min(0), Validators.max(100)]],
  });

  private readonly pointsValue = toSignal(this.form.controls.points.valueChanges, {
    initialValue: this.form.controls.points.value,
  });

  readonly classificationPreview = computed(
    () => calculateClassification(this.pointsValue(), this.tiers()) ?? '—',
  );
  readonly classificationHintText = computed(() => classificationHint(this.tiers()));

  ngOnInit(): void {
    this.tiersService.list().subscribe({
      next: (tiers) => this.tiers.set(tiers),
      error: () => {},
    });
  }

  readonly classificationBadgeClass = computed(() => {
    switch (this.classificationPreview()) {
      case 'Tier 1':
        return 'badge-success';
      case 'Tier 2':
        return 'badge-warning';
      case 'Tier 3':
        return 'badge-danger';
      default:
        return 'badge';
    }
  });

  typeLabel(type: BusinessEntityType): string {
    return typeLabel(type);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('Please complete the required fields before creating the business entity.');
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const raw = this.form.getRawValue();
    this.entitiesService
      .create({
        name: raw.name!,
        email: raw.email || null,
        type: raw.type!,
        phone: raw.phone || null,
        totalRevenue: raw.totalRevenue,
        successfulOpportunityRate: raw.successfulOpportunityRate,
        partnershipDurationMonths: raw.partnershipDurationMonths,
        strategicAlignment: raw.strategicAlignment,
        customerBudgetSize: raw.customerBudgetSize,
        points: raw.points,
        satisfactionScore: raw.satisfactionScore,
      })
      .subscribe({
        next: (entity) => {
          this.saving.set(false);
          this.created.emit(entity);
        },
        error: () => {
          this.errorMessage.set('Failed to create business entity.');
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
