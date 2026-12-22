// The page's end of the wire to the worker: orders go out, promises come back.
import type { Kind, Message, Orders, Reply } from "./orders";
import { Problem } from "./orders";

type Waiting = { resolve: (answer: never) => void; reject: (reason: Problem) => void; progress?: (part: number) => void; shape?: (shape: NonNullable<Extract<Reply, { progress: number }>["shape"]>) => void };

export type Manner = {
  /** An order replaces older ones in the same lane. Those then answer with null. */
  lane?: string;
  /** Higher goes first. Playback uses 10. */
  urgent?: number;
  progress?: Waiting["progress"];
  shape?: Waiting["shape"];
};

/**
 * Starts the worker. The bundler tells it which files to load in the part of its address behind the "#".
 * From the second visit on the service worker answers from its store, where that part is missing, and the
 * worker would stop before it began. So a line of our own remembers the whole address and loads the file.
 */
function start(): Worker {
  const { Worker: Original } = globalThis;
  globalThis.Worker = class extends Original {
    constructor(address: string | URL, options?: WorkerOptions) {
      const { href } = new URL(address, location.href);
      const [file] = href.split("#");
      const line = URL.createObjectURL(new Blob([`Object.defineProperty(self,"location",{value:new URL(${JSON.stringify(href)})});importScripts(${JSON.stringify(file)});`], { type: "text/javascript" }));
      super(line, options);
      this.addEventListener("message", () => URL.revokeObjectURL(line), { once: true });
    }
  };
  try {
    return new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  } finally {
    globalThis.Worker = Original;
  }
}

export class Engine {
  private worker: Worker | null = null;
  private readonly waiting = new Map<number, Waiting>();
  private last = 0;

  /** The worker starts with the first order. */
  private get line(): Worker {
    if (this.worker) return this.worker;
    const worker = start();
    worker.onmessage = ({ data }: MessageEvent<Reply>) => this.receive(data);
    worker.onerror = () => {
      for (const { reject } of this.waiting.values()) reject(new Problem("internal"));
      this.waiting.clear();
    };
    this.worker = worker;
    return worker;
  }

  private receive(reply: Reply): void {
    const one = this.waiting.get(reply.id);
    if (!one) return;
    if ("progress" in reply) {
      if (reply.shape) one.shape?.(reply.shape);
      else one.progress?.(reply.progress);
      return;
    }
    this.waiting.delete(reply.id);
    if ("answer" in reply) one.resolve(reply.answer as never);
    else if ("failed" in reply) one.reject(new Problem(reply.failed));
    else one.resolve(null as never);
  }

  /** Sends an order. The answer is null when a newer order took its place. */
  ask<K extends Kind>(kind: K, order: Orders[K]["order"], { lane, urgent = 0, progress, shape }: Manner = {}, transfer: Transferable[] = []): Promise<Orders[K]["answer"] | null> {
    this.last += 1;
    const id = this.last;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, progress, shape });
      this.line.postMessage({ id, kind, lane: lane ?? null, urgent, order } as Message, transfer);
    });
  }

  close(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const { resolve } of this.waiting.values()) resolve(null as never);
    this.waiting.clear();
  }
}
