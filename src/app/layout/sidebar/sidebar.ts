import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PermissionService } from '../../core/services/permission.service';
import { NotificationCenterService } from '../../core/services/notification-center.service';
import { CompanySettingsService } from '../../core/state/company-settings.service';
import { Icon } from '../../shared/ui/icon/icon';
import { TooltipDirective } from '../../shared/ui/tooltip/tooltip.directive';
import { LayoutService } from '../layout.service';
import { visibleNavigation } from '../navigation';

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, Icon, TooltipDirective],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  protected readonly layout = inject(LayoutService);
  protected readonly settings = inject(CompanySettingsService);
  protected readonly notifications = inject(NotificationCenterService);
  private readonly permissions = inject(PermissionService);
  /** By role only: a read-only company keeps its menu, the screens still show their data. */
  protected readonly sections = computed(() => visibleNavigation((permission) => this.permissions.roleAllows(permission)));

  protected onNavigate(): void {
    this.layout.mobileNavOpen.set(false);
  }
}
