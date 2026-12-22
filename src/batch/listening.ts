"use client";
// Plays a recording or its result from the file itself, so that the two can be compared before anything is downloaded.
import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { across, type Item, nameOf, type Side } from "./items";

export type Heard = { id: number; side: Side; /** False while it is paused. */ on: boolean };
type Playing = { id: number; side: Side; blob: Blob; sound: HTMLAudioElement };

/** The samples are not files: they are made when somebody wants to hear them. */
async function sampleAt(gain: number): Promise<Blob> {
  const [{ makeVoice }, { WavWriter }, { toGain }] = await Promise.all([import("@/audio/voice"), import("@/audio/wav"), import("@/audio/pcm")]);
  const { rate, channels } = makeVoice();
  const louder = channels.map((samples) => samples.map((value) => value * toGain(gain)));
  const writer = new WavWriter(rate, louder.length, 16);
  writer.push(louder, louder[0].length);
  return new Blob(writer.finish(), { type: "audio/wav" });
}

const release = ({ sound }: Pick<Playing, "sound">) => {
  sound.pause();
  URL.revokeObjectURL(sound.src);
  sound.removeAttribute("src");
};

/** Starts a file. The browser goes to the moment as soon as it knows how the file is built. */
async function started(blob: Blob, at: number): Promise<HTMLAudioElement> {
  const sound = new Audio(URL.createObjectURL(blob));
  if (at > 0) sound.currentTime = at;
  try {
    await sound.play();
    return sound;
  } catch (error) {
    release({ sound });
    throw error;
  }
}

export type Listening = {
  heard: Heard | null;
  /** Starts, pauses, or goes on with the other one of the two at the same place. */
  toggle: (item: Item, side: Side) => void;
  /** Second of the file that is heard. */
  place: () => number;
  seek: (moment: number) => void;
};

export function useListening(items: readonly Item[]): Listening {
  const [heard, setHeard] = useState<Heard | null>(null);
  const playing = useRef<Playing | null>(null);
  /** Counts the starts, so that the last one wins. */
  const turn = useRef(0);

  const stop = useCallback(() => {
    turn.current += 1;
    if (playing.current) release(playing.current);
    playing.current = null;
    setHeard(null);
  }, []);
  useEffect(() => stop, [stop]);
  // What is no longer on the page is no longer heard.
  useEffect(() => {
    const { current } = playing;
    if (!current) return;
    const item = items.find(({ id }) => id === current.id);
    if (!item || (current.side === "result" && item.result?.file !== current.blob)) stop();
  }, [items, stop]);

  const toggle = useCallback((item: Item, side: Side) => {
    const { current: former } = playing;
    if (former?.id === item.id && former.side === side) {
      const { sound } = former;
      if (sound.paused) sound.play().catch(() => undefined);
      else sound.pause();
      return;
    }
    turn.current += 1;
    const mine = turn.current;
    const start = async () => {
      const { result, source } = item;
      // Without a detour for files: some browsers only allow sound within the click itself.
      const blob = side === "result" ? result?.file : "file" in source ? source.file : await sampleAt(source.gain);
      if (!blob) return;
      const sound = await started(blob, former?.id === item.id && result ? across(result, side, former.sound.currentTime) : 0);
      if (mine !== turn.current) return release({ sound });
      if (playing.current) release(playing.current);
      const now: Playing = { id: item.id, side, blob, sound };
      playing.current = now;
      const say = () => {
        if (playing.current === now) setHeard({ id: item.id, side, on: !sound.paused });
      };
      sound.onplay = say;
      sound.onpause = say;
      sound.onended = () => {
        sound.currentTime = 0;
        say();
      };
      say();
    };
    start().catch(() => {
      if (mine !== turn.current) return;
      stop();
      toast.error(t("This browser cannot play {name}.", { name: side === "result" && item.result ? item.result.file.name : nameOf(item) }), { id: "listening" });
    });
  }, [stop]);

  const place = useCallback(() => playing.current?.sound.currentTime ?? 0, []);
  const seek = useCallback((moment: number) => {
    if (playing.current) playing.current.sound.currentTime = moment;
  }, []);
  return { heard, toggle, place, seek };
}
