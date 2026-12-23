import Link from "next/link";
import { Brand } from "@/components/Brand";
import { CheckIn } from "@/components/CheckIn";

export default function Home() {
  return (
    <div className="mx-auto max-w-[76rem] px-4 pb-16 pt-5 sm:px-8">
      <nav aria-label="Site" className="mb-8 flex items-center justify-between gap-4 text-[0.9375rem]">
        <Brand />
        <Link href="/mapping" className="underline underline-offset-4">
          How answers are coded
        </Link>
      </nav>
      <main>
        <CheckIn />
      </main>
    </div>
  );
}
