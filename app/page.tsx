import EvidenceDesk from "../components/evidence-desk";
export const dynamic = "force-dynamic";
export default function Home() {
  return <EvidenceDesk visionAvailable={Boolean(process.env.SARVAM_API_KEY?.trim())}/>;
}
