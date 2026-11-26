// Stands in for @anthropic-ai/sdk, which REM imports only for its own report writer (analyze/synthesize.ts).
// Vetto never calls that writer, so the bundle does not carry the SDK.
export default class NoAnthropic {
  constructor() { throw new Error("REM's own report writer is not part of Vetto: write with lib/claude.js"); }
}
