import { Component, DestroyRef, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import {
  BusinessEntity,
  BusinessEntityType,
} from '../../../core/models/business-entity.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { typeLabel } from '../entity-presentation.util';

@Component({
  selector: 'app-business-entity-create-modal',
  imports: [ReactiveFormsModule, Modal, ModalFooter, TranslateModule],
  templateUrl: './business-entity-create-modal.html',
  styleUrl: './business-entity-create-modal.scss',
})
export class BusinessEntityCreateModal implements OnInit {
  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<BusinessEntity>();

  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly entitiesService = inject(BusinessEntitiesService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly types: BusinessEntityType[] = ['END_USER', 'CLIENT', 'PARTNER'];

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    type: ['CLIENT' as BusinessEntityType, [Validators.required]],
    totalRevenue: [null as number | null, [Validators.min(0)]],
    successfulOpportunityRate: [null as number | null, [Validators.min(0), Validators.max(100)]],
    partnershipDurationMonths: [null as number | null, [Validators.min(0)]],
    strategicAlignment: [null as number | null, [Validators.min(0), Validators.max(10)]],
    customerBudgetSize: [null as number | null, [Validators.min(0)]],
    points: [null as number | null, [Validators.min(0), Validators.max(100)]],
    numberOfProductsInvolved: [null as number | null, [Validators.min(0)]],
    growthOpportunities: [null as number | null, [Validators.min(0)]],
    annualRenewalRate: [null as number | null, [Validators.min(0), Validators.max(100)]],
    paymentCommitment: [null as number | null, [Validators.min(0)]],
    productPortfolio: [null as number | null, [Validators.min(0)]],
  });

  /** Drives which metric fields are shown — see entities.create.performanceMetrics in the template. */
  readonly selectedType = toSignal(this.form.controls.type.valueChanges, {
    initialValue: this.form.controls.type.value,
  });

  readonly performanceMetricsTitleKey = computed(() => {
    switch (this.selectedType()) {
      case 'PARTNER':
        return 'entities.create.performancePartnerMetrics';
      case 'END_USER':
        return 'entities.create.performanceEndUserMetrics';
      default:
        return 'entities.create.performanceClientMetrics';
    }
  });

  ngOnInit(): void {
    this.form.controls.type.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.resetMetricFields();
    });
  }

  private resetMetricFields(): void {
    this.form.patchValue({
      totalRevenue: null,
      successfulOpportunityRate: null,
      partnershipDurationMonths: null,
      strategicAlignment: null,
      customerBudgetSize: null,
      points: null,
      numberOfProductsInvolved: null,
      growthOpportunities: null,
      annualRenewalRate: null,
      paymentCommitment: null,
      productPortfolio: null,
    });
  }

  typeLabel(type: BusinessEntityType): string {
    return typeLabel(type);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('common.validation.completeRequiredBeforeCreating');
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const raw = this.form.getRawValue();
    const type = raw.type!;
    const payload = {
      name: raw.name!,
      email: null,
      type,
      phone: null,
      totalRevenue: null as number | null,
      successfulOpportunityRate: null as number | null,
      partnershipDurationMonths: null as number | null,
      strategicAlignment: null as number | null,
      customerBudgetSize: null as number | null,
      points: raw.points,
      numberOfProductsInvolved: null as number | null,
      growthOpportunities: null as number | null,
      annualRenewalRate: null as number | null,
      paymentCommitment: null as number | null,
      productPortfolio: null as number | null,
    };

    switch (type) {
      case 'PARTNER':
        payload.totalRevenue = raw.totalRevenue;
        payload.numberOfProductsInvolved = raw.numberOfProductsInvolved;
        payload.strategicAlignment = raw.strategicAlignment;
        payload.partnershipDurationMonths = raw.partnershipDurationMonths;
        payload.growthOpportunities = raw.growthOpportunities;
        break;
      case 'END_USER':
        payload.totalRevenue = raw.totalRevenue;
        payload.annualRenewalRate = raw.annualRenewalRate;
        payload.paymentCommitment = raw.paymentCommitment;
        payload.productPortfolio = raw.productPortfolio;
        break;
      default:
        payload.totalRevenue = raw.totalRevenue;
        payload.successfulOpportunityRate = raw.successfulOpportunityRate;
        payload.partnershipDurationMonths = raw.partnershipDurationMonths;
        payload.strategicAlignment = raw.strategicAlignment;
        payload.customerBudgetSize = raw.customerBudgetSize;
        break;
    }

    this.entitiesService
      .create(payload)
      .subscribe({
        next: (entity) => {
          this.saving.set(false);
          this.created.emit(entity);
        },
        error: () => {
          this.errorMessage.set('errors.entities.createFailed');
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
