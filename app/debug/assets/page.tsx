import type { Metadata } from "next";
import AssetLab from "../../../components/courtroom/asset-lab";
import "../../courtroom.css";
export const metadata: Metadata = { title: "Courtroom asset playground" };
export default function AssetLabPage() { return <AssetLab/>; }
