import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { GroupsService } from '../../../core/services/groups.service';
import { TiersService } from '../../../core/services/tiers.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  BusinessEntityType,
  calculateClassification,
  classificationHint,
} from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { Tier } from '../../../core/models/tier.model';
import { typeLabel as formatTypeLabel } from '../entity-presentation.util';

@Component({
  selector: 'app-business-entity-edit',
  imports: [ReactiveFormsModule, FormsModule, RouterLink],
  templateUrl: './business-entity-edit.html',
  styleUrl: './business-entity-edit.scss',
})
export class BusinessEntityEdit implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly groupsService = inject(GroupsService);
  private readonly tiersService = inject(TiersService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);

  readonly entityId: string;
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly entityName = signal('');
  readonly types: BusinessEntityType[] = ['END_USER', 'CLIENT', 'PARTNER'];

  readonly entityGroups = signal<{ id: string; name: string }[]>([]);
  readonly allGroups = signal<Group[]>([]);
  readonly selectedGroupId = signal('');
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
  });

  private readonly pointsValue = toSignal(this.form.controls.points.valueChanges, {
    initialValue: this.form.controls.points.value,
  });

  readonly classificationPreview = computed(
    () => calculateClassification(this.pointsValue(), this.tiers()) ?? '—',
  );
  readonly classificationHintText = computed(() => classificationHint(this.tiers()));

  constructor() {
    this.entityId = this.route.snapshot.params['id'];
  }

  ngOnInit(): void {
    this.loading.set(true);
    this.refresh();
  }

  typeLabel(type: BusinessEntityType): string {
    return formatTypeLabel(type);
  }

  refresh(): void {
    forkJoin({
      entity: this.entitiesService.get(this.entityId),
      groups: this.groupsService.list(),
      tiers: this.tiersService.list(),
    }).subscribe({
      next: ({ entity, groups, tiers }) => {
        this.entityName.set(entity.name);
        this.entityGroups.set(entity.groups);
        this.allGroups.set(groups);
        this.tiers.set(tiers);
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
        });
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load business entity.');
        this.loading.set(false);
      },
    });
  }

  availableGroups(): Group[] {
    const assignedIds = new Set(this.entityGroups().map((g) => g.id));
    return this.allGroups().filter((g) => !assignedIds.has(g.id));
  }

  assignGroup(): void {
    if (!this.selectedGroupId()) return;
    this.entitiesService.assignToGroup(this.entityId, this.selectedGroupId()).subscribe({
      next: (entity) => {
        this.entityGroups.set(entity.groups);
        this.selectedGroupId.set('');
      },
      error: () => this.errorMessage.set('Failed to assign group.'),
    });
  }

  unassignGroup(groupId: string): void {
    this.entitiesService.unassignFromGroup(this.entityId, groupId).subscribe({
      next: (entity) => this.entityGroups.set(entity.groups),
      error: () => this.errorMessage.set('Failed to unassign group.'),
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('Please complete the required fields before saving.');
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
      })
      .subscribe({
        next: () => this.router.navigate(['/business-entities', this.entityId]),
        error: () => {
          this.errorMessage.set('Failed to save business entity.');
          this.saving.set(false);
        },
      });
  }

  cancel(): void {
    this.router.navigate(['/business-entities', this.entityId]);
  }
}
