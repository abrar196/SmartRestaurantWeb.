import { Injectable, inject } from '@angular/core';
import { Observable, debounceTime } from 'rxjs';
import { LiveHubService, LiveMessage } from '../../../core/live/live-hub.service';

/**
 * The POS side of the live connection: tells the screen when the kitchen, the floor or the tills changed something,
 * so it reloads at once. The message is only a hint; the screen always reloads from the API.
 */
@Injectable({ providedIn: 'root' })
export class PosKitchenService {
  private readonly live = inject(LiveHubService);

  /** True while push hints arrive; otherwise the POS polls. */
  readonly connected = this.live.connected;

  /** Changes that matter to the POS, bunched up so a burst of hints is one reload. Call in an injection context. */
  changes(): Observable<LiveMessage> {
    return this.live.on('orders', 'kitchen', 'floor', 'payments').pipe(debounceTime(300));
  }
}
