import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  Output,
  forwardRef,
  OnChanges,
  OnDestroy,
  OnInit,
  ViewChild,
} from "@angular/core";
import { merge, Subscription } from "rxjs";
import { startWith } from "rxjs/operators";
import { DropdownModule } from "primeng/dropdown";
import {
  ControlValueAccessor,
  FormGroup,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from "@angular/forms";
import { CommonModule } from "@angular/common";
import { InputSwitchModule } from "primeng/inputswitch";
import { MultiSelect, MultiSelectModule } from "primeng/multiselect";
import { Language } from "../../../enums/language.enum";

import { CheckboxModule } from "primeng/checkbox";
import { TranslateModule } from "@ngx-translate/core";
import { LanguageService } from "../../service/language.service";
import { CurrencyComponent } from "../currency/currency.component";
import { TooltipDirective } from "../../directives/tooltip/tooltip.directive";

@Component({
  selector: "app-custom-drop-down",
  standalone: true,
  imports: [
    FormsModule,
    DropdownModule,
    CommonModule,
    ReactiveFormsModule,
    TranslateModule,
    InputSwitchModule,
    MultiSelectModule,
    CheckboxModule,
    CurrencyComponent,
    TooltipDirective
],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CustomDropDownComponent),
      multi: true,
    },
  ],
  templateUrl: "./custom-drop-down.component.html",
  styleUrl: "./custom-drop-down.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomDropDownComponent
  implements ControlValueAccessor, OnChanges, OnInit, OnDestroy
{
  @Input() label: string = "";
  @Input() list?: any[];
  @Input() colorlist?: string;
  @Input() colorsublist?: string;
  @Input() selectedItemFromList?: any;
  @Input() isShown?: boolean = true;
  @Input() autoSelectSingleOption: boolean = true;
  @Input() filterPlaceHolder: string = "";
  @Input() dropDownPlaceHolder: string = "";
  @Input() listValue: any = "";
  @Input() subtitle: any = "";
  @Input() secondSubtitle: any = "";
  @Input() placeHolderSelected: string = "";
  @Input() required: boolean = false;
  @Input() showClear: boolean = true;
  @Input() showFilter: boolean = false;
  @Input() showSubtitle: boolean = true;
  @Input() formControlName: string = "";
  @Input() formGroup: FormGroup = new FormGroup({});
  @Input() acceptMultiSelect?: boolean = false;
  @Input() showImages: boolean = false;
  @Input() showSelectAll: boolean = false;
  @Input() showVirtualScroll: boolean = false;
  @Input() isComposte: boolean = false;
  /** When true with isComposte, shows full placeholder text; otherwise first word only (compact). */
  @Input() showFullCompositeLabel: boolean = false;
  @Input() itemSize: number = 60;
  @Input() checkedAll = false;
  @Input() requiredErrorText: string = "";
  @Input() customValidationErrorText: string = "";
  @Input() customValidationName: string = "";
  @Input() placeholderSelector: string = "";
  @Input() showStatus: boolean = false;
  @Input() showHeader: boolean = false;
  @Input() headerTitle: string = "";
  @Input() numerator: string = "";
  @Input() separator: string = "";
  @Input() denominator: string = "";
  @Input() pending: any = "";
  @Input() overdue: any = "";
  @Input() icon: any = "";
  @Input() iconColor: any;
  @Input() tabindex: number = -1;
  @Input() dataKey: string = "";
  @Input() panelStyle?: { [key: string]: any };
  @Input() enableLazyLoad = false;
  @Input() enableFilterEmit = false;
  @Input() isCurrencySubTitle = false;
  @Input() isCurrencySecondSubtitle = false;
  @Input() isCurrencyTitle = false;
  @Input() allowOptionToolTip = false;
  @Output() filterChange = new EventEmitter<string>();
  @Output() loadMore = new EventEmitter<any>();
  @Output() Change = new EventEmitter<any>();
  /** Emitted when the dropdown/multiselect panel opens (deferred-load trigger). */
  @Output() panelShow = new EventEmitter<void>();
  @ViewChild("multiSelectComponent") multiSelectComponent!: MultiSelect;
  value: any = [];  // Initialize as empty array for multi-select compatibility
  lang: Language = Language.EN;
  selectAllChecked: boolean = false;
  showSelectAllnew: boolean = false;
  loading = false;
  /**
   * Active scroll listener bookkeeping so we can detach on panel hide
   * and avoid stacking listeners across reopens (each show recreates the
   * panel DOM, but multiselect with `appendTo='body'` may reuse it).
   */
  private _activeScrollEl: HTMLElement | null = null;
  private _activeScrollHandler: ((ev: Event) => void) | null = null;
  private _controlSubscription?: Subscription;

  constructor(
    private readonly _languageService: LanguageService,
    private readonly _cdr: ChangeDetectorRef,
  ) {
    this._languageService.language.subscribe(
      (language) => (this.lang = language)
    );
  }

  ngOnInit(): void {
    this._subscribeToControlChanges();

    // Initialize value as array for multi-select when component loads
    if (this.acceptMultiSelect) {
      if (this.formControlName && this.formGroup?.controls[this.formControlName]) {
        const currentValue = this.formGroup.controls[this.formControlName].value;
        if (!Array.isArray(currentValue)) {
          this.formGroup.controls[this.formControlName].setValue([], { emitEvent: false });
          this.value = [];
        } else {
          this.value = currentValue;
        }
      } else if (!Array.isArray(this.value)) {
        this.value = [];
      }
    }
  }

  toggleSelectAll(event: any) {
    this.selectAllChecked = event.checked;
    if (event.checked) {
      // Select all options
      this.formGroup.controls[this.formControlName].setValue(this.list);
    } else {
      // Deselect all options
      this.formGroup.controls[this.formControlName].setValue([]);
    }
    this.Change.emit(this.formGroup.controls[this.formControlName].value);
  }

  handleChange(event: any) {
    this.selectAllChecked = event.value?.length === this.list?.length;
    this.value = event.value;
    this.onChange(this.value);
    if (
      this.formControlName &&
      this.formGroup?.controls[this.formControlName]
    ) {
      this.formGroup.controls[this.formControlName].setValue(event.value);
    }
    this.Change.emit(event.value);
    this.onTouched();
    if (this.multiSelectComponent) {
      this.multiSelectComponent.filterValue = "";
      this.multiSelectComponent.cd.detectChanges();
    }
  }

  ngOnChanges(): void {
    // For multi-select, ensure the form control value is always an array
    if (this.acceptMultiSelect && this.formControlName && this.formGroup?.controls[this.formControlName]) {
      const currentValue = this.formGroup.controls[this.formControlName].value;
      if (!Array.isArray(currentValue)) {
        this.formGroup.controls[this.formControlName].setValue([], { emitEvent: false });
        this.value = [];
      } else {
        this.value = currentValue;
      }
      // Update selectAllChecked status based on current value
      this.selectAllChecked = 
        !!this.list && 
        this.list.length > 0 && 
        Array.isArray(currentValue) && 
        currentValue.length === this.list.length;
    }
    
    if (this.checkedAll) {
      this.selectAllChecked = false;
    }
    if (this.list?.length == 1 && this.autoSelectSingleOption && !this.acceptMultiSelect) {
      if (
        this.formControlName &&
        this.formGroup?.controls[this.formControlName]
      ) {
        this.formGroup.controls[this.formControlName].setValue(this.list[0]);
        this.Change.emit(this.list[0]);
      }
    }
    if (this.list?.length) {
      this.showSelectAllnew = true;
    }

    this._subscribeToControlChanges();
  }

  ngOnDestroy(): void {
    this._controlSubscription?.unsubscribe();
    this.detachPanelScrollListener();
  }

  private _subscribeToControlChanges(): void {
    this._controlSubscription?.unsubscribe();

    if (!this.formControlName || !this.formGroup) {
      return;
    }

    const control = this.formGroup.get(this.formControlName);
    if (!control) {
      return;
    }

    this._controlSubscription = merge(
      control.statusChanges,
      control.valueChanges,
    )
      .pipe(startWith(null))
      .subscribe(() => this._cdr.markForCheck());
  }

  onChange: any = () => {};
  onTouched: any = () => {};

  writeValue(value: any): void {
    // For multi-select, ensure value is always an array
    if (this.acceptMultiSelect) {
      this.value = Array.isArray(value) ? value : [];
    } else {
      this.value = value;
    }
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  setDisabledState(isDisabled: boolean): void {}

  handleClear() {
    this.selectAllChecked = false;
    this.Change.emit([]);
  }
  onLazyLoad(event: any) {
    if (this.enableLazyLoad) {
      this.loadMore.emit(event);
    }
  }

  /**
   * Attach a capture-phase scroll listener to the dropdown panel so we
   * catch scroll events from whichever descendant actually scrolls.
   * PrimeNG 17 has several possible scroll surfaces depending on flags:
   *  - Non-virtual `p-dropdown`        -> `.p-dropdown-items-wrapper`
   *  - Non-virtual `p-multiSelect`     -> `.p-multiselect-items-wrapper`
   *  - Virtual scroll (either)         -> `.p-scroller` (PrimeNG's own
   *    scroller, NOT cdk-virtual-scroll-viewport - removed in v14+)
   *
   * Using `{ capture: true }` on the panel sidesteps having to know which
   * exact element scrolls (scroll events don't bubble, but they DO travel
   * through the capture phase to ancestors).
   *
   * The panel is appended to `body` and is created lazily, so we retry a
   * few times if it isn't in the DOM yet on the first tick.
   */
  onDropdownShow(_dropdown?: unknown) {
    // Notify the host on every open so deferred-load dropdowns can fetch
    // their list lazily, independent of the lazy-scroll feature.
    this.panelShow.emit();

    if (!this.enableLazyLoad) return;
    this.detachPanelScrollListener();

    const MAX_ATTEMPTS = 10;
    const RETRY_MS = 50;
    let attempts = 0;

    const tryAttach = (): void => {
      attempts++;

      const panels = Array.from(
        document.querySelectorAll(
          ".p-dropdown-panel, .p-multiselect-panel"
        )
      ) as HTMLElement[];
      const panel =
        panels.find((p) => p.offsetParent !== null) ??
        panels[panels.length - 1] ??
        null;

      if (!panel) {
        if (attempts < MAX_ATTEMPTS) setTimeout(tryAttach, RETRY_MS);
        return;
      }

      const handler = (ev: Event) => {
        const target = ev.target as HTMLElement | null;
        if (!target || typeof target.scrollTop !== "number") return;
        this.onPanelScroll(target);
      };
      panel.addEventListener("scroll", handler, {
        passive: true,
        capture: true,
      });
      this._activeScrollEl = panel;
      this._activeScrollHandler = handler;
    };

    setTimeout(tryAttach, 0);
  }

  /**
   * Detach any scroll listener attached on the previous show. PrimeNG
   * recreates the panel between shows, so the previous element is
   * usually gone, but we still clean up to avoid leaks if it isn't.
   */
  onDropdownHide(): void {
    this.detachPanelScrollListener();
  }

  private detachPanelScrollListener(): void {
    if (this._activeScrollEl && this._activeScrollHandler) {
      // The listener was registered with `{ capture: true }`, so removal
      // must specify the same flag or the browser keeps the binding.
      this._activeScrollEl.removeEventListener(
        "scroll",
        this._activeScrollHandler,
        { capture: true } as EventListenerOptions
      );
    }
    this._activeScrollEl = null;
    this._activeScrollHandler = null;
  }

  onPanelScroll(panel: HTMLElement) {
    const atBottom =
      panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 10;

    if (atBottom && !this.loading && this.enableLazyLoad) {
      this.loadMore.emit();
    }
  }

  onFilter(event: any) {
    if (!this.enableFilterEmit) return;
    const filterText = event.filter || event.query || "";
    this.filterChange.emit(filterText);
  }
}
