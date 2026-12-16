import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHero } from "@/components/store/page-hero";
import { Container } from "@/components/store/section";
import { TrackForm } from "@/components/store/track-form";

export const metadata: Metadata = {
  title: "Track Your Order",
  description: "Track your KING DAY order and courier delivery status.",
  alternates: { canonical: "/track" },
};

export default function TrackPage() {
  return (
    <>
      <PageHero title="Track your order" description="Enter your order number and phone number to see where your parcel is." crumbs={[{ name: "Home", href: "/" }, { name: "Track order" }]} />
      <Container className="max-w-3xl py-10">
        <Suspense fallback={null}>
          <TrackForm />
        </Suspense>
      </Container>
    </>
  );
}
