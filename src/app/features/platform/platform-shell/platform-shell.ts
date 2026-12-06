import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ConfirmDialogHost } from '../../../shared/ui/confirm-dialog/confirm-dialog-host';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-registry';
import { ToastHost } from '../../../shared/ui/toast/toast-host';

interface PlatformTab {
  path: string;
  labelKey: string;
  icon: IconName;
}

/** Frame of the platform administration area (outside the company shell). */
@Component({
  selector: 'app-platform-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslatePipe, Icon, ToastHost, ConfirmDialogHost],
  templateUrl: './platform-shell.html',
  styleUrl: './platform-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformShell {
  protected readonly tabs: readonly PlatformTab[] = [
    { path: 'companies', labelKey: 'platform.tabs.companies', icon: 'building' },
    { path: 'plans', labelKey: 'platform.tabs.plans', icon: 'credit-card' },
    { path: 'errors', labelKey: 'platform.tabs.errors', icon: 'triangle-alert' },
  ];
}
