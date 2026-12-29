/** Simple drawings for the services page, made for Xero. */
const INK = "#0F1729", G = "#22C55E", D = "#15803D", L = "#CBD5E1", W = "#fff";

const Page = ({ x = 60, y = 24, w = 80, h = 104, color = false, r = 0 }) => (
  <g transform={r ? `rotate(${r} ${x + w / 2} ${y + h / 2})` : undefined}>
    <rect x={x} y={y} width={w} height={h} rx="5" fill={W} stroke={INK} strokeWidth="3" />
    <rect x={x + 12} y={y + 14} width={w * 0.5} height="7" rx="3" fill={color ? G : INK} />
    {[0, 1, 2].map((i) => (
      <rect key={i} x={x + 12} y={y + 30 + i * 11} width={w - (i === 2 ? 40 : 24)} height="4" rx="2" fill={L} />
    ))}
    {color ? (
      <>
        <rect x={x + 12} y={y + h - 38} width="12" height="26" rx="2" fill="#3B82F6" />
        <rect x={x + 30} y={y + h - 30} width="12" height="18" rx="2" fill="#F59E0B" />
        <rect x={x + 48} y={y + h - 34} width="12" height="22" rx="2" fill="#EF4444" />
      </>
    ) : (
      <rect x={x + 12} y={y + h - 36} width={w - 24} height="22" rx="2" fill="#E2E8F0" />
    )}
  </g>
);
const Face = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect width="34" height="42" rx="3" fill="#DBEAFE" stroke={INK} strokeWidth="2.5" />
    <circle cx="17" cy="16" r="7.5" fill={INK} />
    <path d="M5 40c1-10 6-14 12-14s11 4 12 14z" fill={D} />
  </g>
);
const Card = ({ x, y, w = 92, h = 58 }: { x: number; y: number; w?: number; h?: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="7" fill={W} stroke={INK} strokeWidth="3" />
    <Face x={x + 9} y={y + 11} s={0.8} />
    {[0, 1, 2].map((i) => (
      <rect key={i} x={x + 45} y={y + 15 + i * 11} width={i === 2 ? 22 : 36} height="5" rx="2" fill={i ? L : INK} />
    ))}
  </g>
);

const ART: Record<string, React.ReactNode> = {
  bw: <Page />,
  color: <Page color />,
  duplex: (<><Page x={74} y={20} r={8} color /><Page x={48} y={26} r={-6} /></>),
  a3: <Page x={38} y={28} w={124} h={92} />,
  lamination: (<><rect x="42" y="20" width="116" height="112" rx="12" fill="#BBF7D0" opacity=".7" stroke={G} strokeWidth="3" /><Page x={64} y={32} w={72} h={88} /><path d="M50 60 76 28M50 84l12-14" stroke={W} strokeWidth="5" strokeLinecap="round" /></>),
  idcard: (<><rect x="38" y="36" width="124" height="80" rx="13" fill="#BBF7D0" opacity=".7" stroke={G} strokeWidth="3" /><Card x={54} y={47} /></>),
  spiral: (<><Page x={64} w={88} />{Array.from({ length: 8 }, (_, i) => <path key={i} d={`M72 ${34 + i * 12}c-20-5-20 7-4 5`} fill="none" stroke={D} strokeWidth="3.5" strokeLinecap="round" />)}</>),
  book: (<><rect x="58" y="22" width="88" height="110" rx="6" fill={D} stroke={INK} strokeWidth="3" /><path d="M72 22v110" stroke={INK} strokeWidth="3" /><rect x="86" y="42" width="46" height="26" rx="3" fill={W} /><path d="M92 51h34M92 59h22" stroke={INK} strokeWidth="3" strokeLinecap="round" /></>),
  staple: (<><Page x={66} y={20} r={3} /><Page x={56} y={26} /><path d="M64 44l14-14" stroke={G} strokeWidth="6" strokeLinecap="round" /></>),
  photos: (<><rect x="42" y="22" width="116" height="108" rx="6" fill={W} stroke={INK} strokeWidth="3" />{[0, 1, 2, 3, 4, 5].map((i) => <Face key={i} x={53 + (i % 3) * 34} y={33 + Math.floor(i / 3) * 47} s={0.76} />)}</>),
  photo: (<><rect x="40" y="34" width="120" height="86" rx="6" fill="#DBEAFE" stroke={INK} strokeWidth="3" /><circle cx="70" cy="60" r="10" fill="#F59E0B" /><path d="M42 118l36-36 22 20 24-30 34 46z" fill={D} /></>),
  scan: (<><Page x={64} y={18} w={72} h={84} /><rect x="36" y="92" width="128" height="38" rx="8" fill={INK} /><path d="M50 104h100" stroke={G} strokeWidth="5" strokeLinecap="round" /><circle cx="148" cy="118" r="4" fill={G} /></>),
  card: <Card x={48} y={44} w={104} h={66} />,
  typing: (<><Page x={64} y={14} w={72} h={76} /><rect x="38" y="88" width="124" height="44" rx="7" fill={INK} />{Array.from({ length: 14 }, (_, i) => <rect key={i} x={48 + (i % 7) * 15.5} y={97 + Math.floor(i / 7) * 13} width="10" height="8" rx="2" fill={i === 9 ? G : "#64748B"} />)}</>),
  stamp: (<><circle cx="100" cy="28" r="13" fill={INK} /><path d="M92 38h16l5 38H87z" fill={INK} /><rect x="66" y="76" width="68" height="18" rx="4" fill={D} /><rect x="58" y="106" width="84" height="22" rx="3" fill="none" stroke={G} strokeWidth="4" /><path d="M70 117h60" stroke={G} strokeWidth="4" /></>),
};

export function ServiceArt({ kind, label }: { kind: string; label: string }) {
  return (
    <svg viewBox="0 0 200 150" role="img" aria-label={label} className="w-full h-auto rounded-xl bg-mint-2">
      {ART[kind] ?? ART.bw}
    </svg>
  );
}
