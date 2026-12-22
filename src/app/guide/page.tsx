import { tied } from "@/rack/numbers";
import { pageMetadata } from "../product";
import { Panel } from "./Panel";
import "../reading.css";
import "./guide.css";

export const metadata = pageMetadata("/guide/", "How it works", "The parts of the AudioPolish editor, a clean voice recording in four steps, and what each module does to the sound.");

const parts = [
  ["A", "Window", "The recording in grey, the result in front of it in orange. Drag across it to mark a part and choose below it what to do with that. Pull the orange handles to trim, and the white dots for a fade."],
  ["B", "Playback", "Plays the result, the original at the same place, or only what was removed. A marked part plays by itself, in a loop if you like. The keys on the right zoom, and show all the frequencies instead of the wave. The space bar starts and stops, and the question mark lists all other keys."],
  ["C", "Meters", "Loudness and true peak: of this moment while something plays, of the whole recording when it stops."],
  ["D", "Polish", "One knob that turns all modules together, for a voice, for music, or softly. This is where to begin. Turn it by its edge, pull it up or down, or click on a number. With Shift held down it moves slowly."],
  ["E", "Export", "Name, kind of file and the button that writes it. The original file is never changed."],
  ["F", "Modules", "The same settings one by one, in the order in which the sound passes them, and all readings before and after. A loudness that you set here stays when the knob is turned."],
  ["G", "Length", "Start, end, fades and the longest pause as exact numbers."],
] as const;

const steps = [
  ["Open the recording", "Choose it, or drop it anywhere on the page. It is measured at once: its loudness, its pauses and the noise in the quietest of them."],
  ["Press “Polish it”", "The knob turns to 70, a good place to begin. Turn it on until the hiss is gone and the voice still sounds like the person. For most voices that is between 60 and 90."],
  ["Listen to what is removed", "You should hear noise, hum and clicks, and nothing else. If you can follow the words, turn the reduction down, or mark a better stretch of noise and learn from it."],
  ["Look at the loudness, then download", "The knob aims at what podcasts ask for: −16 LUFS in stereo, −19 LUFS with one channel. If the target is out of reach, choose a lower one: that sounds better than crushed peaks."],
] as const;

const modules = [
  ["Noise", "The sound is split into about a thousand narrow bands, more than eighty times a second. Whatever is no louder than the learned noise is turned down in its band. A second look at every decision keeps the rest from chirping. Clicks are cut out before that, and the gap of a millisecond or two is filled with what the wave around it would most likely have done."],
  ["Cuts", "Two steep filters for the sound below and above a voice, 24 dB per octave. Mains hum gets six notches of its own, at 50 or 60 Hz and the next five multiples."],
  ["Gate", "Turns down what stays below the threshold. It knows the sound a hundredth of a second ahead, so it is open before a word begins."],
  ["Level", "Measures loudness after ITU-R BS.1770, the way broadcasters and streaming services do: weighted like the ear, with the pauses left out. Then it applies one gain to the whole recording. A single channel gets 3 LU less, because it plays from both speakers and sounds as loud as stereo that way."],
  ["Limiter", "Turns single peaks down for a few thousandths of a second, so that the rest can be louder. It also watches the wave between the samples, where converters and MP3 files like to overshoot."],
] as const;

export default function Page() {
  return (
    <article className="reading">
      <h1>How it works</h1>
      <p className="opening">A window, a knob that sets everything, and the modules behind it for those who want to set it themselves.</p>
      <Panel />
      <dl className="legend">
        {parts.map(([letter, name, text]) => (
          <div key={letter}>
            <dt>
              <span translate="no">{letter}</span> <span>{name}</span>
            </dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <section className="route">
        <h2>A clean voice in four steps</h2>
        <ol>
          {steps.map(([name, text]) => (
            <li key={name}>
              <h3>{name}</h3>
              <p>{tied(text)}</p>
            </li>
          ))}
        </ol>
        <a className="key main big" href="/editor/">
          Open editor
        </a>
      </section>
      <section>
        <h2>What the modules do</h2>
        <div className="facts">
          {modules.map(([name, text]) => (
            <section key={name}>
              <h3>{name}</h3>
              <p>{tied(text)}</p>
            </section>
          ))}
        </div>
      </section>
    </article>
  );
}
