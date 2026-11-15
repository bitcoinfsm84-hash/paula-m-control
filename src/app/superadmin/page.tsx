import { redirect } from "next/navigation";

/** La raíz del superadmin es el Command Center. */
export default function SuperadminPage() {
  redirect("/superadmin/overview");
}
