import type { Metadata } from "next";
import Trial from "../../components/courtroom/trial";
import "../courtroom.css";
export const metadata: Metadata = { title: "The Projector Promise — Mock Courtroom", description: "An original, scripted courtroom visual novel." };
export default function CourtroomPage() { return <Trial/>; }
