import { Pipe, PipeTransform } from '@angular/core';
import { formatDhaka } from '../../core/time/business-time';

/**
 * Formats a UTC timestamp from the API in Dhaka time (date-fns pattern).
 *   {{ order.createdAt | dhaka: 'h:mm a' }}
 * Not for reservation ReserveTime, which is already Dhaka wall-clock time.
 */
@Pipe({ name: 'dhaka' })
export class DhakaPipe implements PipeTransform {
  transform(value: string | Date | null | undefined, pattern = 'dd MMM, h:mm a'): string {
    return value ? formatDhaka(value, pattern) : '';
  }
}
