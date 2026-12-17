import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FileStorage } from '../../../core/backend/file-storage';
import { createQuery } from '../../../core/data-access/query';
import { DeliveryRepository, TripRepository } from '../../../core/data-access/repositories';
import { FORMAT_PIPES } from '../../../core/formatting/format.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { Delivery } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon/icon';
import { ReceiptLink } from '../../../shared/ui/receipt-link/receipt-link';
import { StatusBadge } from '../../../shared/ui/status-badge/status-badge';

interface DeliveryFile {
  name: string;
  signature: boolean;
  /** Null when the address could not be obtained; the file can still be opened. */
  url: string | null;
}

interface DeliveryView {
  delivery: Delivery;
  files: DeliveryFile[];
  /** Files the driver added that have not arrived from the phone yet. */
  missing: number;
}

/** What the driver recorded at the destination; nothing while there is no record. */
@Component({
  selector: 'app-proof-of-delivery',
  imports: [TranslatePipe, ...FORMAT_PIPES, Icon, ReceiptLink, StatusBadge],
  templateUrl: './proof-of-delivery.html',
  styleUrl: './proof-of-delivery.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProofOfDelivery {
  readonly tripId = input.required<string>();

  private readonly deliveries = inject(DeliveryRepository);
  private readonly storage = inject(FileStorage);
  private readonly trips = inject(TripRepository);

  private readonly query = createQuery(
    () => ({ tripId: this.tripId(), version: this.trips.changes() }),
    async ({ tripId }) => Promise.all((await this.deliveries.listForTrip(tripId)).map((delivery) => this.view(delivery))),
  );
  protected readonly views = computed(() => this.query.value() ?? []);

  private async view(delivery: Delivery): Promise<DeliveryView> {
    const { signatureFileName, photoFileNames, receivedFiles } = delivery;
    const expected = [...(signatureFileName ? [signatureFileName] : []), ...photoFileNames];
    const received = expected.filter((name) => receivedFiles.includes(name));
    // The record matters more than its pictures: it is shown even if storage does not answer.
    const urls = received.length ? await this.storage.urls('deliveries', delivery.id, received).catch(() => new Map<string, string>()) : new Map<string, string>();
    return {
      delivery,
      files: received.map((name) => ({ name, signature: name === signatureFileName, url: urls.get(name) ?? null })),
      missing: expected.length - received.length,
    };
  }
}
