import { Injectable, inject } from '@angular/core';
import { EntityInput } from '../../core/data-access/query.model';
import { CustomerRepository, TripRepository } from '../../core/data-access/repositories';
import { convertMoney } from '../../core/formatting/currency';
import { Customer, CustomerStatus } from '../../core/models';

type CreditFields = 'creditLimit' | 'outstandingBalance';
/** The credit is left out by the roles that may not set it; the database then keeps its own values. */
export type CustomerInput = Omit<EntityInput<Customer>, CreditFields> & Partial<Pick<Customer, CreditFields>>;

/** Credit usage of the (demo) outstanding balance against the credit limit. */
export interface CreditUsage {
  /** Ratio 0–n; null when there is no credit limit. */
  ratio: number | null;
  level: 'ok' | 'warning' | 'danger';
}

export const CREDIT_WARNING_RATIO = 0.8;

export function creditUsage(customer: Pick<Customer, 'creditLimit' | 'outstandingBalance'>): CreditUsage {
  if (!customer.creditLimit.amount) return { ratio: null, level: 'ok' };
  const balance = convertMoney(customer.outstandingBalance, customer.creditLimit.currency).converted.amount;
  const ratio = Math.max(0, balance / customer.creditLimit.amount);
  return { ratio, level: ratio > 1 ? 'danger' : ratio > CREDIT_WARNING_RATIO ? 'warning' : 'ok' };
}

/** Next free code in the CLI-0xx sequence. */
export function suggestCustomerCode(existing: readonly Pick<Customer, 'code'>[]): string {
  const max = existing.reduce((highest, customer) => {
    const match = /^CLI-(\d+)$/i.exec(customer.code.trim());
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `CLI-${String(max + 1).padStart(3, '0')}`;
}

/** Customer workflows. Per-customer figures come from core/domain/customer-metrics. */
@Injectable({ providedIn: 'root' })
export class CustomersFacade {
  private readonly customers = inject(CustomerRepository);
  private readonly trips = inject(TripRepository);

  async save(id: string | null, input: CustomerInput): Promise<Customer> {
    return id ? this.customers.update(id, input) : this.customers.create(input as EntityInput<Customer>);
  }

  setStatus(id: string, status: CustomerStatus): Promise<Customer> {
    return this.customers.update(id, { status });
  }

  /** Customers with trip history cannot be deleted (history must stay intact). */
  linkedTripCount(id: string): Promise<number> {
    return this.trips.count({ customerId: id });
  }

  delete(id: string): Promise<void> {
    return this.customers.delete(id);
  }
}
