import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TiersService } from '../../core/services/tiers.service';
import { Tier } from '../../core/models/tier.model';

@Component({
  selector: 'app-tiers',
  imports: [ReactiveFormsModule],
  templateUrl: './tiers.html',
  styleUrl: './tiers.scss',
})
export class Tiers implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly tiersService = inject(TiersService);

  readonly tiers = signal<Tier[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly editingId = signal<string | null>(null);

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    level: [1, [Validators.required]],
    description: [''],
  });

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.tiersService.list().subscribe({
      next: (tiers) => {
        this.tiers.set(tiers);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load tiers.');
        this.loading.set(false);
      },
    });
  }

  startEdit(tier: Tier): void {
    this.editingId.set(tier.id);
    this.form.setValue({ name: tier.name, level: tier.level, description: tier.description || '' });
  }

  cancelEdit(): void {
    this.editingId.set(null);
    this.form.reset({ name: '', level: 1, description: '' });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, level, description } = this.form.getRawValue();
    const payload = { name: name!, level: Number(level), description: description || null };
    const editingId = this.editingId();

    const request = editingId ? this.tiersService.update(editingId, payload) : this.tiersService.create(payload);
    request.subscribe({
      next: () => {
        this.cancelEdit();
        this.refresh();
      },
      error: () => this.errorMessage.set('Failed to save tier.'),
    });
  }

  deleteTier(tier: Tier): void {
    if (!confirm(`Delete tier "${tier.name}"?`)) return;
    this.tiersService.delete(tier.id).subscribe({
      next: () => this.refresh(),
      error: () => this.errorMessage.set('Failed to delete tier.'),
    });
  }
}
