import type { Metadata } from "next";
import App from "@/components/App";

export const metadata: Metadata = { title: "Browser Agent — NEXORA AI" };

export default function Page() { return <App initialRoute={"browser"} />; }
