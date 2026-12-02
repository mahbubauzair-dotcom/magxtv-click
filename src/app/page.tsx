import type { Metadata } from "next";
import { MagxtvApp } from "@/components/magxtv/magxtv-app";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Page() {
  return <MagxtvApp />;
}
