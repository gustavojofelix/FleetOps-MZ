import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FileKind, FileStorage } from '../../../core/backend/file-storage';
import { createQuery } from '../../../core/data-access/query';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { Icon } from '../icon/icon';
import { ReceiptLink } from '../receipt-link/receipt-link';

/** Photos a driver added to a record, and how many are still on the way from the phone. */
@Component({
  selector: 'app-record-photos',
  imports: [TranslatePipe, Icon, ReceiptLink],
  template: `
    @if (photos().length) {
      <ul class="photos">
        @for (photo of photos(); track photo.name) {
          <li>
            <app-receipt-link [kind]="kind()" [recordId]="recordId()" [fileName]="photo.name" [previewUrl]="photo.url" [label]="'common.files.openPhoto' | t" />
          </li>
        }
      </ul>
    }
    @if (missing(); as count) {
      <p class="missing text-sm muted" role="status">
        <app-icon name="hourglass" [size]="14" />
        {{ 'common.files.onPhone' | t: { count } }}
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);

      &:empty {
        display: none;
      }
    }

    .photos {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .missing {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordPhotos {
  readonly kind = input.required<FileKind>();
  readonly recordId = input.required<string>();
  /** The files the record names. */
  readonly fileNames = input.required<readonly string[]>();
  /** The files that are stored already. */
  readonly receivedFiles = input.required<readonly string[]>();

  private readonly storage = inject(FileStorage);

  private readonly stored = computed(() => this.fileNames().filter((name) => this.receivedFiles().includes(name)));
  protected readonly missing = computed(() => this.fileNames().length - this.stored().length);
  private readonly urls = createQuery(
    () => ({ kind: this.kind(), recordId: this.recordId(), names: this.stored() }),
    // Without the addresses the photos can still be opened one by one.
    ({ kind, recordId, names }) =>
      names.length ? this.storage.urls(kind, recordId, names).catch(() => new Map<string, string>()) : Promise.resolve(new Map<string, string>()),
  );
  protected readonly photos = computed(() => this.stored().map((name) => ({ name, url: this.urls.value()?.get(name) ?? null })));
}
