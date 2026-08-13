export type ExclusiveOperationResult<T> =
  | { started: true; value: T }
  | { started: false };

export function createExclusiveOperationRunner(
  setActive: (active: boolean) => void,
) {
  let active = false;

  return async function runExclusive<T>(
    operation: () => Promise<T>,
  ): Promise<ExclusiveOperationResult<T>> {
    if (active) return { started: false };
    active = true;
    setActive(true);
    try {
      return { started: true, value: await operation() };
    } finally {
      active = false;
      setActive(false);
    }
  };
}
