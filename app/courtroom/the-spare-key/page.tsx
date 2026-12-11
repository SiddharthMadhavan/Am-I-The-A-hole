import type { Metadata } from "next";
import Trial from "../../../components/courtroom/trial";
import { trialCases } from "../../../lib/courtroom/cases";
import "../../courtroom.css";

export const metadata: Metadata = {
  title: trialCases.spareKey.title + " — Mock Courtroom",
  description: "A spare key, a birthday dinner, and ten text messages between Tess and Max.",
};

export default function SpareKeyPage() {
  return <Trial caseId="spareKey" />;
}
