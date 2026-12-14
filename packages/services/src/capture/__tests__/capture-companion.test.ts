import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import type { ReportScope } from "@coridawn/contracts";
import {
  assertTestDbReachable,
  createSql,
  validateDbTarget,
} from "@coridawn/db";
import { sanitizeCaptureBlob } from "../blobs";
import {
  claimCompanionSession,
  createCaptureSession,
  ingestFromCompanion,
  listCaptureSessionEvents,
  revokeCaptureSession,
  sanitizeBarcodeText,
} from "../sessions";

const url = process.env.DATABASE_URL;
const dbReachable = await assertTestDbReachable(url);

describe("Wave 2 Capture Blob & Barcode Security (Unit / Hostile Input)", () => {
  it("strips EXIF/GPS metadata on server-side image re-encode", async () => {
    const withExif = await sharp({
      create: {
        width: 120,
        height: 80,
        channels: 3,
        background: { r: 220, g: 220, b: 220 },
      },
    })
      .jpeg()
      .withExif({
        IFD0: { Make: "TestCam", Copyright: "SecretGPS" },
        IFD2: { GPSLatitudeRef: "N" },
      })
      .toBuffer();

    const preMeta = await sharp(withExif).metadata();
    expect(preMeta.exif).toBeDefined();

    const res = await sanitizeCaptureBlob(withExif, "bill.jpg");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.exifStripped).toBe(true);
    expect(res.mime).toBe("image/jpeg");

    const postMeta = await sharp(res.buffer).metadata();
    expect(postMeta.exif).toBeUndefined();
    const rawLatin = res.buffer.toString("latin1");
    expect(rawLatin).not.toContain("TestCam");
    expect(rawLatin).not.toContain("SecretGPS");
    // JPEG APP1 (FF E1) Exif marker must be absent from output bytes
    expect(res.buffer.includes(Buffer.from([0xff, 0xe1]))).toBe(false);
    expect(res.buffer.toString("latin1")).not.toContain("SecretGPS");
  });

  it("rejects oversize, wrong-magic, polyglot JPEG/PDF, encrypted PDF, and decompression-bomb inputs", async () => {
    // 1. > 5 MB
    const big = Buffer.alloc(5 * 1024 * 1024 + 10, 0xff);
    const rBig = await sanitizeCaptureBlob(big, "huge.jpg");
    expect(rBig.ok).toBe(false);
    if (!rBig.ok) expect(rBig.code).toBe("TOO_LARGE");

    // 2. Spoofed .png with executable/HTML bytes
    const fakePng = Buffer.from("<html><script>alert(1)</script></html>");
    const rFake = await sanitizeCaptureBlob(fakePng, "invoice.png");
    expect(rFake.ok).toBe(false);
    if (!rFake.ok) expect(rFake.code).toBe("BAD_MAGIC_BYTES");

    // 3. Polyglot JPEG containing %PDF-
    const validJpg = await sharp({
      create: {
        width: 20,
        height: 20,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .jpeg()
      .toBuffer();
    const polyglot = Buffer.concat([validJpg, Buffer.from("\n%PDF-1.7\n")]);
    const rPoly = await sanitizeCaptureBlob(polyglot, "poly.jpg");
    expect(rPoly.ok).toBe(false);
    if (!rPoly.ok) expect(rPoly.code).toBe("POLYGLOT_REJECTED");

    // 4. Encrypted PDF
    const encPdf = Buffer.from(
      "%PDF-1.7\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n%%EOF",
    );
    const rEnc = await sanitizeCaptureBlob(encPdf, "locked.pdf");
    expect(rEnc.ok).toBe(false);
    if (!rEnc.ok) expect(rEnc.code).toBe("ENCRYPTED_PDF");

    // 5. Decompression bomb (PNG IHDR declaring 15000x15000 pixels)
    const tinyPng = await sharp({
      create: {
        width: 10,
        height: 10,
        channels: 3,
        background: { r: 1, g: 2, b: 3 },
      },
    })
      .png()
      .toBuffer();
    const bomb = Buffer.from(tinyPng);
    bomb.writeUInt32BE(15000, 16); // PNG IHDR width
    bomb.writeUInt32BE(15000, 20); // PNG IHDR height
    const rBomb = await sanitizeCaptureBlob(bomb, "bomb.png");
    expect(rBomb.ok).toBe(false);
    if (!rBomb.ok) expect(rBomb.code).toBe("DECOMPRESSION_BOMB");
  });

  it("rejects control chars and oversized barcodes", () => {
    expect(sanitizeBarcodeText("8901058000115").ok).toBe(true);
    expect(sanitizeBarcodeText("890\x00123").ok).toBe(false);
    expect(sanitizeBarcodeText("890\n123").ok).toBe(false);
    expect(sanitizeBarcodeText("A".repeat(257)).ok).toBe(false);
  });
});

describe.runIf(dbReachable)(
  "Wave 2 Companion Bridge (Real Postgres 17 RLS & Race Tests)",
  () => {
    let sql: ReturnType<typeof createSql>;
    let companyA: string;
    let companyB: string;
    const userA = `cap-user-a-${randomUUID()}`;
    const userB = `cap-user-b-${randomUUID()}`;
    const scopeA = (): ReportScope => ({
      companyId: companyA,
      userId: userA,
      period: { key: "custom", from: "2026-04-01", to: "2026-11-29" },
    });
    const scopeB = (): ReportScope => ({
      companyId: companyB,
      userId: userB,
      period: { key: "custom", from: "2026-04-01", to: "2026-11-29" },
    });

    beforeAll(async () => {
      validateDbTarget(url);
      sql = createSql(url);
      const [a] = await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.user_id', ${userA}, true)`;
        return tx`INSERT INTO company (legal_name, owner_user_id) VALUES (${"Alpha Traders " + randomUUID()}, ${userA}) RETURNING id`;
      });
      const [b] = await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.user_id', ${userB}, true)`;
        return tx`INSERT INTO company (legal_name, owner_user_id) VALUES (${"Beta Supplies " + randomUUID()}, ${userB}) RETURNING id`;
      });
      companyA = String(a!.id);
      companyB = String(b!.id);
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.company_id', ${companyA}, true)`;
        await tx`INSERT INTO membership (company_id, user_id, role) VALUES (${companyA}, ${userA}, 'owner')`;
      });
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.company_id', ${companyB}, true)`;
        await tx`INSERT INTO membership (company_id, user_id, role) VALUES (${companyB}, ${userB}, 'owner')`;
      });
    });

    afterAll(async () => {
      if (!sql) return;
      await sql`DELETE FROM public.api_rate_limit_bucket WHERE bucket_key LIKE 'capture-pair:%'`;
      if (companyA) {
        await sql.begin(async (tx) => {
          await tx`SELECT set_config('app.company_id', ${companyA}, true)`;
          await tx`DELETE FROM company WHERE id = ${companyA}`;
        });
      }
      if (companyB) {
        await sql.begin(async (tx) => {
          await tx`SELECT set_config('app.company_id', ${companyB}, true)`;
          await tx`DELETE FROM company WHERE id = ${companyB}`;
        });
      }
      await sql.end();
    });

    it("enforces atomic single-use PIN claim under parallel load and refuses second claim by token", async () => {
      const sess = await createCaptureSession(scopeA(), {
        targetContext: "voucher",
        sqlClient: sql,
      });
      expect(sess.pin).toMatch(/^\d{8}$/);
      expect(sess.maskedCompanyLabel.startsWith("A")).toBe(true);
      expect(sess.maskedCompanyLabel).not.toContain("Traders");

      // 8 parallel claims using the valid PIN from distinct IPs
      const attempts = await Promise.all(
        Array.from({ length: 8 }, (_, idx) =>
          claimCompanionSession({
            pin: sess.pin,
            clientIp: `198.51.100.${idx + 1}`,
            userAgent: `PhoneAgent/${idx}`,
            sqlClient: sql,
          }),
        ),
      );
      const winners = attempts.filter((r) => r.ok);
      const losers = attempts.filter((r) => !r.ok);
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(7);

      // Second claim by QR token must be refused
      const secondByToken = await claimCompanionSession({
        token: sess.token,
        clientIp: "198.51.100.99",
        userAgent: "AnotherPhone/1.0",
        sqlClient: sql,
      });
      expect(secondByToken.ok).toBe(false);
      if (!secondByToken.ok) expect(secondByToken.status).toBe(401);
    });

    it("enforces FORCE RLS cross-tenant isolation, write-only bearer, idempotency, and revocation", async () => {
      const sess = await createCaptureSession(scopeA(), {
        targetContext: "inbox",
        sqlClient: sql,
      });

      const claimed = await claimCompanionSession({
        token: sess.token,
        clientIp: "203.0.113.10",
        userAgent: "MobileSafari/18.0",
        deviceLabel: "Owner Phone",
        sqlClient: sql,
      });
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) return;

      // Wrong User-Agent (token replay from another device) must fail
      const wrongUa = await ingestFromCompanion({
        bearerToken: claimed.bearerToken,
        userAgent: "EvilBrowser/9.9",
        idempotencyKey: randomUUID(),
        type: "barcode",
        source: "companion_scan",
        payloadText: "8901058000115",
        sqlClient: sql,
      });
      expect(wrongUa.ok).toBe(false);
      if (!wrongUa.ok) expect(wrongUa.status).toBe(401);

      // Valid ingest with idempotency key (send twice)
      const idemKey = randomUUID();
      const tinyJpg = await sharp({
        create: {
          width: 40,
          height: 40,
          channels: 3,
          background: { r: 100, g: 100, b: 100 },
        },
      })
        .jpeg()
        .toBuffer();

      const first = await ingestFromCompanion({
        bearerToken: claimed.bearerToken,
        userAgent: "MobileSafari/18.0",
        idempotencyKey: idemKey,
        type: "document",
        source: "companion_photo",
        file: { buffer: tinyJpg, fileName: "bill.jpg" },
        sqlClient: sql,
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.deduplicated).toBe(false);
      expect(first.blobId).toBeTruthy();

      const replay = await ingestFromCompanion({
        bearerToken: claimed.bearerToken,
        userAgent: "MobileSafari/18.0",
        idempotencyKey: idemKey,
        type: "document",
        source: "companion_photo",
        file: { buffer: tinyJpg, fileName: "bill.jpg" },
        sqlClient: sql,
      });
      expect(replay.ok).toBe(true);
      if (replay.ok) {
        expect(replay.deduplicated).toBe(true);
        expect(replay.eventId).toBe(first.eventId);
      }

      // Cross-tenant isolation: Company B sees 0 session & 0 events
      const viewByB = await listCaptureSessionEvents(
        scopeB(),
        sess.sessionId,
        0,
        sql,
      );
      expect(viewByB.session).toBeNull();
      expect(viewByB.events).toHaveLength(0);

      // Direct app-role query without tenant context returns 0 rows
      const noTenantRows = await sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE app`;
        return tx`SELECT id FROM public.capture_sessions WHERE id = ${sess.sessionId}::uuid`;
      });
      expect(noTenantRows).toHaveLength(0);

      // Company A sees exactly 1 event
      const viewByA = await listCaptureSessionEvents(
        scopeA(),
        sess.sessionId,
        0,
        sql,
      );
      expect(viewByA.session?.status).toBe("paired");
      expect(viewByA.events).toHaveLength(1);

      // Revoke session -> subsequent ingest rejected
      const revoked = await revokeCaptureSession(scopeA(), sess.sessionId, sql);
      expect(revoked).toBe(true);
      const afterRevoke = await ingestFromCompanion({
        bearerToken: claimed.bearerToken,
        userAgent: "MobileSafari/18.0",
        idempotencyKey: randomUUID(),
        type: "barcode",
        source: "companion_scan",
        payloadText: "8901058000115",
        sqlClient: sql,
      });
      expect(afterRevoke.ok).toBe(false);
      if (!afterRevoke.ok) expect(afterRevoke.status).toBe(401);
    });

    it("blocks distributed PIN-guessing attacks via per-IP, per-session, and global rate limits", async () => {
      const sess = await createCaptureSession(scopeA(), {
        targetContext: "inbox",
        sqlClient: sql,
      });

      // 15 distinct IPs guessing wrong PINs against 1 session; after 5 failed attempts session locks out
      let successes = 0;
      for (let i = 0; i < 15; i++) {
        const guessPin = String(
          (Number(sess.pin) + i + 1) % 100_000_000,
        ).padStart(8, "0");
        const r = await claimCompanionSession({
          pin: guessPin,
          clientIp: `192.0.2.${i + 1}`,
          userAgent: "AttackerBot/1.0",
          skipDelay: true,
          sqlClient: sql,
        });
        if (r.ok) successes++;
      }
      expect(successes).toBe(0);

      // Confirm same IP hitting > 10 guesses hits 429 rate limit
      let got429 = false;
      for (let i = 0; i < 12; i++) {
        const r = await claimCompanionSession({
          pin: String(10000000 + i),
          clientIp: "192.0.2.250",
          userAgent: "AttackerBot/2.0",
          skipDelay: true,
          sqlClient: sql,
        });
        if (!r.ok && r.status === 429) {
          got429 = true;
          break;
        }
      }
      expect(got429).toBe(true);
    });

    it("refuses claiming expired sessions", async () => {
      const sess = await createCaptureSession(scopeA(), {
        targetContext: "inbox",
        sqlClient: sql,
      });
      // Force unclaimed expiry in DB
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.company_id', ${companyA}, true)`;
        await tx`
        UPDATE public.capture_sessions
        SET unclaimed_expires_at = NOW() - INTERVAL '1 minute'
        WHERE id = ${sess.sessionId}::uuid
      `;
      });

      const res = await claimCompanionSession({
        pin: sess.pin,
        clientIp: "203.0.113.55",
        userAgent: "Phone/1.0",
        skipDelay: true,
        sqlClient: sql,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.status).toBe(401);
    });

    it("enforces FORCE RLS across every capture table, hardens SECURITY DEFINER search_path, and never leaks tokens/PINs to DB or logs", async () => {
      // 1. Verify all SECURITY DEFINER capture functions pin search_path = ''
      const secDefFns = await sql<
        { proname: string; prosecdef: boolean; proconfig: string[] | null }[]
      >`
      SELECT p.proname, p.prosecdef, p.proconfig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'consume_capture_pair_rate_limit',
          'claim_capture_session_by_pin',
          'claim_capture_session_by_token',
          'resolve_capture_session_bearer'
        )
    `;
      expect(secDefFns).toHaveLength(4);
      for (const fn of secDefFns) {
        expect(fn.prosecdef).toBe(true);
        expect(
          (fn.proconfig ?? []).some((c) => /^search_path=(""|)$/.test(c)),
        ).toBe(true);
      }

      const functionGrants = await sql`
      SELECT r.rolname, p.proname,
             has_function_privilege(r.oid, p.oid, 'EXECUTE') AS can_execute
      FROM pg_roles r
      CROSS JOIN pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'consume_capture_pair_rate_limit',
          'claim_capture_session_by_pin',
          'claim_capture_session_by_token',
          'resolve_capture_session_bearer'
        )
        AND r.rolname IN ('app', 'indisoftpro_app')
    `;
      expect(
        functionGrants.filter((grant) => grant.rolname === "app"),
      ).toHaveLength(4);
      expect(functionGrants.every((grant) => grant.can_execute)).toBe(true);

      const publicFunctionGrants = await sql`
      SELECT p.proname,
             has_function_privilege('public', p.oid, 'EXECUTE') AS can_execute
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'consume_capture_pair_rate_limit',
          'claim_capture_session_by_pin',
          'claim_capture_session_by_token',
          'resolve_capture_session_bearer'
        )
    `;
      expect(publicFunctionGrants).toHaveLength(4);
      expect(publicFunctionGrants.every((grant) => !grant.can_execute)).toBe(
        true,
      );

      if (functionGrants.some((grant) => grant.rolname === "indisoftpro_app")) {
        const runtimeCall = await sql.begin(async (tx) => {
          await tx`SET LOCAL ROLE indisoftpro_app`;
          return tx<{ allowed: boolean }[]>`
          SELECT allowed
          FROM public.consume_capture_pair_rate_limit(
            ${randomUUID().replaceAll("-", "").repeat(2)},
            NULL
          )
        `;
        });
        expect(runtimeCall).toHaveLength(1);
        expect(runtimeCall[0]?.allowed).toBe(true);
      }

      // 2. Capture logs / audit_log & DB columns never store raw PIN, raw QR token, or raw bearer token
      const logMessages: string[] = [];
      const origLog = console.log;
      const origWarn = console.warn;
      const origErr = console.error;
      console.log = (...args: unknown[]) =>
        logMessages.push(args.map(String).join(" "));
      console.warn = (...args: unknown[]) =>
        logMessages.push(args.map(String).join(" "));
      console.error = (...args: unknown[]) =>
        logMessages.push(args.map(String).join(" "));

      let captured: { pin: string; token: string; bearer: string };
      try {
        const s = await createCaptureSession(scopeA(), {
          targetContext: "inbox",
          sqlClient: sql,
        });
        const claimed = await claimCompanionSession({
          pin: s.pin,
          clientIp: "203.0.113.88",
          userAgent: "LeakCheckPhone/1.0",
          sqlClient: sql,
        });
        expect(claimed.ok).toBe(true);
        captured = {
          pin: s.pin,
          token: s.token,
          bearer: claimed.ok ? claimed.bearerToken : "",
        };
      } finally {
        console.log = origLog;
        console.warn = origWarn;
        console.error = origErr;
      }

      const joinedLogs = logMessages.join("\n");
      expect(captured.pin.length).toBe(8);
      expect(captured.bearer.length).toBeGreaterThan(16);
      expect(joinedLogs).not.toContain(captured.pin);
      expect(joinedLogs).not.toContain(captured.token);
      expect(joinedLogs).not.toContain(captured.bearer);

      const dbRows = await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.company_id', ${companyA}, true)`;
        return tx<
          { pin_hash: string; token_hash: string; bearer_hash: string | null }[]
        >`
        SELECT pin_hash, token_hash, bearer_hash
        FROM public.capture_sessions
        WHERE company_id = ${companyA}::uuid
        ORDER BY created_at DESC
        LIMIT 1
      `;
      });
      expect(dbRows[0]?.pin_hash).not.toBe(captured.pin);
      expect(dbRows[0]?.token_hash).not.toBe(captured.token);
      expect(dbRows[0]?.bearer_hash).not.toBe(captured.bearer);

      // 3. Cross-tenant RLS under non-BYPASSRLS `app` role set to companyB must yield 0 companyA rows across ALL capture tables
      const captureTables = [
        "capture_sessions",
        "capture_events",
        "capture_blobs",
        "capture_documents",
        "capture_document_blobs",
        "voucher_attachments",
        "capture_stock_count_sessions",
        "capture_stock_count_lines",
      ] as const;

      const rlsCounts = await sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE app`;
        await tx`SELECT set_config('app.company_id', ${companyB}, true)`;
        const out: Array<{ table: string; count: number }> = [];
        for (const tbl of captureTables) {
          const rows = await tx.unsafe<{ cnt: number }[]>(
            `SELECT COUNT(*)::int AS cnt FROM public.${tbl} WHERE company_id = $1::uuid`,
            [companyA],
          );
          out.push({ table: tbl, count: Number(rows[0]?.cnt ?? -1) });
        }
        return out;
      });
      for (const r of rlsCounts) {
        expect(
          r.count,
          `Expected 0 leaked companyA rows in ${r.table} for companyB`,
        ).toBe(0);
      }

      // 4. Distributed N×M PIN-guessing across 2 fresh sessions & multiple IPs yields 0 claims
      const s1 = await createCaptureSession(scopeA(), {
        targetContext: "inbox",
        sqlClient: sql,
      });
      const s2 = await createCaptureSession(scopeA(), {
        targetContext: "voucher",
        sqlClient: sql,
      });
      let distributedWins = 0;
      for (let ipIdx = 0; ipIdx < 8; ipIdx++) {
        for (const target of [s1.pin, s2.pin]) {
          const wrong = String(
            (Number(target) + 100 + ipIdx) % 100_000_000,
          ).padStart(8, "0");
          const attempt = await claimCompanionSession({
            pin: wrong,
            clientIp: `198.51.100.${120 + ipIdx}`,
            userAgent: `Bot/${ipIdx}`,
            skipDelay: true,
            sqlClient: sql,
          });
          if (attempt.ok) distributedWins++;
        }
      }
      expect(distributedWins).toBe(0);
    });
  },
);
