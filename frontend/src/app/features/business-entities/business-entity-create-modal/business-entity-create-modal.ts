import { Component, DestroyRef, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { ScoringCriteriaService } from '../../../core/services/scoring-criteria.service';
import { UsersService } from '../../../core/services/users.service';
import {
  BusinessEntity,
  BusinessEntityType,
  computeWeightedPoints,
} from '../../../core/models/business-entity.model';
import { ScoringCriterion } from '../../../core/models/scoring-criterion.model';
import { User } from '../../../core/models/user.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { TypePicker } from '../../../shared/components/type-picker/type-picker';
import { UserPicker } from '../../../shared/components/user-picker/user-picker';

@Component({
  selector: 'app-business-entity-create-modal',
  imports: [ReactiveFormsModule, Modal, ModalFooter, TranslateModule, UserPicker, TypePicker],
  templateUrl: './business-entity-create-modal.html',
  styleUrl: './business-entity-create-modal.scss',
})
export class BusinessEntityCreateModal implements OnInit {
  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<BusinessEntity>();

  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly scoringCriteriaService = inject(ScoringCriteriaService);
  private readonly usersService = inject(UsersService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly elmAttendees = signal<User[]>([]);
  readonly scoringCriteria = signal<ScoringCriterion[]>([]);

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    type: ['CLIENT' as BusinessEntityType, [Validators.required]],
    accountOwnerId: [''],
    keyDecisionMaker: [''],
    keyDecisionMakerPosition: [''],
    totalRevenue: [null as number | null, [Validators.min(0)]],
    successfulOpportunityRate: [null as number | null, [Validators.min(0), Validators.max(100)]],
    partnershipDurationMonths: [null as number | null, [Validators.min(0)]],
    strategicAlignment: [null as number | null, [Validators.min(0), Validators.max(10)]],
    customerBudgetSize: [null as number | null, [Validators.min(0)]],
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

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly pointsPreview = computed(() => computeWeightedPoints(this.formValue(), this.scoringCriteria()));

  readonly pointsDisplay = computed(() => {
    const points = this.pointsPreview();
    return points === null ? '—' : String(points);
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
    this.usersService.list().subscribe({
      next: (users) => this.elmAttendees.set(users),
      error: () => this.errorMessage.set('errors.entities.elmAttendeesLoadFailed'),
    });
    this.scoringCriteriaService.list().subscribe({
      next: (res) => this.scoringCriteria.set(res.criteria),
      error: () => this.scoringCriteria.set([]),
    });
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
      numberOfProductsInvolved: null,
      growthOpportunities: null,
      annualRenewalRate: null,
      paymentCommitment: null,
      productPortfolio: null,
    });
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
      accountOwnerId: raw.accountOwnerId || null,
      totalRevenue: null as number | null,
      successfulOpportunityRate: null as number | null,
      partnershipDurationMonths: null as number | null,
      strategicAlignment: null as number | null,
      customerBudgetSize: null as number | null,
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
      .pipe(switchMap((entity) => this.saveKeyDecisionMaker(entity)))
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

  private saveKeyDecisionMaker(entity: BusinessEntity): Observable<BusinessEntity> {
    const name = this.form.controls.keyDecisionMaker.value?.trim();
    if (!name) return of(entity);
    const position = this.form.controls.keyDecisionMakerPosition.value?.trim() || null;
    return this.entitiesService.createAttendee(entity.id, { name, position }).pipe(
      map(() => entity),
      catchError(() => of(entity)),
    );
  }

  close(): void {
    this.closed.emit();
  }
}
