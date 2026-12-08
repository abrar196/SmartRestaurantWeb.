/**
 * Key that lets the server spot a retried request (same action sent again after a timeout or a lost reply).
 * The key stays the same while the request is the same, so a retry is answered with the first result instead of
 * being saved twice. A changed request, or the next one after a success, gets a fresh key.
 */
export class RetryKey {
  private current: { request: string; key: string } | null = null;

  /** The key for this request: unchanged for an identical retry, new when anything in the request differs. */
  for(request: unknown): string {
    const signature = JSON.stringify(request);
    if (this.current?.request !== signature) this.current = { request: signature, key: crypto.randomUUID() };
    return this.current.key;
  }

  /** Call when the request succeeded: the next request, even an identical one, is a new action. */
  done(): void {
    this.current = null;
  }
}
