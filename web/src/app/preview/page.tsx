import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Preview } from "@/screens/Preview";

// Static screens for looking at the concert look and for the e2e checks. Off unless GLOWY_PREVIEW=1.
async function Screen({ searchParams }: { searchParams: Promise<{ screen?: string }> }) {
  if (process.env.GLOWY_PREVIEW !== "1") notFound();
  const { screen } = await searchParams;
  return <Preview screen={screen ?? "start"} />;
}

export default function PreviewPage(props: { searchParams: Promise<{ screen?: string }> }) {
  return (
    <Suspense>
      <Screen searchParams={props.searchParams} />
    </Suspense>
  );
}
