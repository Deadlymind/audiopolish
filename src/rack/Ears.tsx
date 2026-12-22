const Screw = ({ turn }: { turn: number }) => (
  <svg viewBox="0 0 38 24" aria-hidden="true">
    <rect x="1" y="1" width="36" height="22" rx="11" fill="var(--lip)" />
    <circle cx="19" cy="12" r="9.5" fill="var(--steel)" stroke="var(--ink)" strokeWidth="1.25" />
    <path d="M13 12h12M19 6v12" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${turn} 19 12)`} />
  </svg>
);

/** The two ends by which a unit is screwed into the rack. */
export const Ears = () => (
  <>
    <span className="ear left" aria-hidden="true">
      <Screw turn={24} />
      <Screw turn={67} />
    </span>
    <span className="ear right" aria-hidden="true">
      <Screw turn={-12} />
      <Screw turn={41} />
    </span>
  </>
);
