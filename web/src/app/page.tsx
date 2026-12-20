import { Suspense } from "react";
import { auth } from "@/auth";
import { Show } from "@/screens/Show";
import { SignInScreen } from "@/screens/SignInScreen";

async function Gate() {
  const session = await auth();
  return session?.user ? <Show /> : <SignInScreen />;
}

export default function Home() {
  return (
    <Suspense fallback={<main className="show start" aria-busy="true" />}>
      <Gate />
    </Suspense>
  );
}
