// Barcode scan modal, shared by Sell and Products. Uses the phone's
// rear camera when one is available; when the camera is unavailable or
// denied, the barcode can be typed in instead. The camera stops when
// the modal closes. The camera needs localhost or https: over plain
// http on a local network, type the barcode in.
import { AfterViewInit, Component, ElementRef, EventEmitter, OnDestroy, Output, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BarcodeFormat } from '@zxing/library';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';

const CAMERA_ERROR =
  'The camera is not available. Check that camera permission is allowed, and open this page over localhost or https. On plain http on a local network, type the barcode below instead.';

@Component({
  selector: 'app-barcode-scan',
  imports: [FormsModule],
  template: `
    <div class="scan-modal" role="dialog" aria-modal="true" aria-label="Scan barcode">
      <div class="card scan-card">
        <div class="row-between">
          <h2>Scan barcode</h2>
          <button class="btn btn-small" type="button" (click)="close()">Close</button>
        </div>
        @if (cameraError()) {
          <div class="error-box" role="alert">{{ cameraError() }}</div>
        } @else {
          <video #preview class="scan-video" muted playsinline></video>
          <p class="muted">Point the camera at the barcode.</p>
        }
        <form (ngSubmit)="useTyped()" novalidate>
          <div class="field">
            <label for="typed-barcode">Barcode</label>
            <input id="typed-barcode" type="text" name="typed-barcode" [(ngModel)]="typed" autocomplete="off" placeholder="Type the barcode" />
          </div>
          <button class="btn btn-primary btn-block" type="submit" [disabled]="!typed.trim()">Use barcode</button>
        </form>
      </div>
    </div>
  `,
  styles: [
    `
      .scan-modal {
        position: fixed;
        inset: 0;
        z-index: 60;
        background: rgba(0, 0, 0, 0.55);
        display: grid;
        place-items: start center;
        padding: 24px 12px;
        overflow-y: auto;
      }
      .scan-card {
        width: 100%;
        max-width: 440px;
      }
      .scan-video {
        width: 100%;
        max-height: 320px;
        background: #000;
        border: 1px solid var(--border);
        border-radius: var(--radius);
      }
    `,
  ],
})
export class BarcodeScanComponent implements AfterViewInit, OnDestroy {
  @Output() readonly scanned = new EventEmitter<string>();
  @Output() readonly closed = new EventEmitter<void>();
  @ViewChild('preview') private readonly previewRef!: ElementRef<HTMLVideoElement>;

  protected readonly cameraError = signal('');
  protected typed = '';

  private reader: BrowserMultiFormatReader | null = null;
  private controls: IScannerControls | null = null;
  private done = false;

  async ngAfterViewInit(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.cameraError.set(CAMERA_ERROR);
      return;
    }
    const reader = new BrowserMultiFormatReader();
    reader.possibleFormats = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39];
    this.reader = reader;
    try {
      let deviceId: string | undefined;
      try {
        const devices = await BrowserMultiFormatReader.listVideoInputDevices();
        const rear = devices.find((device) => /back|rear|environment/i.test(device.label));
        deviceId = rear?.deviceId ?? devices[0]?.deviceId;
      } catch {
        deviceId = undefined;
      }
      this.controls = await reader.decodeFromVideoDevice(deviceId, this.previewRef.nativeElement, (result) => {
        if (result && !this.done) {
          this.done = true;
          this.scanned.emit(result.getText());
        }
      });
    } catch {
      this.cameraError.set(CAMERA_ERROR);
    }
  }

  protected useTyped(): void {
    const value = this.typed.trim();
    if (!value || this.done) return;
    this.done = true;
    this.scanned.emit(value);
  }

  protected close(): void {
    this.closed.emit();
  }

  ngOnDestroy(): void {
    this.controls?.stop();
    this.controls = null;
    this.reader = null;
  }
}
