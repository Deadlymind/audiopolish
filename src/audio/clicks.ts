// Clicks: a few samples that have nothing to do with their neighbours. They are
// found by how sharply the wave bends, and replaced by what the sound around
// them would most likely have done.
import type { Samples } from "./pcm";

/** A run of samples to replace, `to` not included. */
export type Click = { channel: number; from: number; to: number };

const windowSeconds = 0.006;
/** Anything longer is not a click but a consonant, a knock or a drum. */
const longest = 0.003;
/** Quieter bends than this are never worth a repair. */
const smallest = 0.004;
/** Windows beyond both ends that a part of a recording is searched with. */
const surroundings = 8;

/** How many times sharper than its surroundings a bend has to be, for a sensitivity from 0 to 100. */
const factorFor = (sensitivity: number) => 40 * 10 ** (-sensitivity / 130);

/** Finds the clicks in one channel that begin between two samples. */
export function findClicks(samples: Samples, rate: number, sensitivity: number, channel = 0, start = 0, stop = samples.length): Click[] {
  if (sensitivity <= 0) return [];
  const size = Math.max(16, Math.round(rate * windowSeconds));
  // The windows lie where they lie, whatever part is asked for, and a few more on both sides are looked at.
  // So a click on the border is seen the same way from here and from there, and belongs to one part only.
  const first = Math.max(0, Math.floor(start / size) - surroundings);
  const count = Math.min(Math.ceil(samples.length / size), Math.ceil(stop / size) + surroundings) - first;
  if (count < 3) return [];
  const edges = (index: number) => [Math.max(2, (first + index) * size), Math.min(samples.length - 2, (first + index + 1) * size)];
  // The average bend of each window.
  const usual = new Float32Array(count);
  const sharpest = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    const [from, to] = edges(index);
    let sum = 0;
    let highest = 0;
    for (let at = from; at < to; at += 1) {
      const bend = Math.abs(samples[at - 1] - 2 * samples[at] + samples[at + 1]);
      sum += bend;
      if (bend > highest) highest = bend;
    }
    usual[index] = sum / Math.max(1, to - from);
    sharpest[index] = highest;
  }
  const factor = factorFor(sensitivity);
  const most = Math.round(rate * longest);
  const near = new Float32Array(7);
  const found: Click[] = [];
  for (let index = 0; index < count; index += 1) {
    if (sharpest[index] < smallest) continue;
    // The median of the surroundings: a click cannot raise it by itself.
    for (let step = 0; step < 7; step += 1) near[step] = usual[Math.min(count - 1, Math.max(0, index - 3 + step))];
    const reference = Math.max(near.slice().sort()[3], smallest / factor / 2);
    if (sharpest[index] < factor * reference) continue;
    const [from, to] = edges(index);
    for (let at = from; at < to; at += 1) {
      const bend = Math.abs(samples[at - 1] - 2 * samples[at] + samples[at + 1]);
      if (bend < factor * reference) continue;
      // Grow in both directions until the wave is calm again for 8 samples.
      const calm = reference * Math.min(4, factor / 2);
      let left = at;
      let right = at + 1;
      for (let quiet = 0, look = at; quiet < 8 && look > 1; look -= 1) {
        if (Math.abs(samples[look - 1] - 2 * samples[look] + samples[look + 1]) > calm) {
          left = look;
          quiet = 0;
        } else quiet += 1;
      }
      for (let quiet = 0, look = at; quiet < 8 && look < samples.length - 1; look += 1) {
        if (Math.abs(samples[look - 1] - 2 * samples[look] + samples[look + 1]) > calm) {
          right = look + 1;
          quiet = 0;
        } else quiet += 1;
      }
      at = right + 8;
      if (right - left <= most) {
        const before = found.at(-1);
        if (before && before.to >= left - 1) before.to = right + 1;
        else found.push({ channel, from: Math.max(0, left - 1), to: Math.min(samples.length, right + 1) });
      }
    }
  }
  return found.filter(({ from }) => from >= start && from < stop);
}

/** Coefficients that predict each sample from the ones before it (Levinson and Durbin). */
function predictor(samples: Float64Array, order: number): Float64Array {
  const relation = new Float64Array(order + 1);
  for (let lag = 0; lag <= order; lag += 1) for (let at = lag; at < samples.length; at += 1) relation[lag] += samples[at] * samples[at - lag];
  relation[0] = relation[0] * 1.000001 + 1e-12;
  const model = new Float64Array(order + 1);
  const next = new Float64Array(order + 1);
  model[0] = 1;
  let error = relation[0];
  for (let step = 1; step <= order; step += 1) {
    let sum = relation[step];
    for (let index = 1; index < step; index += 1) sum += model[index] * relation[step - index];
    const turn = -sum / error;
    next.set(model);
    for (let index = 1; index < step; index += 1) next[index] = model[index] + turn * model[step - index];
    next[step] = turn;
    model.set(next);
    error *= 1 - turn * turn;
    if (error <= 0) break;
  }
  return model;
}

/** Solves a symmetric system in place (Cholesky). */
function solve(matrix: Float64Array, right: Float64Array): void {
  const size = right.length;
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column <= row; column += 1) {
      let sum = matrix[row * size + column];
      for (let index = 0; index < column; index += 1) sum -= matrix[row * size + index] * matrix[column * size + index];
      matrix[row * size + column] = row === column ? Math.sqrt(Math.max(sum, 1e-15)) : sum / matrix[column * size + column];
    }
  }
  for (let row = 0; row < size; row += 1) {
    for (let index = 0; index < row; index += 1) right[row] -= matrix[row * size + index] * right[index];
    right[row] /= matrix[row * size + row];
  }
  for (let row = size - 1; row >= 0; row -= 1) {
    for (let index = row + 1; index < size; index += 1) right[row] -= matrix[index * size + row] * right[index];
    right[row] /= matrix[row * size + row];
  }
}

/**
 * The samples that belong in place of a click: the ones that fit best into an
 * autoregressive model of the surroundings (Janssen, Veldhuis and Vries, 1986).
 */
export function mend(samples: Samples, click: Click): Samples {
  const gap = click.to - click.from;
  const order = 40;
  const reach = 900;
  const start = click.from - reach;
  const work = Float64Array.from({ length: gap + 2 * reach }, (_, at) => samples[start + at] ?? 0);
  // First guess: a straight line across the gap.
  const before = work[reach - 1];
  const after = work[reach + gap];
  for (let at = 0; at < gap; at += 1) work[reach + at] = before + ((after - before) * (at + 1)) / (gap + 1);
  for (let round = 0; round < 3; round += 1) {
    const model = predictor(work, order);
    const relation = Float64Array.from({ length: order + 1 }, (_, lag) => {
      let sum = 0;
      for (let index = 0; index + lag <= order; index += 1) sum += model[index] * model[index + lag];
      return sum;
    });
    const matrix = new Float64Array(gap * gap);
    const right = new Float64Array(gap);
    for (let row = 0; row < gap; row += 1) {
      for (let column = 0; column < gap; column += 1) matrix[row * gap + column] = relation[Math.abs(row - column)] ?? 0;
      for (let lag = -order; lag <= order; lag += 1) {
        const at = row + lag;
        if (at < 0 || at >= gap) right[row] -= relation[Math.abs(lag)] * work[reach + at];
      }
    }
    solve(matrix, right);
    if (!right.every(Number.isFinite)) break;
    work.set(right, reach);
  }
  return Float32Array.from(work.subarray(reach, reach + gap));
}
