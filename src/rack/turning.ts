// What a hand on the big knob means. Places are seen from the middle of the
// knob and measured in its width: x to the right, y upwards.
import { clamp } from "@/audio/pcm";

export type Spot = { x: number; y: number };

/** From the seven o'clock position to five o'clock, in degrees. */
export const sweep = 270;
export const angleOf = (part: number): number => -sweep / 2 + sweep * part;
/** Radius of what is held and turned. The scale lies around it. */
export const reach = 106 / 320;
/** Too close to the middle to turn anything. */
const core = 0.12;
/** A movement as long as this shows where a hand is going. */
const sure = 0.02;

const degreesOf = ({ x, y }: Spot) => (Math.atan2(x, y) * 180) / Math.PI;
export const onScale = ({ x, y }: Spot): boolean => Math.hypot(x, y) > reach;

/** The value at a place on the scale. Close to a number it is that number. null where the scale is open, below the knob. */
export function valueAt(spot: Spot): number | null {
  const angle = degreesOf(spot);
  if (Math.abs(angle) > sweep / 2 + 14) return null;
  const value = clamp((angle + sweep / 2) / sweep) * 100;
  const number = Math.round(value / 20) * 20;
  return Math.abs(value - number) < 3 ? number : Math.round(value);
}

export type Hold = {
  from: Spot;
  last: Spot;
  value: number;
  /** "turn" follows the angle, "lift" goes up and down like a fader. null until the hand has moved far enough to tell. */
  how: "turn" | "lift" | null;
};
export const grab = (spot: Spot, value: number): Hold => ({ from: spot, last: spot, value, how: Math.hypot(spot.x, spot.y) < core ? "lift" : null });

/** Along the edge it turns, everywhere else it lifts. On the right side a hand that goes straight up wants more, although that turns the knob back. */
function intent({ x, y }: Spot, across: number, up: number): "turn" | "lift" {
  const along = Math.abs(across * y - up * x);
  const outwards = Math.abs(across * x + up * y);
  return along > outwards && !(x > 0 && Math.abs(up) > 2 * Math.abs(across)) ? "turn" : "lift";
}

/** The hand has moved. Upwards is more, wherever the knob is held; `fine` makes small steps out of large ones. */
export function follow(hold: Hold, to: Spot, fine = false): Hold {
  const { from, last } = hold;
  let { how } = hold;
  if (!how) {
    const [across, up] = [to.x - from.x, to.y - from.y];
    if (Math.hypot(across, up) < sure) return hold;
    how = intent(from, across, up);
  }
  let change = (to.x - last.x + to.y - last.y) * 100;
  if (how === "turn") {
    let turned = degreesOf(to) - degreesOf(last);
    if (turned > 180) turned -= 360;
    if (turned < -180) turned += 360;
    change = (turned / sweep) * 100;
  }
  return { from, last: to, how, value: clamp(hold.value + change * (fine ? 0.2 : 1), 0, 100) };
}
