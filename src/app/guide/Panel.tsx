// The front of the editor as a line drawing, the way a manual shows it.

/** A wave that swells and fades like a few words. */
const words = Array.from({ length: 118 }, (_, index) => {
  const at = index / 118;
  const loud = Math.max(0, Math.sin(at * Math.PI * 5.2 + 0.4)) ** 0.7 * (0.55 + 0.45 * Math.sin(index * 1.7) ** 2);
  return Math.max(1.5, loud * 62);
});
const Spot = ({ x, y, children }: { x: number; y: number; children: string }) => (
  <g className="spot" style={{ transformOrigin: `${x}px ${y}px` }}>
    <circle cx={x} cy={y} r={17} />
    <text x={x} y={y + 6.5}>
      {children}
    </text>
  </g>
);

export function Panel() {
  return (
    <svg className="panel" viewBox="0 0 1100 560" role="img" aria-label="Drawing of the editor with the letters A to G" translate="no">
      <g className="lines">
        <rect x="10" y="10" width="1080" height="330" rx="9" />
        <path d="M10 346H1090" strokeWidth="5" />
        <rect className="solid" x="34" y="34" width="720" height="206" rx="5" />
        <path className="light" d={words.map((height, index) => `M${52 + index * 5.8} ${137 - height}v${height * 2}`).join("")} />
        <path className="light strong" d="M52 52V222M738 52V222M52 137H738" />
        <rect className="light block" x="52" y="118" width="11" height="38" />
        <rect className="light block" x="727" y="118" width="11" height="38" />
        <rect x="34" y="262" width="92" height="52" rx="5" />
        <path className="block" d="M71 276v24l21-12z" />
        <rect x="136" y="262" width="52" height="52" rx="5" />
        <rect className="block" x="153" y="279" width="18" height="18" />
        <rect x="198" y="262" width="52" height="52" rx="5" />
        <path d="M212 292v-6a5 5 0 0 1 5-5h18m-5-5 5 5-5 5M236 284v6a5 5 0 0 1-5 5h-18m5 5-5-5 5-5" strokeWidth="2.5" />
        <rect className="solid" x="262" y="262" width="150" height="52" rx="4" />
        <rect x="474" y="266" width="280" height="44" rx="6" />
        <path d="M568 266v44M660 266v44" />
        <rect x="782" y="34" width="136" height="78" rx="5" />
        <rect x="930" y="34" width="136" height="78" rx="5" />
        <path d="M796 84a76 76 0 0 1 108 0M944 84a76 76 0 0 1 108 0M850 112l22-54M998 112l-30-49" strokeWidth="2.5" />
        <path d="M782 136H1066M782 158H1066M782 180H1066" strokeWidth="1.5" />
        <rect x="782" y="200" width="284" height="40" rx="6" />
        <path d="M853 200v40M924 200v40M995 200v40" />
        <rect className="block" x="782" y="262" width="284" height="52" rx="6" />
        <rect x="10" y="366" width="1080" height="44" rx="7" />
        <path d="M34 388h76M134 388h76M250 388h60M330 388h60M430 388h90M850 388h90M970 388h90" strokeWidth="9" />
        {Array.from({ length: 6 }, (_, index) => (
          <g key={index} transform={`translate(${10 + index * 181.4} 426)`}>
            <rect width="173" height="124" rx="7" />
            {index === 0 && (
              <>
                <circle cx="86" cy="64" r="44" />
                <circle className="block" cx="86" cy="64" r="34" />
                <path className="cut" d="M86 58l17-20" strokeWidth="5" />
              </>
            )}
            {index === 1 && <path d="M18 44h136M18 74h136M18 104h136M60 35v18M112 65v18M88 95v18" strokeWidth="3" />}
            {index > 1 && <path d={["", "", "M16 100C34 100 34 44 58 44H112C134 44 136 60 156 92", "M16 96H62L86 44H156", "M16 78H76M96 44H156M76 78H96V44", "M16 44H104L156 88"][index]} strokeWidth="3.5" />}
          </g>
        ))}
      </g>
      <Spot x={394} y={58}>
        A
      </Spot>
      <Spot x={443} y={288}>
        B
      </Spot>
      <Spot x={924} y={34}>
        C
      </Spot>
      <Spot x={1066} y={240}>
        D
      </Spot>
      <Spot x={26} y={442}>
        E
      </Spot>
      <Spot x={600} y={388}>
        F
      </Spot>
      <Spot x={1066} y={442}>
        G
      </Spot>
    </svg>
  );
}
