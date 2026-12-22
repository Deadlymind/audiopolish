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

export class Engine {
  private worker: Worker | null = null;
  private readonly waiting = new Map<number, Waiting>();
  private last = 0;

  /** The worker starts with the first order. */
  private get line(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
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
