import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import {
  DataManagementManifestEntry,
  DataManagementService,
  ImportEntityResult,
} from '../../core/services/data-management.service';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

/**
 * Admin-only: import platform data (upsert by id) and export all platform
 * data across every module. Route + nav are guarded by the dataManagement
 * permission module, which only ADMIN holds — see permissions.service.ts.
 */
@Component({
  selector: 'app-data-management',
  imports: [TranslateModule, ConfirmDialog],
  templateUrl: './data-management.html',
  styleUrl: './data-management.scss',
})
export class DataManagement implements OnInit {
  private readonly dataService = inject(DataManagementService);

  readonly manifest = signal<DataManagementManifestEntry[]>([]);
  readonly selectedKeys = signal<Set<string>>(new Set());
  readonly loadingManifest = signal(true);
  readonly exporting = signal(false);

  readonly importFile = signal<File | null>(null);
  readonly dragActive = signal(false);
  readonly previewing = signal(false);
  readonly importing = signal(false);
  readonly results = signal<ImportEntityResult[] | null>(null);
  readonly resultsAreFinal = signal(false);
  readonly showConfirmImport = signal(false);

  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly allSelected = computed(
    () => this.manifest().length > 0 && this.selectedKeys().size === this.manifest().length,
  );

  readonly selectedRecordTotal = computed(() =>
    this.manifest()
      .filter((entity) => this.selectedKeys().has(entity.key))
      .reduce((sum, entity) => sum + entity.count, 0),
  );

  readonly totalCreated = computed(() => (this.results() ?? []).reduce((sum, r) => sum + r.created, 0));
  readonly totalUpdated = computed(() => (this.results() ?? []).reduce((sum, r) => sum + r.updated, 0));
  readonly totalErrors = computed(() => (this.results() ?? []).reduce((sum, r) => sum + r.errors.length, 0));

  ngOnInit(): void {
    this.loadManifest();
  }

  loadManifest(): void {
    this.loadingManifest.set(true);
    this.errorMessage.set(null);
    this.dataService.getManifest().subscribe({
      next: (res) => {
        this.manifest.set(res.entities);
        this.selectedKeys.set(new Set(res.entities.map((e) => e.key)));
        this.loadingManifest.set(false);
      },
      error: () => {
        this.errorMessage.set('dataManagement.errors.manifestFailed');
        this.loadingManifest.set(false);
      },
    });
  }

  isSelected(key: string): boolean {
    return this.selectedKeys().has(key);
  }

  toggleKey(key: string): void {
    const next = new Set(this.selectedKeys());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.selectedKeys.set(next);
  }

  toggleAll(): void {
    this.selectedKeys.set(this.allSelected() ? new Set() : new Set(this.manifest().map((e) => e.key)));
  }

  formatCount(count: number): string {
    return count.toLocaleString();
  }

  exportData(): void {
    if (this.selectedKeys().size === 0 || this.exporting()) return;
    this.exporting.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    const keys = this.allSelected() ? undefined : Array.from(this.selectedKeys());
    this.dataService.exportData(keys).subscribe({
      next: (blob) => {
        this.triggerDownload(blob);
        this.exporting.set(false);
      },
      error: () => {
        this.errorMessage.set('dataManagement.errors.exportFailed');
        this.exporting.set(false);
      },
    });
  }

  private triggerDownload(blob: Blob): void {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `platform-data-export-${stamp}.zip`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.setFile(file);
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) this.setFile(file);
  }

  clearFile(event: Event): void {
    event.stopPropagation();
    this.importFile.set(null);
    this.results.set(null);
    this.resultsAreFinal.set(false);
    this.errorMessage.set(null);
    this.successMessage.set(null);
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private setFile(file: File): void {
    this.importFile.set(file);
    this.results.set(null);
    this.resultsAreFinal.set(false);
    this.errorMessage.set(null);
    this.successMessage.set(null);
  }

  previewImport(): void {
    const file = this.importFile();
    if (!file || this.previewing()) return;
    this.previewing.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.dataService.previewImport(file).subscribe({
      next: (res) => {
        this.results.set(res.results);
        this.resultsAreFinal.set(false);
        this.previewing.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorMessage.set(this.serverMessage(err) ?? 'dataManagement.errors.previewFailed');
        this.previewing.set(false);
      },
    });
  }

  askConfirmImport(): void {
    if (!this.importFile() || !this.results() || this.resultsAreFinal()) return;
    this.showConfirmImport.set(true);
  }

  cancelConfirmImport(): void {
    if (this.importing()) return;
    this.showConfirmImport.set(false);
  }

  confirmImport(): void {
    const file = this.importFile();
    if (!file || this.importing()) return;
    this.importing.set(true);
    this.errorMessage.set(null);
    this.dataService.commitImport(file).subscribe({
      next: (res) => {
        this.results.set(res.results);
        this.resultsAreFinal.set(true);
        this.importing.set(false);
        this.showConfirmImport.set(false);
        this.successMessage.set('dataManagement.import.success');
        this.loadManifest();
      },
      error: (err: HttpErrorResponse) => {
        this.errorMessage.set(this.serverMessage(err) ?? 'dataManagement.errors.importFailed');
        this.importing.set(false);
        this.showConfirmImport.set(false);
      },
    });
  }

  private serverMessage(err: HttpErrorResponse): string | null {
    return typeof err.error?.message === 'string' ? err.error.message : null;
  }
}
