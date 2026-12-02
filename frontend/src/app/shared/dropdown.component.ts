// Shared dropdown, one design for every select in the app (store and
// admin): the floating card from the approved preview — a search box on
// long lists, a clay check mark on the chosen option, warm hover tint,
// keyboard support, and opening upward when there is no room below.
// Works with [(ngModel)] like a native select: the option value is
// passed through as-is (a number stays a number), never coerced to a
// string the way a native <select> does.
import { Component, ElementRef, HostListener, ViewChild, forwardRef, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface DropdownOption {
  value: string | number | null;
  label: string;
  meta?: string;
}

@Component({
  selector: 'app-dropdown',
  imports: [FormsModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DropdownComponent),
      multi: true,
    },
  ],
  template: `
    <div class="dd {{ variant() }} {{ open() ? 'open' : '' }} {{ disabled ? 'disabled' : '' }}">
      <button
        #trigger
        [id]="inputId()"
        type="button"
        class="dd-btn"
        [attr.aria-label]="ariaLabel()"
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [disabled]="disabled"
        (click)="toggle()"
        (keydown)="onTriggerKey($event)"
      >
        <span class="dd-value {{ selectedOption() ? '' : 'is-placeholder' }}">{{ displayLabel() }}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      @if (open()) {
        <div
          #panel
          class="dd-panel {{ openUp() ? 'up' : '' }} {{ alignRight() ? 'align-right' : '' }}"
          role="listbox"
          [attr.aria-label]="ariaLabel()"
        >
          @if (showSearch()) {
            <div class="dd-search">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
              <label class="sr-only" [for]="searchId()">Search options</label>
              <input
                #searchInput
                [id]="searchId()"
                type="search"
                name="dropdown-search"
                [(ngModel)]="query"
                [ngModelOptions]="{ standalone: true }"
                placeholder="Search…"
                autocomplete="off"
                (input)="onQuery()"
                (keydown)="onPanelKey($event)"
              />
            </div>
          }
          <div class="dd-options">
            @for (option of filteredOptions(); track $index) {
              <button
                type="button"
                role="option"
                class="dd-opt {{ isSelected(option) ? 'selected' : '' }} {{ activeIndex() === $index ? 'active' : '' }}"
                [attr.aria-selected]="isSelected(option)"
                (click)="choose(option)"
                (mouseenter)="activeIndex.set($index)"
              >
                <svg class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                <span class="dd-opt-label">{{ option.label }}</span>
                @if (option.meta) {
                  <span class="meta">{{ option.meta }}</span>
                }
              </button>
            } @empty {
              <div class="dd-empty">No match for &ldquo;{{ query }}&rdquo;.</div>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .dd {
        position: relative;
      }
      .dd-btn {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: #ffffff;
        border: 1px solid var(--border-strong);
        color: var(--ink);
        font: inherit;
        font-size: 15px;
        padding: 10px 12px;
        min-height: 48px;
        border-radius: 12px;
        cursor: pointer;
        text-align: left;
      }
      .dd.pill .dd-btn,
      .dd.compact .dd-btn {
        width: auto;
        border-radius: 999px;
        padding: 10px 18px;
        font-weight: 600;
        border-color: var(--border);
      }
      .dd.compact .dd-btn {
        padding: 9px 16px;
        font-size: 14px;
        min-height: 44px;
      }
      .dd-btn svg {
        width: 18px;
        height: 18px;
        flex: none;
        color: var(--muted);
        transition: transform 0.15s ease;
      }
      .dd-btn:hover:not(:disabled) {
        border-color: var(--ink);
      }
      .dd-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      .dd.open .dd-btn {
        border-color: var(--accent);
        box-shadow: 0 0 0 3px rgba(166, 58, 34, 0.12);
      }
      .dd.open .dd-btn svg {
        transform: rotate(180deg);
        color: var(--accent);
      }
      .dd-btn:disabled {
        opacity: 0.55;
        cursor: default;
      }
      .dd-value {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dd-value.is-placeholder {
        color: var(--muted);
      }
      .dd-panel {
        position: absolute;
        z-index: 40;
        left: 0;
        right: 0;
        top: calc(100% + 8px);
        background: #ffffff;
        border: 1px solid #d8c9a8;
        border-radius: 14px;
        box-shadow: 0 16px 40px rgba(60, 35, 20, 0.16);
        padding: 6px;
        max-height: 280px;
        overflow-y: auto;
      }
      .dd.pill .dd-panel,
      .dd.compact .dd-panel {
        /* Anchored to the control's left edge by default; the
           align-right rule below (higher specificity, so it wins)
           anchors to the right edge when the panel would run off the
           viewport. Previously this was left/right: auto, which beat
           .align-right on specificity and let the panel overflow the
           right edge of phone screens. */
        left: 0;
        right: auto;
        min-width: 220px;
        width: max-content;
        max-width: min(340px, calc(100vw - 32px));
      }
      .dd-panel.align-right {
        left: auto;
        right: 0;
      }
      .dd.pill .dd-panel.align-right,
      .dd.compact .dd-panel.align-right {
        left: auto;
        right: 0;
      }
      .dd-panel.up {
        top: auto;
        bottom: calc(100% + 8px);
      }
      .dd-search {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border-bottom: 1px solid #efe6d8;
        margin-bottom: 6px;
        position: sticky;
        top: -6px;
        background: #ffffff;
        z-index: 1;
      }
      .dd-search svg {
        width: 16px;
        height: 16px;
        color: var(--muted);
        flex: none;
      }
      .dd-search input {
        border: 0;
        outline: 0;
        font: inherit;
        font-size: 14px;
        width: 100%;
        min-height: 0;
        padding: 0;
        background: transparent;
        color: var(--ink);
      }
      .dd-opt {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        text-align: left;
        background: none;
        border: 0;
        font: inherit;
        font-size: 14.5px;
        padding: 10px;
        border-radius: 9px;
        cursor: pointer;
        color: var(--ink);
      }
      .dd-opt .check {
        width: 16px;
        height: 16px;
        flex: none;
        color: var(--accent);
        visibility: hidden;
      }
      .dd-opt.selected .check {
        visibility: visible;
      }
      .dd-opt.selected {
        font-weight: 700;
      }
      .dd-opt:hover,
      .dd-opt.active {
        background: #fdf3ef;
      }
      .dd-opt-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dd-opt .meta {
        margin-left: auto;
        font-size: 12.5px;
        color: var(--muted);
        white-space: nowrap;
        padding-left: 12px;
      }
      .dd-empty {
        padding: 12px 10px;
        font-size: 14px;
        color: var(--muted);
      }
    `,
  ],
})
export class DropdownComponent implements ControlValueAccessor {
  readonly options = input<DropdownOption[]>([]);
  readonly placeholder = input('Choose…');
  readonly variant = input<'field' | 'pill' | 'compact'>('field');
  readonly ariaLabel = input('Choose an option');
  readonly inputId = input('');
  readonly searchable = input<boolean | undefined>(undefined);

  private readonly host = inject(ElementRef<HTMLElement>);

  @ViewChild('trigger') private trigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('panel') private panel?: ElementRef<HTMLDivElement>;
  @ViewChild('searchInput') private searchInput?: ElementRef<HTMLInputElement>;

  protected readonly open = signal(false);
  protected readonly openUp = signal(false);
  protected readonly alignRight = signal(false);
  protected readonly activeIndex = signal(-1);
  protected query = '';

  private currentValue: string | number | null = null;
  private onChange: (value: string | number | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  protected disabled = false;

  protected searchId(): string {
    return `${this.inputId() || 'dropdown'}-search`;
  }

  protected showSearch(): boolean {
    const wanted = this.searchable();
    return wanted === undefined ? this.options().length > 6 : wanted;
  }

  protected selectedOption(): DropdownOption | undefined {
    return this.options().find((option) => option.value === this.currentValue);
  }

  protected displayLabel(): string {
    return this.selectedOption()?.label ?? this.placeholder();
  }

  protected isSelected(option: DropdownOption): boolean {
    return option.value === this.currentValue;
  }

  protected filteredOptions(): DropdownOption[] {
    const query = this.query.trim().toLowerCase();
    if (!query) return this.options();
    return this.options().filter((option) => option.label.toLowerCase().includes(query));
  }

  protected toggle(): void {
    if (this.disabled) return;
    if (this.open()) {
      this.close();
    } else {
      this.openDropdown();
    }
  }

  protected onQuery(): void {
    this.activeIndex.set(this.filteredOptions().length > 0 ? 0 : -1);
  }

  protected choose(option: DropdownOption): void {
    this.currentValue = option.value;
    this.onChange(option.value);
    this.onTouched();
    this.close();
    this.trigger?.nativeElement.focus();
  }

  protected onTriggerKey(event: KeyboardEvent): void {
    if (this.disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!this.open()) {
        this.openDropdown();
      }
    } else if (event.key === 'Escape' && this.open()) {
      this.close();
    }
  }

  protected onPanelKey(event: KeyboardEvent): void {
    const options = this.filteredOptions();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next =
        event.key === 'ArrowDown'
          ? Math.min(options.length - 1, this.activeIndex() + 1)
          : Math.max(0, this.activeIndex() - 1);
      this.activeIndex.set(next);
      this.scrollActiveIntoView();
    } else if (event.key === 'Enter') {
      const option = options[this.activeIndex()];
      if (option) {
        event.preventDefault();
        this.choose(option);
      }
    } else if (event.key === 'Escape') {
      this.close();
      this.trigger?.nativeElement.focus();
    }
  }

  private openDropdown(): void {
    this.query = '';
    this.activeIndex.set(-1);
    this.open.set(true);
    this.onTouched();
    // Measure after the panel renders: open upward when there is no
    // room below, and right-anchor when it would run off the viewport.
    requestAnimationFrame(() => {
      const trigger = this.trigger?.nativeElement;
      const panel = this.panel?.nativeElement;
      if (!trigger || !panel) return;
      const triggerRect = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - triggerRect.bottom;
      const spaceAbove = triggerRect.top;
      this.openUp.set(spaceBelow < 280 && spaceAbove > spaceBelow);
      this.alignRight.set(triggerRect.left + panel.offsetWidth > window.innerWidth - 8);
      const selected = this.selectedOption();
      if (selected) {
        const index = this.filteredOptions().indexOf(selected);
        this.activeIndex.set(index);
      }
      const selectedEl = panel.querySelector<HTMLElement>('.dd-opt.selected');
      selectedEl?.scrollIntoView({ block: 'nearest' });
      this.searchInput?.nativeElement.focus();
    });
  }

  private close(): void {
    this.open.set(false);
    this.activeIndex.set(-1);
  }

  private scrollActiveIntoView(): void {
    const panel = this.panel?.nativeElement;
    const active = panel?.querySelector<HTMLElement>('.dd-opt.active');
    active?.scrollIntoView({ block: 'nearest' });
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open()) {
      this.close();
    }
  }

  // ControlValueAccessor: the model value is the option value itself.
  writeValue(value: string | number | null): void {
    this.currentValue = value ?? null;
  }

  registerOnChange(fn: (value: string | number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }
}
