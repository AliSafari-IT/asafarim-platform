import { describe, expect, it } from "vitest";
import {
  MAX_EXTRACTION_ATTEMPTS,
  type DocumentStatusName,
  canRetryScan,
  isInProgress,
  isInterrupted,
  SCAN_LEASE_MS,
  canTransition,
  EXTRACTION_LEASE_MS,
  explainReasonCode,
  extractionLeaseCutoff,
  mayClaimExtraction,
  mayExtract,
  nextStatusAfterExtractionFailure,
  shouldRetryExtraction,
} from "./pipeline";
import {
  INSECURE_DEV_SCANNER_VALUE,
  createScanner,
  decideFromVerdict,
  nullScanner,
} from "./scanner";

const ALL_STATUSES: DocumentStatusName[] = [
  "UPLOADED",
  "SCANNING",
  "QUARANTINED",
  "CLEAN",
  "EXTRACTING",
  "EXTRACTED",
  "FAILED",
];

describe("document pipeline state machine", () => {
  it("permits extraction only from states a clean scan can reach", () => {
    const extractable = ALL_STATUSES.filter(mayExtract);
    expect(extractable).toEqual(["CLEAN", "EXTRACTING"]);
  });

  it("cannot reach an extractable state without passing through SCANNING", () => {
    // The whole security property in one assertion: from UPLOADED, the only
    // forward edge is SCANNING, and CLEAN is reachable from nowhere else.
    expect(canTransition("UPLOADED", "CLEAN")).toBe(false);
    expect(canTransition("UPLOADED", "EXTRACTING")).toBe(false);
    expect(canTransition("UPLOADED", "SCANNING")).toBe(true);

    const reachesClean = ALL_STATUSES.filter((s) => canTransition(s, "CLEAN"));
    expect(reachesClean).toEqual(["SCANNING"]);
  });

  it("never releases a quarantined document through the general transition table", () => {
    for (const target of ALL_STATUSES) {
      expect(canTransition("QUARANTINED", target)).toBe(false);
    }
  });

  it("treats EXTRACTED and FAILED as terminal", () => {
    for (const terminal of ["EXTRACTED", "FAILED"] as const) {
      for (const target of ALL_STATUSES) {
        expect(canTransition(terminal, target)).toBe(false);
      }
    }
  });

  it("bounds extraction retries", () => {
    expect(shouldRetryExtraction(0)).toBe(true);
    expect(shouldRetryExtraction(MAX_EXTRACTION_ATTEMPTS - 1)).toBe(true);
    expect(shouldRetryExtraction(MAX_EXTRACTION_ATTEMPTS)).toBe(false);

    expect(nextStatusAfterExtractionFailure(1)).toBe("EXTRACTING");
    expect(nextStatusAfterExtractionFailure(MAX_EXTRACTION_ATTEMPTS)).toBe("FAILED");
  });

  it("tells an attempt in progress apart from one awaiting retry by its lease", () => {
    const now = new Date("2026-09-24T12:00:00Z");
    const ago = (ms: number) => new Date(now.getTime() - ms);

    expect(mayClaimExtraction("CLEAN", null, now)).toBe(true);
    // A CLEAN row's lease field is irrelevant — nothing has claimed it yet.
    expect(mayClaimExtraction("CLEAN", ago(1000), now)).toBe(true);

    // Cleared by failExtraction's retry path: awaiting retry.
    expect(mayClaimExtraction("EXTRACTING", null, now)).toBe(true);
    // Set by a claim and still fresh: someone else's attempt is running.
    expect(mayClaimExtraction("EXTRACTING", ago(1000), now)).toBe(false);
    expect(mayClaimExtraction("EXTRACTING", ago(EXTRACTION_LEASE_MS - 1), now)).toBe(false);
    // Outlived its lease: the attempt's process is presumed dead.
    expect(mayClaimExtraction("EXTRACTING", ago(EXTRACTION_LEASE_MS), now)).toBe(true);
    expect(extractionLeaseCutoff(now)).toEqual(ago(EXTRACTION_LEASE_MS));
  });

  it("never lets the lease widen what may be extracted", () => {
    for (const status of ALL_STATUSES.filter((s) => !mayExtract(s))) {
      expect(mayClaimExtraction(status, null, new Date())).toBe(false);
    }
  });

  it("explains every reason code without leaking a parser or scanner message", () => {
    for (const code of [
      "MALWARE_DETECTED",
      "SCANNER_UNAVAILABLE",
      "UNSUPPORTED_TYPE",
      "DECLARED_TYPE_MISMATCH",
      "FILE_TOO_LARGE",
      "EMPTY_FILE",
      "ENCRYPTED_DOCUMENT",
      "NO_TEXT_LAYER",
      "EXTRACTION_ERROR",
      "EXTRACTION_IN_PROGRESS",
      "BYTES_MISSING",
    ]) {
      expect(explainReasonCode(code)).not.toBe("This document could not be processed.");
    }
    expect(explainReasonCode(null)).toBe("This document could not be processed.");
    expect(explainReasonCode("SOMETHING_NEW")).toBe("This document could not be processed.");
  });
});

describe("rescan eligibility", () => {
  it("allows a retry only when quarantined for SCANNER_UNAVAILABLE", () => {
    expect(canRetryScan("QUARANTINED", "SCANNER_UNAVAILABLE")).toBe(true);
  });

  it("refuses a retry for an actual malware verdict", () => {
    expect(canRetryScan("QUARANTINED", "MALWARE_DETECTED")).toBe(false);
  });

  it("refuses a retry for any non-quarantined status, whatever the reason code says", () => {
    for (const status of ALL_STATUSES.filter((s) => s !== "QUARANTINED")) {
      expect(canRetryScan(status, "SCANNER_UNAVAILABLE")).toBe(false);
    }
  });

  it("refuses a retry when there is no reason code at all", () => {
    expect(canRetryScan("QUARANTINED", null)).toBe(false);
  });
});

describe("documents cut off by a restart", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  const old = new Date(now.getTime() - SCAN_LEASE_MS);
  const recent = new Date(now.getTime() - SCAN_LEASE_MS + 1);
  const document = { uploadedAt: old, scanStartedAt: null, scannedAt: null, extractionStartedAt: null };

  it("offers a retry for an old scan, not for one that may still be running", () => {
    for (const status of ["UPLOADED", "SCANNING"] as const) {
      expect(isInterrupted({ ...document, status }, now)).toBe(true);
      expect(isInterrupted({ ...document, status, uploadedAt: recent }, now)).toBe(false);
      // A rescan of an old upload: the time of the scan counts, not of the upload.
      expect(isInterrupted({ ...document, status, scanStartedAt: recent }, now)).toBe(false);
      expect(isInterrupted({ ...document, status, scanStartedAt: old }, now)).toBe(true);
    }
  });

  it("does not call a file interrupted right after its clean scan", () => {
    expect(isInterrupted({ ...document, status: "CLEAN", scannedAt: recent }, now)).toBe(false);
    expect(isInterrupted({ ...document, status: "CLEAN", scannedAt: old }, now)).toBe(true);
  });

  it("offers a retry for an old reading, not for one that may still be running", () => {
    expect(isInterrupted({ ...document, status: "EXTRACTING", extractionStartedAt: old }, now)).toBe(true);
    expect(isInterrupted({ ...document, status: "EXTRACTING", extractionStartedAt: recent }, now)).toBe(false);
  });

  it("never touches a document that is finished or quarantined", () => {
    for (const status of ["QUARANTINED", "EXTRACTED", "FAILED"] as const) {
      expect(isInterrupted({ ...document, status, scanStartedAt: old, extractionStartedAt: old }, now)).toBe(false);
      expect(isInProgress(status)).toBe(false);
    }
  });
});

describe("scan verdicts", () => {
  it("advances only on a clean verdict", () => {
    expect(decideFromVerdict({ outcome: "clean", scannerName: "x" })).toEqual({ advance: true });
  });

  it("quarantines an infected file", () => {
    expect(
      decideFromVerdict({ outcome: "infected", scannerName: "x", signature: "Eicar-Test" }),
    ).toEqual({ advance: false, reasonCode: "MALWARE_DETECTED" });
  });

  it("fails closed when the scanner cannot answer", () => {
    // The important one. An unscanned document must be handled exactly like
    // an infected one — never waved through as a dev-mode convenience.
    expect(
      decideFromVerdict({ outcome: "unavailable", scannerName: "x", detail: "timeout" }),
    ).toEqual({
      advance: false,
      reasonCode: "SCANNER_UNAVAILABLE",
    });
  });

  it("defaults to a scanner that quarantines when none is configured", async () => {
    const scanner = createScanner({});
    expect(scanner.name).toBe(nullScanner.name);
    const verdict = await scanner.scan(new Uint8Array([1, 2, 3]));
    expect(decideFromVerdict(verdict).advance).toBe(false);
  });

  it("does not silently disable scanning when the scanner URL is malformed", async () => {
    const scanner = createScanner({ RESUMATCH_SCANNER_URL: "not a url" });
    const verdict = await scanner.scan(new Uint8Array([1]));
    expect(decideFromVerdict(verdict).advance).toBe(false);
  });
});

describe("the insecure dev scanner", () => {
  it("is available in development, so the pipeline can be exercised locally", async () => {
    const scanner = createScanner({
      NODE_ENV: "development",
      RESUMATCH_SCANNER: INSECURE_DEV_SCANNER_VALUE,
    });
    const verdict = await scanner.scan(new Uint8Array([1]));
    expect(decideFromVerdict(verdict).advance).toBe(true);
  });

  it("is refused on every deployed environment, whatever the variable says", async () => {
    // The point of the control: setting this in production changes nothing.
    for (const deployed of [
      { NODE_ENV: "production" },
      { RESUMATCH_ENVIRONMENT: "production" },
      { RESUMATCH_ENVIRONMENT: "staging" },
      { NODE_ENV: "development", RESUMATCH_ENVIRONMENT: "staging" },
    ]) {
      const scanner = createScanner({ ...deployed, RESUMATCH_SCANNER: INSECURE_DEV_SCANNER_VALUE });
      const verdict = await scanner.scan(new Uint8Array([1]));
      expect(decideFromVerdict(verdict).advance).toBe(false);
    }
  });

  it("is selected only by its exact literal, never by a truthy value", async () => {
    for (const value of ["true", "1", "yes", "insecure", "accept-all", "INSECURE-ACCEPT-ALL"]) {
      const scanner = createScanner({ NODE_ENV: "development", RESUMATCH_SCANNER: value });
      const verdict = await scanner.scan(new Uint8Array([1]));
      expect(decideFromVerdict(verdict).advance).toBe(false);
    }
  });

  it("names itself on the verdict, so documents cleared this way stay identifiable", async () => {
    const scanner = createScanner({
      NODE_ENV: "development",
      RESUMATCH_SCANNER: INSECURE_DEV_SCANNER_VALUE,
    });
    const verdict = await scanner.scan(new Uint8Array([1]));
    expect(verdict.scannerName).toContain("insecure");
  });
});
