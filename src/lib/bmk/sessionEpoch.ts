export type SessionEpoch = { current: number };

/** Start a session request and make any earlier request ineligible to commit. */
export function beginSessionEpoch(epoch: SessionEpoch): number {
  epoch.current += 1;
  return epoch.current;
}

/** Ignore async authentication results after sign-out, expiry, or a newer session. */
export function isSessionEpochCurrent(epoch: SessionEpoch, attempt: number): boolean {
  return epoch.current === attempt;
}

/** Resolve an asynchronous authentication result only while its session attempt is current. */
export async function commitSessionEpochResult<T>(
  epoch: SessionEpoch,
  attempt: number,
  operation: () => Promise<T>,
  commit: (value: T) => void,
): Promise<boolean> {
  const value = await operation();
  if (!isSessionEpochCurrent(epoch, attempt)) return false;
  commit(value);
  return true;
}
