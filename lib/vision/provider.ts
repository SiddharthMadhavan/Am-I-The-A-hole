import type { ExtractRequest, Platform, SpeakerNames, VisionResult } from "../schema";

export type VisionInput = ExtractRequest["screenshots"][number];
export interface VisionProvider {
  reconstruct(input: VisionInput, platform: Platform, signal: AbortSignal, speakerNames?: SpeakerNames): Promise<VisionResult>;
}
