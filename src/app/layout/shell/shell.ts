import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmDialogHost } from '../../shared/ui/confirm-dialog/confirm-dialog-host';
import { ToastHost } from '../../shared/ui/toast/toast-host';
import { DemoBanner } from '../demo-banner/demo-banner';
import { GlobalSearch } from '../global-search/global-search';
import { LayoutService } from '../layout.service';
import { Sidebar } from '../sidebar/sidebar';
import { SubscriptionBanner } from '../subscription-banner/subscription-banner';
import { Topbar } from '../topbar/topbar';

/** Application frame for a signed-in member of a company. */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, Sidebar, Topbar, DemoBanner, SubscriptionBanner, GlobalSearch, ToastHost, ConfirmDialogHost, TranslatePipe],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.shell--collapsed]': 'layout.sidebarCollapsed()',
    '[class.shell--nav-open]': 'layout.mobileNavOpen()',
    '(document:keydown.escape)': 'layout.mobileNavOpen.set(false)',
  },
})
export class Shell {
  protected readonly layout = inject(LayoutService);
}
