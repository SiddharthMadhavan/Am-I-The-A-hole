import type { ExtractRequest, Platform, VisionResult } from "../schema";

export type VisionInput = ExtractRequest["screenshots"][number];
export interface VisionProvider {
  reconstruct(input: VisionInput, platform: Platform, signal: AbortSignal): Promise<VisionResult>;
}
