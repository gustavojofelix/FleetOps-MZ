import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { CanActivateFn, Routes } from '@angular/router';
import {
  AnalyticsRepository,
  AuditRepository,
  CustomerRepository,
  DeliveryRepository,
  DocumentRepository,
  DriverRepository,
  ExchangeRateRepository,
  ExpenseRepository,
  FuelRepository,
  IncidentRepository,
  InspectionRepository,
  TripPositionRepository,
  MaintenanceRepository,
  NotificationRepository,
  OrganizationRepository,
  PlatformRepository,
  RouteRepository,
  SubscriptionRepository,
  TrailerRepository,
  TripRepository,
  UserRepository,
  VehicleRepository,
} from '../data-access/repositories';
import { SupabaseAuthService } from '../supabase/supabase-auth.service';
import { authGuard, leaveDemoGuard, noOrganizationGuard, organizationGuard, visitorGuard } from '../supabase/supabase-guards';
import {
  SupabaseCustomerRepository,
  SupabaseDriverRepository,
  SupabaseRouteRepository,
  SupabaseTrailerRepository,
  SupabaseVehicleRepository,
} from '../supabase/repositories/master-data.repositories';
import { SupabaseDocumentRepository, SupabaseNotificationRepository } from '../supabase/repositories/admin.repositories';
import { SupabaseDeliveryRepository } from '../supabase/repositories/delivery.repository';
import { SupabaseTripPositionRepository } from '../supabase/repositories/trip-position.repository';
import { SupabaseIncidentRepository, SupabaseInspectionRepository } from '../supabase/repositories/incident.repository';
import { SupabaseFileStorage } from '../supabase/supabase-file-storage';
import { SupabaseExpenseRepository, SupabaseFuelRepository, SupabaseMaintenanceRepository } from '../supabase/repositories/cost.repositories';
import { SupabasePlatformRepository } from '../supabase/repositories/platform.repository';
import { SupabaseSubscriptionRepository } from '../supabase/repositories/subscription.repository';
import { SupabaseAuditRepository } from '../supabase/repositories/audit.repository';
import { SupabaseAnalyticsRepository } from '../supabase/repositories/analytics.repository';
import { SupabaseExchangeRateRepository } from '../supabase/repositories/exchange-rate.repository';
import { SupabaseTripRepository } from '../supabase/repositories/trip.repository';
import { SupabaseOrganizationRepository, SupabaseUserRepository } from '../supabase/repositories/organization.repositories';
import { platformGuard } from '../services/platform.guard';
import { AuthSession } from './auth-session';
import { FileStorage } from './file-storage';

/*
 * Binds every data-access contract (core/data-access/repositories.ts) to its Supabase
 * implementation. Pages and facades depend only on the contracts.
 */
export function provideBackend(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: VehicleRepository, useClass: SupabaseVehicleRepository },
    { provide: DriverRepository, useClass: SupabaseDriverRepository },
    { provide: TrailerRepository, useClass: SupabaseTrailerRepository },
    { provide: CustomerRepository, useClass: SupabaseCustomerRepository },
    { provide: RouteRepository, useClass: SupabaseRouteRepository },
    { provide: OrganizationRepository, useClass: SupabaseOrganizationRepository },
    { provide: UserRepository, useClass: SupabaseUserRepository },
    { provide: TripRepository, useClass: SupabaseTripRepository },
    { provide: DeliveryRepository, useClass: SupabaseDeliveryRepository },
    { provide: IncidentRepository, useClass: SupabaseIncidentRepository },
    { provide: InspectionRepository, useClass: SupabaseInspectionRepository },
    { provide: TripPositionRepository, useClass: SupabaseTripPositionRepository },
    { provide: FuelRepository, useClass: SupabaseFuelRepository },
    { provide: ExpenseRepository, useClass: SupabaseExpenseRepository },
    { provide: MaintenanceRepository, useClass: SupabaseMaintenanceRepository },
    { provide: DocumentRepository, useClass: SupabaseDocumentRepository },
    { provide: NotificationRepository, useClass: SupabaseNotificationRepository },
    { provide: ExchangeRateRepository, useClass: SupabaseExchangeRateRepository },
    { provide: AnalyticsRepository, useClass: SupabaseAnalyticsRepository },
    { provide: AuditRepository, useClass: SupabaseAuditRepository },
    { provide: PlatformRepository, useClass: SupabasePlatformRepository },
    { provide: SubscriptionRepository, useClass: SupabaseSubscriptionRepository },
    { provide: FileStorage, useClass: SupabaseFileStorage },
    { provide: AuthSession, useExisting: SupabaseAuthService },
  ]);
}

export const authRoutes: Routes = [
  {
    path: 'login',
    canActivate: [leaveDemoGuard],
    data: { titleKey: 'auth.login.title' },
    loadComponent: () => import('../../features/auth/login-page/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'demo',
    canActivate: [visitorGuard],
    data: { titleKey: 'auth.demo.title' },
    loadComponent: () => import('../../features/auth/demo-page/demo-page').then((m) => m.DemoPage),
  },
  {
    path: 'register',
    canActivate: [leaveDemoGuard, visitorGuard],
    data: { titleKey: 'auth.register.title' },
    loadComponent: () => import('../../features/auth/register-page/register-page').then((m) => m.RegisterPage),
  },
  // The same registration for somebody who has a login but no company yet.
  {
    path: 'onboarding',
    canActivate: [leaveDemoGuard, authGuard, noOrganizationGuard],
    data: { titleKey: 'auth.register.title' },
    loadComponent: () => import('../../features/auth/register-page/register-page').then((m) => m.RegisterPage),
  },
];

export const shellGuards: CanActivateFn[] = [authGuard, organizationGuard];

/** The platform administration area: signed-in platform administrators, with or without a company. */
export const platformGuards: CanActivateFn[] = [authGuard, platformGuard];
