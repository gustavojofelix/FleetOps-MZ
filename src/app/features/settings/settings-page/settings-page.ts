import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router } from '@angular/router';
import { createQuery } from '../../../core/data-access/query';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../core/i18n/translation.service';
import { Permission } from '../../../core/models';
import { CompanySettingsService } from '../../../core/state/company-settings.service';
import { PermissionService } from '../../../core/services/permission.service';
import { ConfirmService } from '../../../shared/ui/confirm-dialog/confirm.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-registry';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { CompanyProfilePanel } from '../company-profile-panel/company-profile-panel';
import { DemoDataPanel } from '../demo-data-panel/demo-data-panel';
import { ExchangeRatesPanel } from '../exchange-rates-panel/exchange-rates-panel';
import { MyPreferencesPanel } from '../my-preferences-panel/my-preferences-panel';
import { NotificationSettingsPanel } from '../notification-settings-panel/notification-settings-panel';
import { OperationsPanel } from '../operations-panel/operations-panel';
import { RegionalPanel } from '../regional-panel/regional-panel';
import { SubscriptionPanel } from '../subscription-panel/subscription-panel';
import { SettingsTab, SettingsUnsavedChanges } from '../settings-form';

interface NavGroup {
  key: 'company' | 'personal';
  tabs: { tab: SettingsTab; icon: IconName }[];
}

const NAV: readonly NavGroup[] = [
  {
    key: 'company',
    tabs: [
      { tab: 'company', icon: 'building' },
      { tab: 'regional', icon: 'globe' },
      { tab: 'operations', icon: 'clipboard-check' },
      { tab: 'rates', icon: 'coins' },
      { tab: 'notifications', icon: 'bell' },
      { tab: 'subscription', icon: 'credit-card' },
      { tab: 'data', icon: 'archive' },
    ],
  },
  { key: 'personal', tabs: [{ tab: 'preferences', icon: 'user' }] },
];

/** Tabs open to more than who manages the company settings. */
const TAB_PERMISSIONS: Partial<Record<SettingsTab, readonly Permission[]>> = { subscription: ['settings.manage', 'costs.approve'] };

/**
 * Settings shell: company settings (shared, saved explicitly) and personal preferences
 * (saved locally on change). `?tab=company|regional|operations|rates|notifications|subscription|data|preferences`.
 */
@Component({
  selector: 'app-settings-page',
  imports: [
    TranslatePipe,
    PageHeader,
    EmptyState,
    Icon,
    CompanyProfilePanel,
    RegionalPanel,
    OperationsPanel,
    ExchangeRatesPanel,
    NotificationSettingsPanel,
    MyPreferencesPanel,
    DemoDataPanel,
    SubscriptionPanel,
  ],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SettingsUnsavedChanges],
})
export class SettingsPage {
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly i18n = inject(TranslationService);
  private readonly unsaved = inject(SettingsUnsavedChanges);
  protected readonly settings = inject(CompanySettingsService);

  /** Query param bound by the router. */
  readonly tab = input<string | undefined>();

  private readonly permissions = inject(PermissionService);
  /** Company settings are for who manages them; finance also sees the subscription, above all once it has ended (hence roleAllows). */
  protected readonly nav = computed<NavGroup[]>(() =>
    NAV.map((group) => ({
      ...group,
      tabs: group.tabs.filter(
        ({ tab }) => tab === 'preferences' || (TAB_PERMISSIONS[tab] ?? ['settings.manage']).some((permission) => this.permissions.roleAllows(permission)),
      ),
    })).filter((group) => group.tabs.length > 0),
  );
  private readonly allowedTabs = computed(() => this.nav().flatMap((group) => group.tabs.map(({ tab }) => tab)));
  protected readonly activeTab = linkedSignal<SettingsTab>(() =>
    this.allowedTabs().includes(this.tab() as SettingsTab) ? (this.tab() as SettingsTab) : this.allowedTabs().includes('company') ? 'company' : 'preferences',
  );
  private readonly reloadKey = signal(0);
  protected readonly query = createQuery(
    () => this.reloadKey(),
    () => this.settings.load(),
  );

  protected async select(tab: SettingsTab): Promise<void> {
    if (tab === this.activeTab()) return;
    if (!(await this.confirmDiscard())) return;
    this.activeTab.set(tab);
    void this.router.navigate([], { queryParams: { tab }, queryParamsHandling: 'merge', replaceUrl: true });
    queueMicrotask(() => document.getElementById('settings-panel')?.focus({ preventScroll: true }));
  }

  /** Used by the route's canDeactivate guard. */
  canLeave(): Promise<boolean> {
    return this.confirmDiscard();
  }

  private async confirmDiscard(): Promise<boolean> {
    if (!this.unsaved.dirty()) return true;
    const confirmed = await this.confirm.ask({
      title: this.i18n.t('settings.unsaved.leaveTitle'),
      message: this.i18n.t('settings.unsaved.leaveMessage'),
      confirmLabel: this.i18n.t('settings.unsaved.leave'),
    });
    if (confirmed) this.unsaved.dirty.set(false);
    return confirmed;
  }
}
