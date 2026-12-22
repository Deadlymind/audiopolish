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
    <svg className="panel" viewBox="9 9 1082 542" role="img" aria-label="Drawing of the editor with the letters A to G">
      <g className="lines">
        <rect x="10" y="10" width="1080" height="330" rx="9" />
        <path d="M10 346H1090" strokeWidth="5" />
        <rect className="solid" x="34" y="34" width="720" height="180" rx="5" />
        <path className="light" d={words.map((height, index) => `M${52 + index * 5.8} ${110 - height}v${height * 2}`).join("")} />
        <path className="light" strokeWidth="3" d="M52 42V178M738 42V178M52 110H738" />
        <rect className="light block" x="52" y="91" width="11" height="38" />
        <rect className="light block" x="727" y="91" width="11" height="38" />
        <path className="dim" d="M34 186H754" />
        <path className="dim" strokeWidth="6" d="M54 200h74M150 200h60M232 200h84M338 200h118M560 200h172" />
        <rect x="34" y="228" width="80" height="42" rx="5" />
        <path className="block" d="M67 239v20l18-10z" />
        <rect x="122" y="228" width="42" height="42" rx="5" />
        <rect className="block" x="136" y="242" width="14" height="14" />
        <rect x="172" y="228" width="42" height="42" rx="5" />
        <path d="M182 252v-5a5 5 0 0 1 5-5h16m-5-5 5 5-5 5M204 246v5a5 5 0 0 1-5 5h-16m5 5-5-5 5-5" />
        <rect className="solid" x="222" y="228" width="142" height="42" rx="4" />
        <path className="light" strokeWidth="7" d="M240 249h52" />
        <path className="dim" strokeWidth="7" d="M304 249h40" />
        <rect x="474" y="228" width="178" height="42" rx="6" />
        <path d="M563 228v42" />
        <path strokeWidth="6" d="M492 249h52M582 249h52" />
        <rect x="662" y="228" width="42" height="42" rx="5" />
        <circle cx="681" cy="247" r="8" />
        <path d="M687 253l7 7M677 247h8" />
        <rect x="712" y="228" width="42" height="42" rx="5" />
        <circle cx="731" cy="247" r="8" />
        <path d="M737 253l7 7M727 247h8M731 243v8" />
        <rect x="34" y="284" width="276" height="34" rx="6" />
        <path d="M112 284v34M196 284v34" />
        <path strokeWidth="6" d="M52 301h42M132 301h46M214 301h78" />
        <rect className="solid" x="328" y="291" width="38" height="20" rx="10" />
        <circle className="light block" cx="356" cy="301" r="6" />
        <path strokeWidth="6" d="M380 301h150" />
        <rect x="782" y="34" width="136" height="78" rx="5" />
        <rect x="930" y="34" width="136" height="78" rx="5" />
        <path d="M796 84a76 76 0 0 1 108 0M944 84a76 76 0 0 1 108 0M850 112l22-54M998 112l-30-49" />
        <path d="M782 148H1066M782 172H1066" />
        <path strokeWidth="6" d="M782 136h70M956 136h40M1026 136h40M782 160h84M956 160h40M1026 160h40M782 184h56M956 184h40M1026 184h40" />
        <rect x="782" y="200" width="284" height="40" rx="6" />
        <path d="M853 200v40M924 200v40M995 200v40" />
        <path strokeWidth="6" d="M800 220h36M870 220h38M942 220h36M1012 220h38" />
        <rect className="block" x="782" y="262" width="284" height="52" rx="6" />
        <path className="cut" strokeWidth="8" d="M866 288h116" />
        <rect x="10" y="506" width="1080" height="44" rx="7" />
        <path strokeWidth="6" d="M34 528h76M134 528h76M250 528h60M330 528h60M430 528h90M970 528h90" />
        {Array.from({ length: 6 }, (_, index) => (
          <g key={index} transform={`translate(${10 + index * 181.4} 366)`}>
            <rect width="173" height="124" rx="7" />
            {index === 0 && (
              <>
                <circle cx="86" cy="64" r="44" />
                <circle className="block" cx="86" cy="64" r="34" />
                <path className="cut" strokeWidth="5" d="M86 58l17-20" />
              </>
            )}
            {index === 1 && <path strokeWidth="3" d="M18 44h136M18 74h136M18 104h136M60 35v18M112 65v18M88 95v18" />}
            {index > 1 && <path d={["", "", "M16 100C34 100 34 44 58 44H112C134 44 136 60 156 92", "M16 96H62L86 44H156", "M16 78H76M96 44H156M76 78H96V44", "M16 44H104L156 88"][index]} strokeWidth="3.5" />}
          </g>
        ))}
      </g>
      <Spot x={394} y={56}>
        A
      </Spot>
      <Spot x={419} y={249}>
        B
      </Spot>
      <Spot x={924} y={34}>
        C
      </Spot>
      <Spot x={1066} y={240}>
        D
      </Spot>
      <Spot x={26} y={382}>
        E
      </Spot>
      <Spot x={1066} y={382}>
        F
      </Spot>
      <Spot x={740} y={528}>
        G
      </Spot>
    </svg>
  );
}
