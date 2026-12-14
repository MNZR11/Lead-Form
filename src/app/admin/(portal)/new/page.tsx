import type { Metadata } from "next";
import { AddForm } from "./add-form";

export const metadata: Metadata = { title: "Add request" };

export default function AddPage() {
  return <AddForm />;
}
