// The engine room: works through the orders of the page in small steps, the
// urgent ones first, so that playback never waits for a long calculation.
import { writableKinds } from "./encode";
import { type Chunk, type Kind, type Message, Problem, type Reply, type Written } from "./orders";
import { settled, type Steps } from "./steps";
import { Studio } from "./studio";

const scope = self as unknown as { onmessage: ((event: MessageEvent<Message>) => void) | null; postMessage(message: Reply, transfer?: Transferable[]): void };

type Job = { id: number; kind: Kind; lane: string | null; urgent: number; steps: Steps<unknown>; told: number; sleepsUntil: number };
const studio = new Studio();
let jobs: Job[] = [];
let awake = false;
const bell = new MessageChannel();
bell.port1.onmessage = () => work();

function stepsFor(message: Message): Steps<unknown> {
  const { id } = message;
  switch (message.kind) {
    case "open":
      return studio.open(message.order);
    case "weigh":
      return studio.weigh(message.order, (shape) => scope.postMessage({ id, progress: -1, shape }, [shape.low.buffer, shape.high.buffer]));
    case "picture":
      return studio.picture(message.order);
    case "wave":
      return studio.wave(message.order);
    case "play":
      return studio.play(message.order);
    case "more":
      return studio.more(message.order);
    case "write":
      return studio.write(message.order);
    case "kinds":
      return settled(writableKinds());
  }
}

/** Buffers that nobody here needs any more move over without a copy. */
function movable(answer: unknown): Transferable[] {
  if (ArrayBuffer.isView(answer)) return [answer.buffer as ArrayBuffer];
  const { channels, parts } = answer as Partial<Pick<Chunk, "channels"> & Pick<Written, "parts">>;
  if (Array.isArray(channels)) return channels.map((samples) => samples.buffer);
  if (Array.isArray(parts) && parts[0] instanceof Uint8Array) return parts.map((part) => part.buffer);
  return [];
}

/** Gives up jobs whose result nobody waits for any more. */
function drop(which: (job: Job) => boolean): void {
  const gone = jobs.filter(which);
  jobs = jobs.filter((job) => !which(job));
  for (const job of gone) {
    job.steps.return(undefined);
    scope.postMessage({ id: job.id, dropped: true });
  }
}

function work(): void {
  const now = performance.now();
  const ready = jobs.filter((job) => job.sleepsUntil <= now);
  if (!ready.length) {
    if (jobs.length) setTimeout(work, 3);
    else awake = false;
    return;
  }
  const job = ready.reduce((best, one) => (one.urgent > best.urgent ? one : best));
  try {
    while (performance.now() - now < 10) {
      const { done, value } = job.steps.next();
      if (done) {
        jobs = jobs.filter((one) => one !== job);
        // Whatever was still going on belongs to the recording before.
        if (job.kind === "open") drop(({ kind }) => kind !== "open" && kind !== "kinds");
        scope.postMessage({ id: job.id, answer: value } as Reply, movable(value));
        break;
      }
      if (value === "wait") {
        job.sleepsUntil = performance.now() + 3;
        break;
      }
      if (now - job.told > 80) {
        job.told = now;
        scope.postMessage({ id: job.id, progress: value });
      }
    }
  } catch (error) {
    jobs = jobs.filter((one) => one !== job);
    if (!(error instanceof Problem)) console.error(error);
    scope.postMessage({ id: job.id, failed: error instanceof Problem ? error.reason : "internal" });
  }
  // A message to oneself lets new orders in between.
  bell.port2.postMessage(null);
}

scope.onmessage = ({ data }) => {
  if (data.lane) drop(({ lane }) => lane === data.lane);
  jobs.push({ id: data.id, kind: data.kind, lane: data.lane, urgent: data.urgent, steps: stepsFor(data), told: performance.now(), sleepsUntil: 0 });
  if (!awake) {
    awake = true;
    bell.port2.postMessage(null);
  }
};
