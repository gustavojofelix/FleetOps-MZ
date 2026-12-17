import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { Incident, IncidentStatus } from '../../../core/models';
import { Modal } from '../../../shared/ui/modal/modal';

/** What the office decides about an incident. */
export interface IncidentAnswer {
  incident: Incident;
  status: IncidentStatus;
}

/** Asks for the message the driver reads next to the new status. The message is optional. */
@Component({
  selector: 'app-incident-response-dialog',
  imports: [Modal, TranslatePipe],
  template: `
    @let target = answer();
    <app-modal
      size="sm"
      [open]="!!target"
      [title]="title() | t: { reference: target?.incident?.reference ?? '' }"
      [description]="'incidents.respond.description' | t"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <form id="incident-response-form" class="stack" novalidate (submit)="$event.preventDefault(); confirmed.emit(message().trim())">
        <div class="field">
          <label class="field__label" for="incident-response">{{ 'incidents.fields.response' | t }}</label>
          <textarea
            id="incident-response"
            class="textarea"
            rows="4"
            maxlength="1000"
            [placeholder]="'incidents.respond.placeholder' | t"
            [value]="message()"
            [disabled]="saving()"
            (input)="message.set($any($event.target).value)"
          ></textarea>
        </div>
      </form>
      <ng-container modal-footer>
        <button type="button" class="btn btn--secondary" [disabled]="saving()" (click)="closed.emit()">{{ 'common.actions.cancel' | t }}</button>
        <button type="submit" form="incident-response-form" class="btn btn--primary" [class.btn--loading]="saving()" [disabled]="saving()">
          {{ 'common.actions.save' | t }}
        </button>
      </ng-container>
    </app-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentResponseDialog {
  /** Dialog is open while an answer is set. */
  readonly answer = input<IncidentAnswer | null>(null);
  readonly saving = input(false);
  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected readonly message = linkedSignal({ source: this.answer, computation: (answer) => answer?.incident.response ?? '' });
  protected readonly title = computed(() => {
    const answer = this.answer();
    return `incidents.respond.titles.${!answer || answer.status === answer.incident.status ? 'message' : answer.status}`;
  });
}
