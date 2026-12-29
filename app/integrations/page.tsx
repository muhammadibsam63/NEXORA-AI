import type { Metadata } from "next";
import App from "@/components/App";

export const metadata: Metadata = { title: "Integrations — NEXORA AI" };

export default function Page() { return <App initialRoute={"integrations"} />; }
