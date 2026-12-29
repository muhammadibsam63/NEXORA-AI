import type { Metadata } from "next";
import App from "@/components/App";

export const metadata: Metadata = { title: "Creative Studio — NEXORA AI" };

export default function Page() { return <App initialRoute={"creative"} />; }
