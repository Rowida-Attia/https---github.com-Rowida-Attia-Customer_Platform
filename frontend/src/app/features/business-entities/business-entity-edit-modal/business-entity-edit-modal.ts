import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { TiersService } from '../../../core/services/tiers.service';
import {
  BusinessEntity,
  BusinessEntityType,
  EntityRating,
  calculateClassification,
} from '../../../core/models/business-entity.model';
import { Tier } from '../../../core/models/tier.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { classificationLabel, typeLabel } from '../entity-presentation.util';
import { ratingLabel } from '../entity-fields.util';

@Component({
  selector: 'app-business-entity-edit-modal',
  imports: [ReactiveFormsModule, Modal, ModalFooter, TranslateModule],
  templateUrl: './business-entity-edit-modal.html',
  styleUrl: './business-entity-edit-modal.scss',
})
export class BusinessEntityEditModal implements OnInit {
  @Input({ required: true }) entityId!: string;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<BusinessEntity>();

  private readonly fb = inject(FormBuilder);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly tiersService = inject(TiersService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly entityName = signal('');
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
    strategicAlignment: [null as number | null, [Validators.min(0), Validators.max(10)]],
    customerBudgetSize: [null as number | null, [Validators.min(0)]],
    points: [null as number | null, [Validators.min(0), Validators.max(100)]],
    satisfactionScore: [null as number | null, [Validators.min(0), Validators.max(100)]],
    numberOfProductsInvolved: [null as number | null, [Validators.min(0)]],
    growthOpportunities: [null as number | null, [Validators.min(0)]],
    annualRenewalRate: [null as number | null, [Validators.min(0), Validators.max(100)]],
    paymentCommitment: [null as number | null, [Validators.min(0)]],
    productPortfolio: [null as number | null, [Validators.min(0)]],
  });

  private readonly pointsValue = toSignal(this.form.controls.points.valueChanges, {
    initialValue: this.form.controls.points.value,
  });

  /** Drives which metric fields are shown — see entities.create.performanceMetrics in the template. */
  readonly selectedType = toSignal(this.form.controls.type.valueChanges, {
    initialValue: this.form.controls.type.value,
  });

  readonly classificationPreview = computed(
    () => calculateClassification(this.pointsValue(), this.tiers()) ?? '—',
  );

  readonly helpParams = computed(() => {
    const tier1Min = this.tiers().find((t) => t.level === 1)?.minScore ?? 75;
    const tier2Min = this.tiers().find((t) => t.level === 2)?.minScore ?? 50;
    return { tier1Min, tier2Min, tier1Max: tier1Min - 1 };
  });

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

  ngOnInit(): void {
    this.refresh();
  }

  classificationLabel(classification: string): string {
    return classificationLabel(classification);
  }

  typeLabel(type: BusinessEntityType): string {
    return typeLabel(type);
  }

  refresh(): void {
    this.loading.set(true);
    forkJoin({
      entity: this.entitiesService.get(this.entityId),
      tiers: this.tiersService.list(),
    }).subscribe({
      next: ({ entity, tiers }) => {
        this.tiers.set(tiers);
        this.entityName.set(entity.name);
        this.form.setValue({
          name: entity.name,
          email: entity.email || '',
          type: entity.type,
          phone: entity.phone || '',
          totalRevenue: entity.totalRevenue ?? null,
          successfulOpportunityRate: entity.successfulOpportunityRate ?? null,
          partnershipDurationMonths: entity.partnershipDurationMonths ?? null,
          strategicAlignment: entity.strategicAlignment ?? null,
          customerBudgetSize: entity.customerBudgetSize ?? null,
          points: entity.points ?? null,
          satisfactionScore: entity.satisfactionScore ?? null,
          numberOfProductsInvolved: entity.numberOfProductsInvolved ?? null,
          growthOpportunities: entity.growthOpportunities ?? null,
          annualRenewalRate: entity.annualRenewalRate ?? null,
          paymentCommitment: entity.paymentCommitment ?? null,
          productPortfolio: entity.productPortfolio ?? null,
        });
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.entities.loadFailed');
        this.loading.set(false);
      },
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('common.validation.completeRequiredBeforeSaving');
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const raw = this.form.getRawValue();
    this.entitiesService
      .update(this.entityId, {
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
        numberOfProductsInvolved: raw.numberOfProductsInvolved,
        growthOpportunities: raw.growthOpportunities,
        annualRenewalRate: raw.annualRenewalRate,
        paymentCommitment: raw.paymentCommitment,
        productPortfolio: raw.productPortfolio,
      })
      .subscribe({
        next: (entity) => {
          this.saving.set(false);
          this.saved.emit(entity);
        },
        error: () => {
          this.errorMessage.set('errors.entities.saveFailed');
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
