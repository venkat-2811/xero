import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="min-h-dvh grid place-items-center p-6 text-center">
      <div>
        <LogoMark size={56} className="mx-auto" />
        <h1 className="mt-5 text-2xl font-bold">We couldn&apos;t find that page</h1>
        <p className="mt-1 text-muted">The shop link may be wrong or the shop has moved.</p>
        <Link href="/shops" className="btn-primary mt-6">
          Find shops near me
        </Link>
      </div>
    </main>
  );
}
