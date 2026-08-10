import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { GroupsService } from '../../../core/services/groups.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import {
  BusinessEntity,
  BusinessEntityAudit,
  BusinessEntityBriefing,
  BusinessEntityType,
  EntityProductStatus,
  Product,
  RelationshipHealth,
} from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { canEditEntity, myGroupIds } from '../../../core/utils/group-access.util';
import {
  NARRATIVE_COLOR_HEX,
  NarrativeColor,
  formatNarrativeToHtml,
  htmlToNarrativeMarkup,
} from '../../../core/utils/narrative-rich-text.util';
import { BusinessEntityEditModal } from '../business-entity-edit-modal/business-entity-edit-modal';
import { BusinessEntityAssignGroupModal } from '../business-entity-assign-group-modal/business-entity-assign-group-modal';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { BusinessEntityAttendees } from '../business-entity-attendees/business-entity-attendees';
import { EntityTasksPanel } from '../entity-tasks-panel/entity-tasks-panel';
import {
  FieldHistoryEntry,
  HistoryFieldKey,
  buildFieldEntries,
  formatHistoryValue,
} from '../field-history.util';
import { EntityRowStyle, classificationLabel, rowStyleFor, typeLabel } from '../entity-presentation.util';
import {
  previousSnapshot,
  summarizeAudit,
  translateAuditSummary,
} from '../../../core/utils/audit-summary.util';
import {
  formatDeltaDays,
  formatSar,
  healthCopy,
  initialsFor,
  I18nLabel,
  ProfileMode,
  storeMode,
  tierPresentationFor,
} from '../profile-briefing.util';

interface FieldHistoryModalState {
  fieldLabelKey: string;
  entries: FieldHistoryEntry[];
}

type NarrativeSection = 'achievements' | 'challenges' | 'growth' | 'experience' | 'cadence';

type NarrativeKey =
  | 'achievementsEn'
  | 'achievementsAr'
  | 'challengesEn'
  | 'challengesAr'
  | 'growthEn'
  | 'growthAr'
  | 'experienceEn'
  | 'experienceAr'
  | 'cadenceEn'
  | 'cadenceAr';

@Component({
  selector: 'app-business-entity-detail',
  imports: [
    FormsModule,
    RouterLink,
    DatePipe,
    NgTemplateOutlet,
    TranslateModule,
    BusinessEntityEditModal,
    BusinessEntityAttendees,
    EntityTasksPanel,
    Modal,
    ModalFooter,
    BusinessEntityAssignGroupModal,
  ],
  templateUrl: './business-entity-detail.html',
  styleUrl: './business-entity-detail.scss',
})
export class BusinessEntityDetail implements OnInit {
  @ViewChild('narrativeEditorEl') narrativeEditorEl?: ElementRef<HTMLDivElement>;

  readonly entity = signal<BusinessEntity | null>(null);
  readonly briefing = signal<BusinessEntityBriefing | null>(null);
  readonly audits = signal<BusinessEntityAudit[]>([]);
  readonly allGroups = signal<Group[]>([]);
  readonly catalog = signal<Product[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly editModalOpen = signal(false);
  readonly assignGroupModalOpen = signal(false);
  readonly entityId: string;

  readonly historyModal = signal<FieldHistoryModalState | null>(null);

  // --- Verdict editing ---
  readonly verdictEditing = signal(false);
  readonly verdictDraft = signal('');

  // --- Narrative section editing ---
  readonly narrativeEditing = signal<NarrativeKey | null>(null);
  readonly narrativeColorOptions: NarrativeColor[] = ['blue', 'navy', 'green', 'orange', 'danger'];

  // --- Revenue editing ---
  readonly revenueEditing = signal(false);
  readonly revenueDraft = signal({ ytdYear: 0, ytdAmount: 0, priorYear: 0, priorYearAmount: 0 });

  // --- Product basket editing ---
  readonly addProductOpen = signal(false);
  readonly addProductForm = signal<{ productId: string; status: EntityProductStatus }>({
    productId: '',
    status: 'ACTIVE',
  });

  readonly saving = signal(false);
  /** Profile is Operator-only for now; Exec/Ops toggle is hidden. */
  readonly mode = signal<ProfileMode>('operator');

  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly groupsService = inject(GroupsService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly translate = inject(TranslateService);
  readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  constructor(route: ActivatedRoute) {
    this.entityId = route.snapshot.params['id'];
    storeMode('operator');
  }

  ngOnInit(): void {
    this.refresh();
  }

  isExecutive(): boolean {
    return false;
  }

  isOperator(): boolean {
    return true;
  }

  /** Print the briefing zones (rail + verdict + signals + narratives). */
  printBrief(): void {
    document.body.classList.add('printing-brief');
    const cleanup = (): void => {
      document.body.classList.remove('printing-brief');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  }

  refresh(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    forkJoin({
      entity: this.entitiesService.get(this.entityId),
      audits: this.entitiesService.getAudit(this.entityId),
      groups: this.groupsService.list(),
      briefing: this.entitiesService.getBriefing(this.entityId),
      catalog: this.entitiesService.listProductCatalog(),
    }).subscribe({
      next: ({ entity, audits, groups, briefing, catalog }) => {
        this.entity.set(entity);
        this.audits.set(audits);
        this.allGroups.set(groups);
        this.briefing.set(briefing);
        this.catalog.set(catalog);
        this.loading.set(false);
      },
      error: () => {
        this.entity.set(null);
        this.errorMessage.set('errors.entities.detailLoadFailed');
        this.loading.set(false);
      },
    });
  }

  // --- Presentation helpers ---

  rowStyle(entity: BusinessEntity): EntityRowStyle {
    return rowStyleFor(entity.type);
  }

  typeLabel(type: BusinessEntityType): string {
    return typeLabel(type);
  }

  classificationLabel(classification: string): string {
    return classificationLabel(classification);
  }

  tierPresentation() {
    return tierPresentationFor(this.entity()?.classification ?? null);
  }

  healthCopy(health: RelationshipHealth) {
    return healthCopy(health);
  }

  formatSar(amount: number | null | undefined): I18nLabel {
    return formatSar(amount);
  }

  initials(name: string | null | undefined): string {
    return initialsFor(name);
  }

  /** First attendee stands in as the "primary contact" shown on the identity rail. */
  primaryContact() {
    return this.entity()?.attendees?.[0] ?? null;
  }

  formatDeltaDays(days: number | null): I18nLabel {
    return formatDeltaDays(days);
  }

  isStale(days: number | null, thresholdDays: number): boolean {
    return days !== null && days > thresholdDays;
  }

  daysSince(iso: string | null | undefined): number | null {
    if (!iso) return null;
    return Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 60 * 60 * 1000));
  }

  canEdit(): boolean {
    const entity = this.entity();
    if (!entity) return false;
    const userId = this.auth.currentUser()?.id;
    const memberGroupIds = userId ? myGroupIds(this.allGroups(), userId) : new Set<string>();
    return canEditEntity(entity, this.auth.isAdmin(), memberGroupIds);
  }

  availableCatalogProducts(): Product[] {
    const usedIds = new Set(this.briefing()?.basket.products.map((p) => p.productId) ?? []);
    return this.catalog().filter((p) => !usedIds.has(p.id));
  }

  openAssignGroupModal(): void {
    this.assignGroupModalOpen.set(true);
  }

  closeAssignGroupModal(): void {
    this.assignGroupModalOpen.set(false);
  }

  onGroupAssigned(): void {
    this.assignGroupModalOpen.set(false);
    this.refresh();
  }

  describeChange(audit: BusinessEntityAudit): string {
    this.locale.locale();
    return translateAuditSummary(
      summarizeAudit(audit, previousSnapshot(audit, this.audits())),
      this.translate,
    );
  }

  /** Only show the history arrow once the value has actually changed at least once. */
  hasFieldHistory(field: HistoryFieldKey): boolean {
    const entity = this.entity();
    if (!entity) return false;
    return buildFieldEntries(entity, field, this.audits()).length > 1;
  }

  openHistory(field: HistoryFieldKey, fieldLabelKey: string): void {
    const entity = this.entity();
    if (!entity) return;
    const entries = buildFieldEntries(entity, field, this.audits());
    this.historyModal.set({ fieldLabelKey, entries });
  }

  closeHistory(): void {
    this.historyModal.set(null);
  }

  formatHistoryValue(value: unknown): string {
    return formatHistoryValue(value);
  }

  openEdit(): void {
    this.editModalOpen.set(true);
  }

  closeEdit(): void {
    this.editModalOpen.set(false);
  }

  onEditSaved(): void {
    this.editModalOpen.set(false);
    this.refresh();
  }

  // --- Verdict ---

  /** Active-locale CEO brief text (falls back to the other language if empty). */
  verdictText(): string {
    this.locale.locale();
    const brief = this.briefing()?.brief;
    if (!brief) return '';
    if (this.locale.locale() === 'ar') {
      return brief.verdictAr?.trim() || brief.verdictEn?.trim() || '';
    }
    return brief.verdictEn?.trim() || brief.verdictAr?.trim() || '';
  }

  private verdictField(): 'verdictEn' | 'verdictAr' {
    return this.locale.locale() === 'ar' ? 'verdictAr' : 'verdictEn';
  }

  startVerdictEdit(): void {
    this.verdictDraft.set(this.verdictText());
    this.verdictEditing.set(true);
  }

  cancelVerdictEdit(): void {
    this.verdictEditing.set(false);
  }

  saveVerdict(): void {
    this.saving.set(true);
    this.entitiesService.saveBrief(this.entityId, { [this.verdictField()]: this.verdictDraft().trim() || null }).subscribe({
      next: () => {
        this.saving.set(false);
        this.verdictEditing.set(false);
        this.refreshBriefingOnly();
      },
      error: () => {
        this.saving.set(false);
        this.errorMessage.set('errors.entities.verdictSaveFailed');
      },
    });
  }

  // --- Narrative sections ---

  /** Resolve achievements/challenges/… to the En or Ar brief field for the active UI language. */
  narrativeKey(section: NarrativeSection): NarrativeKey {
    this.locale.locale();
    const suffix = this.locale.locale() === 'ar' ? 'Ar' : 'En';
    return `${section}${suffix}` as NarrativeKey;
  }

  narrativeValue(section: NarrativeSection): string {
    this.locale.locale();
    const brief = this.briefing()?.brief;
    if (!brief) return '';
    const primary = brief[this.narrativeKey(section)] as string | null | undefined;
    if (primary?.trim()) return primary;
    const fallbackKey = `${section}${this.locale.locale() === 'ar' ? 'En' : 'Ar'}` as NarrativeKey;
    return (brief[fallbackKey] as string | null | undefined)?.trim() || '';
  }

  /** Safe HTML for narrative cards (bold, bullets, named colors). */
  narrativeHtml(section: NarrativeSection): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(formatNarrativeToHtml(this.narrativeValue(section)));
  }

  startNarrativeEdit(section: NarrativeSection): void {
    this.narrativeEditing.set(this.narrativeKey(section));
    // Wait for the contenteditable view to mount inside the ng-template outlet.
    setTimeout(() => this.hydrateNarrativeEditor(section));
  }

  cancelNarrativeEdit(): void {
    this.narrativeEditing.set(null);
  }

  saveNarrative(key: NarrativeKey | string): void {
    const narrativeKey = key as NarrativeKey;
    const html = this.narrativeEditorEl?.nativeElement.innerHTML ?? '';
    let markup = htmlToNarrativeMarkup(html);
    // Experience text replaces "Not reported" — keep it bold by default when plain.
    if (narrativeKey.startsWith('experience') && markup && !/\*\*[^*]+\*\*/.test(markup)) {
      markup = markup
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('- ')) return line;
          return `**${trimmed}**`;
        })
        .join('\n');
    }
    this.saving.set(true);
    this.entitiesService.saveBrief(this.entityId, { [narrativeKey]: markup || null }).subscribe({
      next: () => {
        this.saving.set(false);
        this.narrativeEditing.set(null);
        this.refreshBriefingOnly();
      },
      error: () => {
        this.saving.set(false);
        this.errorMessage.set('errors.entities.sectionSaveFailed');
      },
    });
  }

  formatBold(): void {
    this.runEditorCommand('bold');
  }

  formatBullet(): void {
    this.runEditorCommand('insertUnorderedList');
  }

  formatColor(color: NarrativeColor): void {
    this.focusNarrativeEditor();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('foreColor', false, NARRATIVE_COLOR_HEX[color]);
  }

  /** Localized product catalog label (Arabic name when UI is Arabic). */
  productName(product: Product): string {
    this.locale.locale();
    if (this.locale.locale() === 'ar') {
      return product.nameAr?.trim() || product.nameEn;
    }
    return product.nameEn;
  }

  private hydrateNarrativeEditor(section: NarrativeSection): void {
    const el = this.narrativeEditorEl?.nativeElement;
    if (!el) return;
    const html = formatNarrativeToHtml(this.narrativeValue(section));
    el.innerHTML = html || '<p><br></p>';
    el.focus();
  }

  private focusNarrativeEditor(): void {
    this.narrativeEditorEl?.nativeElement.focus();
  }

  private runEditorCommand(command: string): void {
    this.focusNarrativeEditor();
    document.execCommand(command);
  }

  // --- Revenue ---

  startRevenueEdit(): void {
    const revenue = this.briefing()?.revenue;
    const currentYear = new Date().getFullYear();
    this.revenueDraft.set({
      ytdYear: revenue?.ytdYear ?? currentYear,
      ytdAmount: revenue?.ytdAmount ?? 0,
      priorYear: revenue?.priorYear ?? currentYear - 1,
      priorYearAmount: revenue?.priorYearAmount ?? 0,
    });
    this.revenueEditing.set(true);
  }

  cancelRevenueEdit(): void {
    this.revenueEditing.set(false);
  }

  saveRevenue(): void {
    this.saving.set(true);
    this.entitiesService.saveRevenue(this.entityId, this.revenueDraft()).subscribe({
      next: () => {
        this.saving.set(false);
        this.revenueEditing.set(false);
        this.refreshBriefingOnly();
      },
      error: () => {
        this.saving.set(false);
        this.errorMessage.set('errors.entities.revenueSaveFailed');
      },
    });
  }

  // --- Product basket ---

  startAddProduct(): void {
    const firstAvailable = this.availableCatalogProducts()[0];
    this.addProductForm.set({ productId: firstAvailable?.id ?? '', status: 'ACTIVE' });
    this.addProductOpen.set(true);
  }

  cancelAddProduct(): void {
    this.addProductOpen.set(false);
  }

  submitAddProduct(): void {
    const form = this.addProductForm();
    if (!form.productId) return;
    this.saving.set(true);
    this.entitiesService.upsertEntityProduct(this.entityId, form).subscribe({
      next: () => {
        this.saving.set(false);
        const firstAvailable = this.availableCatalogProducts().find((p) => p.id !== form.productId);
        this.addProductForm.set({ productId: firstAvailable?.id ?? '', status: 'ACTIVE' });
        this.refreshBriefingOnly();
      },
      error: () => {
        this.saving.set(false);
        this.errorMessage.set('errors.entities.productAddFailed');
      },
    });
  }

  setProductStatus(productId: string, status: EntityProductStatus): void {
    this.entitiesService.upsertEntityProduct(this.entityId, { productId, status }).subscribe({
      next: () => this.refreshBriefingOnly(),
      error: () => this.errorMessage.set('errors.entities.productStatusFailed'),
    });
  }

  removeProduct(productId: string): void {
    this.entitiesService.removeEntityProduct(this.entityId, productId).subscribe({
      next: () => this.refreshBriefingOnly(),
      error: () => this.errorMessage.set('errors.entities.productRemoveFailed'),
    });
  }

  private refreshBriefingOnly(): void {
    this.entitiesService.getBriefing(this.entityId).subscribe({
      next: (briefing) => this.briefing.set(briefing),
    });
  }
}
