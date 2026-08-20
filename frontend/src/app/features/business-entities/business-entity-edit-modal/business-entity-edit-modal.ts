import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { ScoringCriteriaService } from '../../../core/services/scoring-criteria.service';
import { UsersService } from '../../../core/services/users.service';
import {
  BusinessEntity,
  BusinessEntityEditPayload,
  BusinessEntityType,
  computeWeightedPoints,
} from '../../../core/models/business-entity.model';
import { ScoringCriterion } from '../../../core/models/scoring-criterion.model';
import { User } from '../../../core/models/user.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { TypePicker } from '../../../shared/components/type-picker/type-picker';
import { UserPicker } from '../../../shared/components/user-picker/user-picker';

@Component({
  selector: 'app-business-entity-edit-modal',
  imports: [ReactiveFormsModule, Modal, ModalFooter, TranslateModule, UserPicker, TypePicker],
  templateUrl: './business-entity-edit-modal.html',
  styleUrl: './business-entity-edit-modal.scss',
})
export class BusinessEntityEditModal implements OnInit {
  @Input({ required: true }) entityId!: string;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<BusinessEntity>();

  private readonly fb = inject(FormBuilder);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly scoringCriteriaService = inject(ScoringCriteriaService);
  private readonly usersService = inject(UsersService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly entityName = signal('');
  readonly elmAttendees = signal<User[]>([]);
  readonly scoringCriteria = signal<ScoringCriterion[]>([]);
  private readonly storedPoints = signal<number | null>(null);
  private readonly primaryAttendeeId = signal<string | null>(null);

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

  /** Drives which metric fields and title are shown. */
  readonly selectedType = toSignal(this.form.controls.type.valueChanges, {
    initialValue: this.form.controls.type.value,
  });

  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly pointsPreview = computed(() => computeWeightedPoints(this.formValue(), this.scoringCriteria()));

  readonly pointsDisplay = computed(() => {
    const points = this.pointsPreview() ?? this.storedPoints();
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
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    forkJoin({
      entity: this.entitiesService.get(this.entityId),
      scoring: this.scoringCriteriaService.list().pipe(
        catchError(() => of({ criteria: [] as ScoringCriterion[], activeWeightTotal: 0, metricKeys: [] })),
      ),
      users: this.usersService.list().pipe(catchError(() => of([] as User[]))),
    }).subscribe({
      next: ({ entity, scoring, users }) => {
        this.scoringCriteria.set(scoring.criteria);
        this.elmAttendees.set(users);
        this.entityName.set(entity.name);
        this.storedPoints.set(entity.points ?? null);
        const kdm = entity.attendees?.[0] ?? null;
        this.primaryAttendeeId.set(kdm?.id ?? null);
        this.form.setValue({
          name: entity.name,
          type: entity.type,
          accountOwnerId: entity.accountOwnerId ?? '',
          keyDecisionMaker: kdm?.name ?? '',
          keyDecisionMakerPosition: kdm?.position ?? '',
          totalRevenue: entity.totalRevenue ?? null,
          successfulOpportunityRate: entity.successfulOpportunityRate ?? null,
          partnershipDurationMonths: entity.partnershipDurationMonths ?? null,
          strategicAlignment: entity.strategicAlignment ?? null,
          customerBudgetSize: entity.customerBudgetSize ?? null,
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

    this.entitiesService
      .update(this.entityId, payload)
      .pipe(switchMap((entity) => this.saveKeyDecisionMaker(entity)))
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

  private saveKeyDecisionMaker(entity: BusinessEntity): Observable<BusinessEntity> {
    const name = this.form.controls.keyDecisionMaker.value?.trim();
    const position = this.form.controls.keyDecisionMakerPosition.value?.trim() || null;
    const attendeeId = this.primaryAttendeeId();
    if (!name) return of(entity);

    const request = attendeeId
      ? this.entitiesService.updateAttendee(entity.id, attendeeId, { name, position })
      : this.entitiesService.createAttendee(entity.id, { name, position });

    return request.pipe(
      map(() => entity),
      catchError(() => of(entity)),
    );
  }

  close(): void {
    this.closed.emit();
  }
}
