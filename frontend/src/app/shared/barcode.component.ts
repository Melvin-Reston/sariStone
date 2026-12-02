// Shared barcode picture: renders a product's barcode as a crisp SVG
// with JsBarcode, so it scans from the screen and prints cleanly on a
// label. The format follows the value: 13 digits print as EAN-13, 12
// as UPC, 8 as EAN-8, and anything else as Code 128. A 13-digit value
// with a wrong check digit falls back to Code 128 instead of failing,
// so a hand-typed number still prints something scannable.
import { AfterViewInit, Component, ElementRef, OnChanges, ViewChild, input } from '@angular/core';
import JsBarcode from 'jsbarcode';

@Component({
  selector: 'app-barcode',
  standalone: true,
  template: `<svg #code class="barcode-svg" role="img" [attr.aria-label]="'Barcode ' + value()"></svg>`,
  styles: [`.barcode-svg { width: 100%; height: auto; display: block; }`],
})
export class BarcodeComponent implements AfterViewInit, OnChanges {
  readonly value = input.required<string>();
  @ViewChild('code') private codeRef?: ElementRef<SVGSVGElement>;
  private rendered = '';
  private renderedSvg?: SVGSVGElement;

  ngAfterViewInit(): void {
    this.render();
  }

  ngOnChanges(): void {
    this.render();
  }

  private render(): void {
    const svg = this.codeRef?.nativeElement;
    const value = this.value();
    // The modal that hosts this component is recreated each time it
    // opens, so a new SVG element must render even for a value seen
    // before; only skip when this same element already shows it.
    if (!svg || !value || (this.rendered === value && this.renderedSvg === svg)) return;
    const formats = [barcodeFormatFor(value), 'CODE128'] as const;
    for (const format of formats) {
      try {
        JsBarcode(svg, value, {
          format,
          width: 2,
          height: 72,
          displayValue: true,
          fontSize: 15,
          margin: 0,
          background: '#ffffff',
          lineColor: '#1a120b',
        });
        this.rendered = value;
        this.renderedSvg = svg;
        return;
      } catch {
        // Try the next format; Code 128 accepts any text.
      }
    }
    this.rendered = value;
    this.renderedSvg = svg;
  }
}

export function barcodeFormatFor(value: string): 'EAN13' | 'UPC' | 'EAN8' | 'CODE128' {
  if (/^\d{13}$/.test(value)) return 'EAN13';
  if (/^\d{12}$/.test(value)) return 'UPC';
  if (/^\d{8}$/.test(value)) return 'EAN8';
  return 'CODE128';
}
