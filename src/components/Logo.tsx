import Link from "next/link";

export function LogoMark({
  size = 32,
  className = "",
  inverse = false,
}: {
  size?: number;
  className?: string;
  inverse?: boolean;
}) {
  const page = inverse ? "#fff" : "#0F1729";
  const ink = inverse ? "#0F1729" : "#fff";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden>
      <path d="M14 5h27l17 17v31a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V11a6 6 0 0 1 6-6z" fill={page} />
      <path d="M41 5v11a6 6 0 0 0 6 6h11z" fill="#22C55E" />
      <rect x="14.2" y="11.2" width="11.6" height="11.6" rx="2.6" stroke={ink} strokeWidth="2.4" />
      <rect x="18" y="15" width="4" height="4" rx="1" fill={ink} />
      <rect x="14.2" y="41.2" width="11.6" height="11.6" rx="2.6" stroke={ink} strokeWidth="2.4" />
      <rect x="18" y="45" width="4" height="4" rx="1" fill={ink} />
      <path d="M32 27.5l14 16M46 27.5l-14 16" stroke="#22C55E" strokeWidth="5.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ size = 30, href = "/", tag }: { size?: number; href?: string; tag?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2" aria-label="Xero home">
      <LogoMark size={size} />
      <span className="font-display font-semibold text-ink" style={{ fontSize: size * 0.82, letterSpacing: "-0.04em" }}>
        xero
      </span>
      {tag && (
        <span className="pill bg-mint text-brand-dark ml-1" style={{ fontSize: 11 }}>
          {tag}
        </span>
      )}
    </Link>
  );
}
