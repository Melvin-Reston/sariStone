// Shared 3-dots row menu: one design for every Edit / Delete / View
// action group in the app (store and admin). The trigger is a round
// button with three dots; the panel is a floating card in the same
// style as the shared dropdown, with the destructive action in red.
//
// The panel is positioned with `position: fixed` from the trigger's
// position on screen, so it is never clipped by a scrolling table
// wrapper. It opens below the trigger, or above it when there is no
// room below, and closes on an outside click, on scroll, or on Escape.
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject, input, signal } from '@angular/core';

export interface RowMenuItem {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  onSelect: () => void;
}

@Component({
  selector: 'app-row-menu',
  template: `
    <button
      #trigger
      type="button"
      class="menu-trigger"
      [attr.aria-label]="label()"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      (click)="toggle()"
      (keydown)="onTriggerKey($event)"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="12" cy="5" r="1.8" />
        <circle cx="12" cy="12" r="1.8" />
        <circle cx="12" cy="19" r="1.8" />
      </svg>
    </button>
    @if (open()) {
      <div
        #panel
        class="menu-panel"
        role="menu"
        [style.top.px]="panelTop()"
        [style.left.px]="panelLeft()"
        [style.visibility]="positioned() ? 'visible' : 'hidden'"
        (keydown)="onPanelKey($event)"
      >
        @for (item of visibleItems(); track item.label) {
          <button
            type="button"
            role="menuitem"
            class="menu-item {{ item.danger ? 'danger' : '' }}"
            [disabled]="item.disabled"
            (click)="choose(item)"
          >
            {{ item.label }}
          </button>
        }
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: inline-block;
      }
      .menu-trigger {
        width: 36px;
        height: 36px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 999px;
        color: var(--ink);
        cursor: pointer;
        padding: 0;
      }
      .menu-trigger svg {
        width: 20px;
        height: 20px;
      }
      .menu-trigger:hover {
        border-color: var(--border-strong);
      }
      .menu-trigger:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      .menu-trigger[aria-expanded='true'] {
        border-color: var(--accent);
        box-shadow: 0 0 0 3px rgba(166, 58, 34, 0.12);
        color: var(--accent);
      }
      .menu-panel {
        position: fixed;
        z-index: 60;
        min-width: 180px;
        max-width: min(260px, calc(100vw - 16px));
        max-height: 320px;
        overflow-y: auto;
        background: #ffffff;
        border: 1px solid #d8c9a8;
        border-radius: 14px;
        box-shadow: 0 16px 40px rgba(60, 35, 20, 0.16);
        padding: 6px;
      }
      .menu-item {
        display: block;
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
        white-space: nowrap;
      }
      .menu-item:hover:not(:disabled),
      .menu-item:focus-visible {
        background: #fdf3ef;
      }
      .menu-item:focus-visible {
        outline: 2px solid rgba(166, 58, 34, 0.35);
        outline-offset: -2px;
      }
      .menu-item.danger {
        color: var(--red);
      }
      .menu-item:disabled {
        opacity: 0.5;
        cursor: default;
      }
    `,
  ],
})
export class RowMenuComponent implements OnInit, OnDestroy {
  readonly items = input<RowMenuItem[]>([]);
  readonly label = input('Actions');

  private readonly host = inject(ElementRef<HTMLElement>);

  @ViewChild('trigger') private trigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('panel') private panel?: ElementRef<HTMLDivElement>;

  protected readonly open = signal(false);
  protected readonly positioned = signal(false);
  protected readonly panelTop = signal(0);
  protected readonly panelLeft = signal(0);

  protected visibleItems(): RowMenuItem[] {
    return this.items().filter((item) => !item.hidden);
  }

  protected toggle(): void {
    if (this.open()) {
      this.close();
    } else {
      this.openMenu();
    }
  }

  protected choose(item: RowMenuItem): void {
    if (item.disabled) return;
    this.close();
    item.onSelect();
  }

  protected onTriggerKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!this.open()) {
        this.openMenu(true);
      }
    } else if (event.key === 'Escape' && this.open()) {
      this.close();
    }
  }

  protected onPanelKey(event: KeyboardEvent): void {
    const buttons = this.panelButtons();
    if (buttons.length === 0) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[(current + 1) % buttons.length].focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[(current - 1 + buttons.length) % buttons.length].focus();
    } else if (event.key === 'Escape') {
      this.close();
      this.trigger?.nativeElement.focus();
    }
  }

  private panelButtons(): HTMLButtonElement[] {
    const panel = this.panel?.nativeElement;
    if (!panel) return [];
    return Array.from(panel.querySelectorAll<HTMLButtonElement>('.menu-item:not(:disabled)'));
  }

  private openMenu(focusFirst = false): void {
    this.positioned.set(false);
    this.openedAt = Date.now();
    this.open.set(true);
    requestAnimationFrame(() => {
      const trigger = this.trigger?.nativeElement;
      const panel = this.panel?.nativeElement;
      if (!trigger || !panel) return;
      const triggerRect = trigger.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const left = Math.max(8, Math.min(triggerRect.right - width, window.innerWidth - width - 8));
      const below = triggerRect.bottom + 8 + height <= window.innerHeight - 8;
      const top = below ? triggerRect.bottom + 8 : Math.max(8, triggerRect.top - height - 8);
      this.panelLeft.set(left);
      this.panelTop.set(top);
      this.positioned.set(true);
      if (focusFirst) {
        this.panelButtons()[0]?.focus();
      }
    });
  }

  private close(): void {
    this.open.set(false);
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target as Node;
    if (this.host.nativeElement.contains(target)) return;
    if (this.panel?.nativeElement.contains(target)) return;
    this.close();
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open()) {
      this.close();
    }
  }

  // Scrolling anywhere — including inside a scrolling table wrapper,
  // whose scroll events do not bubble to the window — closes the
  // fixed-position panel, so it can never float detached from its row.
  private openedAt = 0;

  private readonly onScrollCapture = (): void => {
    // A scroll that only brings the tapped trigger into view can land
    // just after the tap opened the menu; give the open a brief grace
    // period so that scroll does not close the menu at once. Any later
    // scroll still closes it, so the fixed panel never floats detached.
    if (Date.now() - this.openedAt < 250) return;
    if (this.open()) this.close();
  };

  ngOnInit(): void {
    document.addEventListener('scroll', this.onScrollCapture, true);
  }

  ngOnDestroy(): void {
    document.removeEventListener('scroll', this.onScrollCapture, true);
  }

  @HostListener('window:resize')
  protected onResize(): void {
    if (this.open()) this.close();
  }
}
