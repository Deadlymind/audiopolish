// The front of the editor as a line drawing, the way a manual shows it.

/** A wave that swells and fades like a few words. */
const words = Array.from({ length: 114 }, (_, index) => {
  const at = index / 114;
  const loud = Math.max(0, Math.sin(at * Math.PI * 5.2 + 0.4)) ** 0.7 * (0.55 + 0.45 * Math.sin(index * 1.7) ** 2);
  return Math.max(1.5, loud * 66);
});
const knob = { x: 914, y: 204 };
/** The marks around the knob, from seven o'clock to five o'clock. */
const marks = Array.from({ length: 21 }, (_, index) => {
  const angle = ((-135 + index * 13.5) * Math.PI) / 180;
  const [across, up] = [Math.sin(angle), Math.cos(angle)];
  const end = index % 4 ? 73 : 79;
  return `M${(knob.x + across * 67).toFixed(1)} ${(knob.y - up * 67).toFixed(1)}L${(knob.x + across * end).toFixed(1)} ${(knob.y - up * end).toFixed(1)}`;
}).join("");
/** What the small windows of the modules show. */
const curves = { cuts: "M16 80C28 80 28 53 46 53H114C137 53 141 62 157 82", gate: "M16 78H58L80 53H157", level: "M16 71H68C84 71 86 48 102 48H157", limiter: "M16 46H104L157 78" };

const Spot = ({ x, y, children }: { x: number; y: number; children: string }) => (
  <g className="spot" style={{ transformOrigin: `${x}px ${y}px` }}>
    <circle cx={x} cy={y} r={17} />
    <text x={x} y={y + 6.5}>
      {children}
    </text>
  </g>
);

/** A module with its name, its switch and a window or three faders. */
const Module = ({ index, children, fields }: { index: number; children: React.ReactNode; fields?: boolean }) => (
  <g transform={`translate(${10 + index * 181.4} 420)`}>
    <rect width="173" height="124" rx="7" />
    <path strokeWidth="6" d="M14 19h46" />
    {children}
    {fields && (
      <>
        <rect className="solid" x="133" y="12" width="26" height="14" rx="7" />
        <circle className="light block" cx="152" cy="19" r="4" />
        <path strokeWidth="5" d="M14 102h50" />
        <rect className="solid" x="107" y="94" width="52" height="16" rx="3" />
      </>
    )}
  </g>
);

export function Panel() {
  return (
    <svg className="panel" viewBox="9 9 1082 592" role="img" aria-label="Drawing of the editor with the letters A to G">
      <g className="lines">
        <rect x="10" y="10" width="1080" height="330" rx="9" />
        <path d="M10 346H1090" strokeWidth="5" />
        <rect className="solid" x="34" y="34" width="700" height="184" rx="5" />
        <path className="light" d={words.map((height, index) => `M${52 + index * 5.8} ${112 - height}v${height * 2}`).join("")} />
        <path className="light" strokeWidth="3" d="M50 40V184M718 40V184M50 112H718" />
        <rect className="light block" x="50" y="93" width="11" height="38" />
        <rect className="light block" x="707" y="93" width="11" height="38" />
        <path className="dim" d="M34 190H734" />
        <path className="dim" strokeWidth="6" d="M54 204h74M150 204h60M232 204h84M338 204h108M560 204h152" />
        <rect x="34" y="232" width="80" height="42" rx="5" />
        <path className="block" d="M67 243v20l18-10z" />
        <rect x="122" y="232" width="42" height="42" rx="5" />
        <rect className="block" x="136" y="246" width="14" height="14" />
        <rect x="172" y="232" width="42" height="42" rx="5" />
        <path d="M182 256v-5a5 5 0 0 1 5-5h16m-5-5 5 5-5 5M204 250v5a5 5 0 0 1-5 5h-16m5 5-5-5 5-5" />
        <rect className="solid" x="222" y="232" width="142" height="42" rx="4" />
        <path className="light" strokeWidth="7" d="M240 253h52" />
        <path className="dim" strokeWidth="7" d="M304 253h40" />
        <rect x="474" y="236" width="260" height="34" rx="6" />
        <path d="M546 236v34M628 236v34" />
        <path strokeWidth="6" d="M490 253h40M566 253h42M646 253h70" />
        <rect className="solid" x="34" y="293" width="38" height="20" rx="10" />
        <circle className="light block" cx="62" cy="303" r="6" />
        <path strokeWidth="6" d="M86 303h166" />
        <rect x="474" y="286" width="164" height="34" rx="6" />
        <path d="M554 286v34" />
        <path strokeWidth="6" d="M492 303h44M574 303h46" />
        <rect x="650" y="284" width="38" height="38" rx="5" />
        <circle cx="667" cy="301" r="8" />
        <path d="M673 307l7 7M663 301h8" />
        <rect x="696" y="284" width="38" height="38" rx="5" />
        <circle cx="713" cy="301" r="8" />
        <path d="M719 307l7 7M709 301h8M713 297v8" />
        <rect x="762" y="34" width="146" height="78" rx="5" />
        <rect x="920" y="34" width="146" height="78" rx="5" />
        <path d="M778 84a80 80 0 0 1 114 0M936 84a80 80 0 0 1 114 0M835 112l22-56M993 112l-30-51" />
        <path d={marks} />
        <circle className="block" cx={knob.x} cy={knob.y} r="57" />
        <circle className="grip" cx={knob.x} cy={knob.y} r="44" />
        <path className="cut" strokeWidth="6" d="M920 196l25-25" />
        <rect x="762" y="286" width="304" height="34" rx="6" />
        <path d="M863 286v34M964 286v34" />
        <path strokeWidth="6" d="M792 303h42M892 303h44M994 303h42" />
        <rect x="10" y="360" width="1080" height="48" rx="7" />
        <path strokeWidth="6" d="M34 384h72" />
        <rect className="solid" x="122" y="371" width="310" height="26" rx="4" />
        <path className="light" strokeWidth="6" d="M138 384h124" />
        <rect x="548" y="370" width="200" height="28" rx="5" />
        <path d="M615 370v28M682 370v28" />
        <path strokeWidth="6" d="M566 384h32M633 384h32M700 384h32" />
        <rect className="block" x="766" y="368" width="300" height="32" rx="5" />
        <path className="cut" strokeWidth="7" d="M856 384h120" />
        <Module index={0}>
          <path strokeWidth="3" d="M14 50h145M14 78h145M14 106h145" />
          <rect className="block" x="78" y="41" width="9" height="18" rx="2" />
          <rect className="block" x="104" y="69" width="9" height="18" rx="2" />
          <rect className="block" x="92" y="97" width="9" height="18" rx="2" />
        </Module>
        {Object.entries(curves).map(([name, path], index) => (
          <Module key={name} index={index + 1} fields>
            <rect className="solid" x="14" y="36" width="145" height="50" rx="4" />
            <path className="light" strokeWidth="3" d={path} />
          </Module>
        ))}
        <Module index={5}>
          <rect className="solid" x="14" y="36" width="145" height="76" rx="4" />
          <path className="dim" strokeWidth="5" d="M26 51h44M26 66h36M26 81h28M26 96h48M92 51h22M92 66h22M92 81h22M92 96h22" />
          <path className="light" strokeWidth="5" d="M126 51h22M126 66h22M126 81h22M126 96h22" />
        </Module>
        <rect x="10" y="556" width="1080" height="44" rx="7" />
        <path strokeWidth="6" d="M34 578h76M134 578h76M250 578h60M330 578h60M430 578h90M970 578h90" />
      </g>
      <Spot x={384} y={56}>
        A
      </Spot>
      <Spot x={419} y={253}>
        B
      </Spot>
      <Spot x={914} y={42}>
        C
      </Spot>
      <Spot x={1036} y={204}>
        D
      </Spot>
      <Spot x={490} y={384}>
        E
      </Spot>
      <Spot x={369} y={426}>
        F
      </Spot>
      <Spot x={740} y={578}>
        G
      </Spot>
    </svg>
  );
}
