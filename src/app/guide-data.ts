export const guide = {
  kind: "Audio editing",
  input: "Audio",
  output: "WAV",
  steps: [
    "Open a recording and select a section of the waveform.",
    "Listen to the selection. Adjust filters, fades and output level.",
    "Choose a bit depth and download the processed audio.",
  ],
  question: "Will processing change the original?",
  answer:
    "No. The download is a separate WAV file containing your selected audio.",
} as const;
