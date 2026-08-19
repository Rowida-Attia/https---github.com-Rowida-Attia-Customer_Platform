import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { GroupsService } from '../../../core/services/groups.service';
import { AuthService } from '../../../core/services/auth.service';
import { PermissionsService } from '../../../core/services/permissions.service';
import { LocaleService } from '../../../core/services/locale.service';
import {
  BusinessEntity,
  BusinessEntityAudit,
  BusinessEntityBriefing,
  BusinessEntityType,
  Product,
  RelationshipHealth,
  RevenuePeriod,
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
import {
  AuditDiffRow,
  ComponentHistoryKey,
  buildAuditDiffRows,
  buildComponentHistoryEntries,
} from '../audit-diff.util';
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

type NarrativeSection = 'achievements' | 'challenges' | 'growth' | 'experience' | 'cadence' | 'engagement';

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
  | 'cadenceAr'
  | 'engagementEn'
  | 'engagementAr';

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
export class BusinessEntityDetail implements OnInit, OnDestroy {
  @ViewChild('narrativeEditorEl') narrativeEditorEl?: ElementRef<HTMLDivElement>;

  readonly entity = signal<BusinessEntity | null>(null);
  readonly briefing = signal<BusinessEntityBriefing | null>(null);
  readonly audits = signal<BusinessEntityAudit[]>([]);
  readonly allGroups = signal<Group[]>([]);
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

  // --- Revenue history (all last years) ---
  readonly revenueHistoryOpen = signal(false);
  readonly revenueHistory = signal<RevenuePeriod[]>([]);
  readonly revenuePeriodEditing = signal<RevenuePeriod | null>(null);
  readonly revenuePeriodAmountDraft = signal(0);
  readonly revenuePeriodAdding = signal(false);
  readonly revenuePeriodYearDraft = signal<number | null>(null);
  readonly revenuePeriodAddError = signal<string | null>(null);

  readonly saving = signal(false);
  readonly logoObjectUrl = signal<string | null>(null);
  readonly logoBusy = signal(false);
  /** Profile is Operator-only for now; Exec/Ops toggle is hidden. */
  readonly mode = signal<ProfileMode>('operator');

  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly groupsService = inject(GroupsService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly translate = inject(TranslateService);
  readonly auth = inject(AuthService);
  readonly permissions = inject(PermissionsService);
  readonly locale = inject(LocaleService);

  constructor(route: ActivatedRoute) {
    this.entityId = route.snapshot.params['id'];
    storeMode('operator');
  }

  ngOnInit(): void {
    this.refresh();
  }

  ngOnDestroy(): void {
    this.revokeLogoUrl();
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
    }).subscribe({
      next: ({ entity, audits, groups, briefing }) => {
        this.entity.set(entity);
        this.audits.set(audits);
        this.allGroups.set(groups);
        this.briefing.set(briefing);
        this.loading.set(false);
        this.loadLogoPreview(entity);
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

  onLogoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.canEdit()) return;
    if (file.size > 5 * 1024 * 1024) {
      this.errorMessage.set('errors.entities.logoUploadFailed');
      return;
    }

    this.logoBusy.set(true);
    this.errorMessage.set(null);
    this.entitiesService.uploadLogo(this.entityId, file).subscribe({
      next: (entity) => {
        this.entity.set(entity);
        this.logoBusy.set(false);
        this.loadLogoPreview(entity);
      },
      error: () => {
        this.logoBusy.set(false);
        this.errorMessage.set('errors.entities.logoUploadFailed');
      },
    });
  }

  removeLogo(): void {
    if (!this.canEdit() || this.logoBusy()) return;
    this.logoBusy.set(true);
    this.errorMessage.set(null);
    this.entitiesService.deleteLogo(this.entityId).subscribe({
      next: (entity) => {
        this.entity.set(entity);
        this.logoBusy.set(false);
        this.revokeLogoUrl();
      },
      error: () => {
        this.logoBusy.set(false);
        this.errorMessage.set('errors.entities.logoRemoveFailed');
      },
    });
  }

  private loadLogoPreview(entity: BusinessEntity): void {
    this.revokeLogoUrl();
    if (!entity.logoUrl) return;
    this.entitiesService.getLogoBlob(entity.id).subscribe({
      next: (blob) => this.logoObjectUrl.set(URL.createObjectURL(blob)),
      error: () => this.logoObjectUrl.set(null),
    });
  }

  private revokeLogoUrl(): void {
    const current = this.logoObjectUrl();
    if (current) URL.revokeObjectURL(current);
    this.logoObjectUrl.set(null);
  }

  canEdit(): boolean {
    if (!this.permissions.canEdit('businessEntities')) return false;
    const entity = this.entity();
    if (!entity) return false;
    const userId = this.auth.currentUser()?.id;
    const memberGroupIds = userId ? myGroupIds(this.allGroups(), userId) : new Set<string>();
    return canEditEntity(entity, this.auth.isAdmin(), memberGroupIds);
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

  /** Flattened audit rows with Previous / Updated columns (locale-aware). */
  auditDiffRows(): AuditDiffRow[] {
    this.locale.locale();
    return buildAuditDiffRows(this.audits(), this.translate);
  }

  /** Only show the history arrow once the value has actually changed at least once. */
  hasFieldHistory(field: HistoryFieldKey): boolean {
    const entity = this.entity();
    if (!entity) return false;
    return buildFieldEntries(entity, field, this.audits()).length > 1;
  }

  hasComponentHistory(key: ComponentHistoryKey): boolean {
    return buildComponentHistoryEntries(key, this.audits()).length > 1;
  }

  /** History for the active-locale narrative/verdict field. */
  hasNarrativeHistory(section: NarrativeSection | 'verdict'): boolean {
    if (section === 'verdict') {
      return this.hasComponentHistory(this.verdictField());
    }
    return this.hasComponentHistory(this.narrativeKey(section) as ComponentHistoryKey);
  }

  openHistory(field: HistoryFieldKey, fieldLabelKey: string): void {
    const entity = this.entity();
    if (!entity) return;
    const entries = buildFieldEntries(entity, field, this.audits());
    this.historyModal.set({ fieldLabelKey, entries });
  }

  openComponentHistory(key: ComponentHistoryKey, fieldLabelKey: string): void {
    const entries = buildComponentHistoryEntries(key, this.audits()).map((entry) => ({
      value: entry.value,
      changedBy: entry.changedBy,
      timestamp: entry.timestamp,
      isInitial: entry.isInitial,
    }));
    this.historyModal.set({ fieldLabelKey, entries });
  }

  openNarrativeHistory(section: NarrativeSection | 'verdict'): void {
    if (section === 'verdict') {
      this.openComponentHistory(this.verdictField(), 'presentation.fieldLabels.verdict');
      return;
    }
    const key = this.narrativeKey(section) as ComponentHistoryKey;
    const labelMap: Record<NarrativeSection, string> = {
      achievements: 'presentation.fieldLabels.achievements',
      challenges: 'presentation.fieldLabels.challenges',
      growth: 'presentation.fieldLabels.growth',
      experience: 'presentation.fieldLabels.experience',
      cadence: 'presentation.fieldLabels.cadence',
      engagement: 'presentation.fieldLabels.engagement',
    };
    this.openComponentHistory(key, labelMap[section]);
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

  /**
   * Product Engagement falls back to the linked basket as bullet markup when the
   * freeform engagement narrative has not been written yet.
   */
  engagementMarkup(): string {
    const saved = this.narrativeValue('engagement');
    if (saved) return saved;
    return this.productBasketMarkup();
  }

  engagementHtml(): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(formatNarrativeToHtml(this.engagementMarkup()));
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
    this.expandCollapsedColorRange();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('foreColor', false, NARRATIVE_COLOR_HEX[color]);
    // Reset immediately so a later Bold click still emits <b>/<strong> (which
    // htmlToNarrativeMarkup understands) instead of a CSS font-weight span.
    document.execCommand('styleWithCSS', false, 'false');
  }

  /** Localized product catalog label (Arabic name when UI is Arabic). */
  productName(product: Product): string {
    this.locale.locale();
    if (this.locale.locale() === 'ar') {
      return product.nameAr?.trim() || product.nameEn;
    }
    return product.nameEn;
  }

  private productBasketMarkup(): string {
    const products = this.briefing()?.basket.products ?? [];
    if (products.length === 0) return '';
    return products
      .map((item) => {
        const name = this.productName(item.product);
        if (item.status === 'BLOCKED') return `- {navy}**${name}**{/}`;
        if (item.status === 'PLANNED') return `- {muted}${name}{/}`;
        return `- ${name}`;
      })
      .join('\n');
  }

  private hydrateNarrativeEditor(section: NarrativeSection): void {
    const el = this.narrativeEditorEl?.nativeElement;
    if (!el) return;
    const source =
      section === 'engagement' ? this.engagementMarkup() : this.narrativeValue(section);
    const html = formatNarrativeToHtml(source);
    el.innerHTML = html || '<p><br></p>';
    el.focus();
  }

  private focusNarrativeEditor(): void {
    this.narrativeEditorEl?.nativeElement.focus();
  }

  /**
   * Color swatches look "selected" on click, but execCommand('foreColor') only
   * paints the current selection. A collapsed caret therefore changes nothing
   * the user can see — expand to the current paragraph (or the whole editor).
   */
  private expandCollapsedColorRange(): void {
    const editor = this.narrativeEditorEl?.nativeElement;
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!range.collapsed || !editor.contains(range.commonAncestorContainer)) return;

    let node: Node | null = range.startContainer;
    if (node.nodeType === Node.TEXT_NODE) node = node.parentNode;
    let el = node as HTMLElement | null;
    while (el && el !== editor) {
      const tag = el.tagName?.toLowerCase();
      if (tag === 'p' || tag === 'li' || tag === 'h1' || tag === 'h2' || tag === 'h3') {
        const next = document.createRange();
        next.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(next);
        return;
      }
      el = el.parentElement;
    }

    const next = document.createRange();
    next.selectNodeContents(editor);
    sel.removeAllRanges();
    sel.addRange(next);
  }

  private runEditorCommand(command: string): void {
    this.focusNarrativeEditor();
    document.execCommand(command);
  }

  // --- Revenue ---

  startRevenueEdit(): void {
    const revenue = this.briefing()?.revenue;
    const currentYear = new Date().getFullYear();
    // Edit current year (YTD) only; prior year is preserved unchanged for YoY.
    this.revenueDraft.set({
      ytdYear: currentYear,
      ytdAmount: revenue?.ytdYear === currentYear ? (revenue?.ytdAmount ?? 0) : 0,
      priorYear: revenue?.priorYear ?? currentYear - 1,
      priorYearAmount: revenue?.priorYearAmount ?? 0,
    });
    this.revenueEditing.set(true);
  }

  cancelRevenueEdit(): void {
    this.revenueEditing.set(false);
  }

  saveRevenue(): void {
    const currentYear = new Date().getFullYear();
    const draft = this.revenueDraft();
    this.saving.set(true);
    this.entitiesService
      .saveRevenue(this.entityId, {
        ...draft,
        ytdYear: currentYear,
        priorYear: draft.priorYear || currentYear - 1,
      })
      .subscribe({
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

  openRevenueHistory(): void {
    this.revenueHistoryOpen.set(true);
    this.entitiesService.getRevenueHistory(this.entityId).subscribe({
      next: (periods) => {
        const sorted = [...periods].sort((a, b) => b.year - a.year || (b.isYtd ? 1 : -1));
        this.revenueHistory.set(sorted);
      },
    });
  }

  closeRevenueHistory(): void {
    this.revenueHistoryOpen.set(false);
    this.revenuePeriodEditing.set(null);
    this.cancelRevenuePeriodAdd();
  }

  startRevenuePeriodEdit(period: RevenuePeriod): void {
    this.cancelRevenuePeriodAdd();
    this.revenuePeriodEditing.set(period);
    this.revenuePeriodAmountDraft.set(period.amountSar);
  }

  cancelRevenuePeriodEdit(): void {
    this.revenuePeriodEditing.set(null);
  }

  startRevenuePeriodAdd(): void {
    this.revenuePeriodEditing.set(null);
    this.revenuePeriodAddError.set(null);
    this.revenuePeriodYearDraft.set(null);
    this.revenuePeriodAmountDraft.set(0);
    this.revenuePeriodAdding.set(true);
  }

  cancelRevenuePeriodAdd(): void {
    this.revenuePeriodAdding.set(false);
    this.revenuePeriodAddError.set(null);
    this.revenuePeriodYearDraft.set(null);
  }

  saveRevenuePeriodEdit(): void {
    const period = this.revenuePeriodEditing();
    if (!period) return;
    this.saving.set(true);
    this.entitiesService.updateRevenuePeriod(this.entityId, period.id, this.revenuePeriodAmountDraft()).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.revenuePeriodEditing.set(null);
        this.revenueHistory.set(this.revenueHistory().map((p) => (p.id === updated.id ? updated : p)));
        this.refreshBriefingOnly();
      },
      error: () => {
        this.saving.set(false);
        this.errorMessage.set('errors.entities.revenueSaveFailed');
      },
    });
  }

  saveRevenuePeriodAdd(): void {
    const year = this.revenuePeriodYearDraft();
    const amountSar = this.revenuePeriodAmountDraft();
    if (year === null || !Number.isInteger(year) || year < 2000 || year > 2100) {
      this.revenuePeriodAddError.set('entities.detail.revenueHistoryModal.yearRequired');
      return;
    }
    if (this.revenueHistory().some((p) => !p.isYtd && p.year === year)) {
      this.revenuePeriodAddError.set('entities.detail.revenueHistoryModal.yearExists');
      return;
    }

    this.saving.set(true);
    this.revenuePeriodAddError.set(null);
    this.entitiesService.createRevenuePeriod(this.entityId, year, amountSar ?? 0).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.revenuePeriodAdding.set(false);
        const sorted = [...this.revenueHistory(), created].sort(
          (a, b) => b.year - a.year || (b.isYtd ? 1 : -1),
        );
        this.revenueHistory.set(sorted);
        this.refreshBriefingOnly();
      },
      error: (err) => {
        this.saving.set(false);
        if (err?.status === 409) {
          this.revenuePeriodAddError.set('entities.detail.revenueHistoryModal.yearExists');
          return;
        }
        this.revenuePeriodAddError.set('errors.entities.revenueSaveFailed');
      },
    });
  }

  revenuePeriodEditTitle(): string {
    const period = this.revenuePeriodEditing();
    if (!period) return '';
    return this.translate.instant('entities.detail.revenueHistoryModal.editTitle', { year: period.year });
  }

  private refreshBriefingOnly(): void {
    forkJoin({
      briefing: this.entitiesService.getBriefing(this.entityId),
      audits: this.entitiesService.getAudit(this.entityId),
    }).subscribe({
      next: ({ briefing, audits }) => {
        this.briefing.set(briefing);
        this.audits.set(audits);
      },
    });
  }
}
