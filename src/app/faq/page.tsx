import { Plus } from "lucide-react";
import { tied } from "@/rack/numbers";
import { pageMetadata } from "../product";
import "../reading.css";

export const metadata = pageMetadata("/faq/", "FAQ", "Which files AudioPolish opens and saves, how it removes noise, which loudness to choose and where your work is kept.");

const questions = [
  ["Does the original recording change?", "No. The file you open stays as it is. What you save is a new file."],
  ["Which files can I open?", "WAV with 8 to 32 bits, and everything this browser can play: usually MP3, M4A, AAC, FLAC, Ogg and Opus. On a computer with enough memory a recording can last an hour in mono or half an hour in stereo, on a phone about a quarter of that."],
  ["How does it know what is noise?", "It listens to a stretch with nothing but noise, usually a pause between two sentences, and turns down everything that is no louder than that. It finds the quietest stretch by itself. You can mark a better one in the editor and press “Learn the noise here”."],
  ["The voice sounds hollow or watery. What can I do?", "Turn down the noise reduction. Then listen to what is removed: it should be noise and nothing else. If you can make out words, the setting is too strong, or the noise was learned from a stretch with a voice in it."],
  ["Which loudness should I choose?", "In stereo −16 LUFS for podcasts, −14 LUFS for most music services and −23 LUFS for European broadcasting. A file with one channel plays from both speakers, so it gets 3 LU less: −19, −17 and −26. AudioPolish measures after ITU-R BS.1770, the way they do, and keeps the true peak below the ceiling you set."],
  ["What does “out of reach” mean?", "A recording with single loud peaks cannot always become as loud as you want without distorting. The limiter takes off up to 12 dB. After that the loudness stays lower than the target, and the level module tells you so."],
  ["Why does my stereo recording become mono?", "Because the knob is set to a voice, and one voice needs only one channel. The file is half as large. To keep both sides, switch “Mix to mono” off below the file name. If the two sides would cancel each other out, only one of them is used, and the page says which."],
  ["Why can I not save an MP3?", "Browsers can play MP3 but not write it. For a small file choose M4A or Opus, if this browser offers them. For everything else FLAC is smaller than WAV and loses nothing."],
  ["Where is my work when I close the page?", "The recording you have open and its settings are kept in this browser until you open another one or clear them on the privacy page. Recordings larger than 300 MB are not kept, and the editor says so."],
  ["Can I treat many recordings the same way?", "Yes. The page “Many files” applies one treatment to a whole pile. It measures the noise in each recording separately, brings them all to the same loudness and lets you hear original and result of each. You save the results one by one or as a ZIP file."],
] as const;

export default function Page() {
  return (
    <article className="reading">
      <h1>Questions and answers</h1>
      <p className="opening">What people ask about recordings, noise and loudness.</p>
      <div className="answers">
        {questions.map(([question, answer], index) => (
          <details key={question} open={index === 0} name="faq">
            <summary>
              {question}
              <Plus size={24} aria-hidden="true" />
            </summary>
            <p>{tied(answer)}</p>
          </details>
        ))}
      </div>
    </article>
  );
}
