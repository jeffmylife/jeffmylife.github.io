import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { WaistField } from "@/experiences/waist-field-wasm/Experience";
import { SITE } from "@/content/site";

const LAB_TITLE = "The Action Waist: what a service must check when AI agents act";
const LAB_DESC =
  "Two interactive 3D audits on public benchmark data: 396 airline bookings the logs never showed, and a refund option nobody used that still breaks verification.";

export const metadata: Metadata = {
  title: LAB_TITLE,
  description: LAB_DESC,
  openGraph: {
    type: "website",
    siteName: SITE.name,
    url: `${SITE.url}/lab`,
    title: LAB_TITLE,
    description: LAB_DESC,
    images: [
      {
        url: `${SITE.url}/og/lab.png`,
        width: 1200,
        height: 630,
        alt: "The Action Waist — 3D WebAssembly visualization showing 3,913 decided bookings descending and 396 orbiting the decision boundary",
      },
    ],
    videos: [
      {
        url: `${SITE.url}/og/lab-preview.mp4`,
        secureUrl: `${SITE.url}/og/lab-preview.mp4`,
        type: "video/mp4",
        width: 1200,
        height: 630,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    creator: "@jeffreylemoine",
    title: LAB_TITLE,
    description: LAB_DESC,
    images: [`${SITE.url}/og/lab.png`],
  },
  alternates: {
    canonical: `${SITE.url}/lab`,
  },
};

export default function LabPage() {
  return (
    <>
      <WaistField />
      <section className="border-t border-rule">
        <div className="mx-auto max-w-5xl px-6 py-12">
          <h2 className="font-serif text-3xl font-semibold tracking-tight">
            What must the service know?
          </h2>
          <p className="mt-4 max-w-3xl font-serif text-lg leading-relaxed">
            An agent can build its own checkout or refund screen. The service
            underneath still has to keep its promises when the agent acts. The{" "}
            <em>waist</em> is that decision point. If two requests look the same
            there but need different answers, the service can&apos;t decide, and
            they circle. Once it can tell them apart, they fall through in
            green. Green means <em>decided</em>, not <em>approved</em>: a
            correct &ldquo;no&rdquo; falls through too.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 font-serif italic text-accent">
            <Link
              href="/research/free-above-sufficient-below"
              className="inline-flex items-center gap-1 hover:underline"
            >
              Read the paper: Free Above, Sufficient Below <ArrowUpRight size={15} />
            </Link>
            <Link href="/play/emberwold" className="inline-flex items-center gap-1 hover:underline">
              Wander Emberwold <ArrowUpRight size={15} />
            </Link>
            <Link href="/play/nocturne" className="inline-flex items-center gap-1 hover:underline">
              Explore Nocturne <ArrowUpRight size={15} />
            </Link>
            <Link href="/play/vespers" className="inline-flex items-center gap-1 hover:underline">
              Play Ashen Vespers <ArrowUpRight size={15} />
            </Link>
            <Link href="/play" className="inline-flex items-center gap-1 hover:underline">
              Play Soft Breach <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="mt-9 grid gap-8 sm:grid-cols-2 sm:gap-12">
            <article>
              <h3 className="font-serif text-2xl font-semibold tracking-tight">
                01 · The Invisible 396
              </h3>
              <p className="mt-3 leading-relaxed text-muted">
                One booking can use at most one credit card, one travel
                certificate, and three gift cards. Checking the first two limits
                decides all 121 past bookings in the logs. Yet across the 4,309
                legal payment mixes an agent could submit, 396 still look
                identical to bookings that break a limit.
              </p>
              <p className="mt-3 leading-relaxed text-muted">
                In the logs, the gift-card limit never decided anything, so it
                looked optional. Across every payment mix an agent could submit,
                307 bookings need only that check (blue). 89 need it together
                with the certificate check (copper): neither check settles them
                alone. With certificates already counted, adding gift cards
                settles both groups.
              </p>
              <p className="mt-4 break-words font-mono text-xs leading-relaxed text-muted">
                τ-bench (a public benchmark of customer-service agents) ·
                Airline · bundles.json
                <br />
                book_reservation
              </p>
            </article>
            <article>
              <h3 className="font-serif text-2xl font-semibold tracking-tight">
                02 · The Ghost Rail
              </h3>
              <p className="mt-3 leading-relaxed text-muted">
                All 456 past returns went back to the original payment method.
                Offer a gift-card refund and 43 of 373 delivered orders — the
                ones whose customer already holds a gift card — gain a second
                valid destination. That creates 416 valid refund destinations,
                even with zero past gift-card refunds.
              </p>
              <p className="mt-3 leading-relaxed text-muted">
                For those 43 orders, knowing that a refund is allowed no longer
                tells the store which destination the customer asked for. A
                trustworthy record of the customer&apos;s choice settles all 43.
                Adding an option can make a promise harder to verify even when
                nobody uses it.
              </p>
              <p className="mt-4 break-words font-mono text-xs leading-relaxed text-muted">
                τ-bench · Retail · reach.json
                <br />
                return_delivered_order_items
              </p>
            </article>
          </div>
          <p className="mt-8 border-t border-rule pt-4 text-sm leading-relaxed text-muted">
            Built with Zig compiled to WebAssembly (the audit and the motion)
            and WebGL2 (the drawing). The display sliders change only the
            picture; the counts always cover every case in the selected study.
            Data from τ-bench, a public benchmark of AI customer-service agents.
          </p>
        </div>
      </section>
    </>
  );
}
