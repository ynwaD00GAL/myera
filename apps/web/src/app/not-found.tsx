import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="mt-2 text-foreground/60">That season or club isn&apos;t in the Premier League records.</p>
      <Link href="/seasons" className="mt-4 inline-block text-sm hover:underline">
        Browse all seasons →
      </Link>
    </div>
  );
}
