import type { Metadata } from "next";
import OfficePreview from "../../../components/courtroom/office";
import "../../courtroom.css";
export const metadata: Metadata = { title: "Courtroom office preview" };
export default function OfficePage() { return <OfficePreview/>; }
