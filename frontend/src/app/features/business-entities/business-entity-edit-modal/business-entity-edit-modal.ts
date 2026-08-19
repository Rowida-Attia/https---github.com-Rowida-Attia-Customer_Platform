import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { TiersService } from '../../../core/services/tiers.service';
import { UsersService } from '../../../core/services/users.service';
import {
  BusinessEntity,
  BusinessEntityEditPayload,
  BusinessEntityType,
  calculateClassification,
} from '../../../core/models/business-entity.model';
import { Tier } from '../../../core/models/tier.model';
import { User } from '../../../core/models/user.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { classificationLabel, typeLabel } from '../entity-presentation.util';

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
  private readonly usersService = inject(UsersService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly entityName = signal('');
  readonly types: BusinessEntityType[] = ['END_USER', 'CLIENT', 'PARTNER'];
  readonly tiers = signal<Tier[]>([]);
  readonly elmAttendees = signal<User[]>([]);

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    type: ['CLIENT' as BusinessEntityType, [Validators.required]],
    accountOwnerId: [''],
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

  private readonly pointsValue = toSignal(this.form.controls.points.valueChanges, {
    initialValue: this.form.controls.points.value,
  });

  /** Drives which metric fields and title are shown. */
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

  readonly classificationPreview = computed(
    () => calculateClassification(this.pointsValue(), this.tiers()) ?? '—',
  );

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
      users: this.usersService.list().pipe(catchError(() => of([] as User[]))),
    }).subscribe({
      next: ({ entity, tiers, users }) => {
        this.tiers.set(tiers);
        this.elmAttendees.set(users);
        this.entityName.set(entity.name);
        this.form.setValue({
          name: entity.name,
          type: entity.type,
          accountOwnerId: entity.accountOwnerId ?? '',
          totalRevenue: entity.totalRevenue ?? null,
          successfulOpportunityRate: entity.successfulOpportunityRate ?? null,
          partnershipDurationMonths: entity.partnershipDurationMonths ?? null,
          strategicAlignment: entity.strategicAlignment ?? null,
          customerBudgetSize: entity.customerBudgetSize ?? null,
          points: entity.points ?? null,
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
    const type = raw.type!;
    const payload: Partial<BusinessEntityEditPayload> = {
      name: raw.name!,
      type,
      accountOwnerId: raw.accountOwnerId || null,
      totalRevenue: null,
      successfulOpportunityRate: null,
      partnershipDurationMonths: null,
      strategicAlignment: null,
      customerBudgetSize: null,
      points: raw.points,
      numberOfProductsInvolved: null,
      growthOpportunities: null,
      annualRenewalRate: null,
      paymentCommitment: null,
      productPortfolio: null,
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

    this.entitiesService.update(this.entityId, payload).subscribe({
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
