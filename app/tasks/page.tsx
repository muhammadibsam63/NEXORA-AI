import type { Metadata } from "next";
import App from "@/components/App";

export const metadata: Metadata = { title: "Recent Tasks — NEXORA AI" };

export default function Page() { return <App initialRoute={"tasks"} />; }
