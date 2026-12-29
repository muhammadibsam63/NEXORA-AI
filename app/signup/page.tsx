import type { Metadata } from "next";
import App from "@/components/App";

export const metadata: Metadata = { title: "Create Account — NEXORA AI" };

export default function Page() { return <App initialRoute={"signup"} />; }
