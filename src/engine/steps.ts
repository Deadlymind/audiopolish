// Long work in small steps. A job is a generator: it yields its progress from 0
// to 1, or "wait" while something else has to happen first.

export type Step = number | "wait";
export type Steps<T> = Generator<Step, T>;

/** Waits for a promise inside a job. */
export function* settled<T>(promise: Promise<T>): Steps<T> {
  let result: { value: T } | null = null;
  let failure: { error: unknown } | null = null;
  promise.then(
    (value) => {
      result = { value };
    },
    (error: unknown) => {
      failure = { error };
    },
  );
  for (;;) {
    if (failure) throw (failure as { error: unknown }).error;
    if (result) return (result as { value: T }).value;
    yield "wait";
  }
}

/** Runs a job whose progress is only a part of the whole. */
export function* within<T>(steps: Steps<T>, from: number, to: number): Steps<T> {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    yield value === "wait" ? value : from + (to - from) * value;
  }
}

/** Does everything at once. For tests, and for work that is known to be short. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    if (value === "wait") throw new Error("This job has to wait for something.");
  }
}
