import { DesignNote } from "@/design/DesignSwitch";
import { pageMetadata } from "../product";
import { ClearWork } from "./ClearWork";
import "../reading.css";

export const metadata = pageMetadata("/privacy/", "Privacy", "AudioPolish works on your recordings in your browser. What is kept on this device, and how to clear it.");

export default function Page() {
  return (
    <article className="reading">
      <h1>Your recordings stay here</h1>
      <p className="opening">AudioPolish opens, cleans and saves recordings on this device. No copy is sent to anyone. Once the editor has loaded it also works without a connection.</p>
      <div className="facts">
        <section>
          <h2>What this browser keeps</h2>
          <div>
            <ul>
              <li>The recording that is open in the editor and its settings, so that you can go on where you stopped.</li>
              <li>The settings of the page for many files. The recordings on that page are not kept.</li>
              <li>The language and the theme you chose.</li>
              <li>The pages themselves, so that they open without a connection.</li>
            </ul>
            <ClearWork />
          </div>
        </section>
        <section>
          <h2>What the web server sees</h2>
          <div>
            <p>Opening a page is a request to a web server, and like every web server it sees the network address the request comes from. AudioPolish contains no statistics, no advertising and no tracking cookies.</p>
            <DesignNote />
          </div>
        </section>
        <section>
          <h2>What is in the files you save</h2>
          <div>
            <p>The sound and nothing else. Names, places and dates that were written into the original file are not copied into the new one. Listen once more before you share a recording: people in the background are still people.</p>
          </div>
        </section>
      </div>
    </article>
  );
}
