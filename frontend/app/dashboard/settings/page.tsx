import type { Metadata } from "next";
import { SettingsWorkspace } from "../../../components/SettingsWorkspace";

export const metadata: Metadata = { title: "Settings | HIMS" };

export default function SettingsPage() {
  return <SettingsWorkspace />;
}
