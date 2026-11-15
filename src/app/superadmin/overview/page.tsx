import type { Metadata } from "next";

import { CommandCenter } from "@/components/superadmin/overview/command-center";

export const metadata: Metadata = {
  title: "Command Center · Superadmin",
  description:
    "Overview de Paula M Control: MRR, negocios activos, conversión trial y cobrado del mes.",
  robots: { index: false, follow: false },
};

export default function SuperadminOverviewPage() {
  return <CommandCenter />;
}
