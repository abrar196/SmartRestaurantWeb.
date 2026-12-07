import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Observable, Subject, filter, firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { environment } from '../../../environments/environment';

/** What the API's live hub sends (LiveHub.cs). A hint only: screens reload from the API. */
export interface LiveMessage {
  topic: 'payments' | 'floor' | 'orders' | 'kitchen' | string;
  target?: string | null;
  orderId?: number | null;
  messageId?: number | null;
}

/**
 * One SignalR connection per signed-in tab, to the API's live hub (/api/hubs/live). The server puts it in the
 * outlet's group from the JWT, so only this outlet's changes arrive. Screens subscribe to the topics they show and
 * call their poller's refresh(); polling stays as the fallback, so nothing breaks if the connection is down.
 *
 * The server closes the connection when the token expires; reconnecting asks for a fresh token.
 */
@Injectable({ providedIn: 'root' })
export class LiveHubService {
  private readonly auth = inject(AuthService);
  private readonly messages$ = new Subject<LiveMessage>();
  private connection: HubConnection | null = null;
  private users = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  /** True while push messages can arrive. */
  readonly connected = signal(false);

  constructor() {
    // Signing out (or switching outlet, which reloads) drops the connection.
    effect(() => {
      if (!this.auth.isLoggedIn()) void this.stop();
    });
  }

  /**
   * Messages for these topics while the calling component lives. Connects on first use and disconnects when the
   * last subscriber is gone. Must be called in an injection context.
   */
  on(...topics: string[]): Observable<LiveMessage> {
    const destroyRef = inject(DestroyRef);
    this.users++;
    void this.start();
    destroyRef.onDestroy(() => {
      this.users--;
      if (this.users <= 0) void this.stop();
    });
    return this.messages$.pipe(filter((m) => topics.length === 0 || topics.includes(m.topic)));
  }

  private async start(): Promise<void> {
    if (this.connection || !this.auth.isLoggedIn()) return;
    const connection = new HubConnectionBuilder()
      .withUrl(`${environment.apiBaseUrl}/hubs/live`, { accessTokenFactory: () => this.freshToken() })
      .withAutomaticReconnect([0, 2_000, 5_000, 10_000, 30_000])
      .configureLogging(LogLevel.None)
      .build();
    connection.on('changed', (m: LiveMessage) => this.messages$.next(m));
    connection.onreconnecting(() => this.connected.set(false));
    connection.onreconnected(() => {
      this.connected.set(true);
      // Anything may have changed while we were away: tell every screen to reload once.
      this.messages$.next({ topic: 'orders' });
      this.messages$.next({ topic: 'kitchen' });
      this.messages$.next({ topic: 'floor' });
      this.messages$.next({ topic: 'payments' });
    });
    // Automatic reconnect gives up after its last delay (and does not cover the token-expiry close); try again later.
    connection.onclose(() => {
      this.connected.set(false);
      this.scheduleRetry();
    });
    this.connection = connection;
    try {
      await connection.start();
      this.connected.set(true);
    } catch {
      this.connected.set(false);
      this.scheduleRetry();
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer || this.users <= 0 || !this.auth.isLoggedIn()) return;
    this.retryTimer = setTimeout(async () => {
      this.retryTimer = null;
      const c = this.connection;
      if (!c || this.users <= 0) return;
      if (c.state === HubConnectionState.Disconnected) {
        try {
          await c.start();
          this.connected.set(true);
          this.messages$.next({ topic: 'orders' });
        } catch {
          this.scheduleRetry();
        }
      }
    }, 15_000);
  }

  private async stop(): Promise<void> {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const c = this.connection;
    this.connection = null;
    this.connected.set(false);
    if (c) await c.stop().catch(() => {});
  }

  /** The current access token, refreshed first if it is missing or about to expire. */
  private async freshToken(): Promise<string> {
    const token = this.auth.getAccessToken();
    if (token && secondsLeft(token) > 60) return token;
    return firstValueFrom(this.auth.refresh());
  }
}

/** Seconds until a JWT expires (0 if it cannot be read). Only the expiry is read; the server verifies the token. */
export function secondsLeft(jwt: string, nowMs = Date.now()): number {
  try {
    const part = jwt.split('.')[1];
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? json.exp - nowMs / 1000 : 0;
  } catch {
    return 0;
  }
}
