import "./courtroom.css";
import "./office.css";
import Office from "../components/office";
export const dynamic = "force-dynamic";
export default function Home() {
  return <Office visionAvailable={Boolean(process.env.SARVAM_API_KEY?.trim())}/>;
}
