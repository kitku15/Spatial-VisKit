"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// "/" → "/interactive", preserving the ?data=&config=&mode=&title= query.
// (Without a data URL, Providers renders the BYOD landing page instead.)
export default function HomePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace(`/interactive${window.location.search}`);
  }, [router]);
  return null;
}
