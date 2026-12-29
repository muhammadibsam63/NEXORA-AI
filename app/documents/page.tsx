import type { Metadata } from "next";
import App from "@/components/App";

export const metadata: Metadata = { title: "Document Intelligence — NEXORA AI" };

export default function Page() { return <App initialRoute={"documents"} />; }
