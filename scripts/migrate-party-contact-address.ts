import { sql } from "drizzle-orm";
import { createDb, createSql } from "../packages/db/src/index";
import { parseAndMigratePartyAddressContact } from "../packages/services/src/parties/address-parser";

const APPLY = process.argv.includes("--apply");

interface PartyRow {
  id: string;
  company_id: string;
  name: string;
  address: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state_code: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
}

export async function migratePartyContactsAndAddresses(options: {
  apply: boolean;
}): Promise<{
  scanned: number;
  changed: number;
  phoneExtractedForReview: number;
  pincodeExtracted: number;
}> {
  const client = createSql();
  const db = createDb();

  const companies = (await client`
    SELECT DISTINCT company_id::text AS company_id
    FROM account
    WHERE is_party = true
      AND address IS NOT NULL
  `) as Array<{ company_id: string }>;

  let scanned = 0;
  let changed = 0;
  let phoneExtractedForReview = 0;
  let pincodeExtracted = 0;

  for (const co of companies) {
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.company_id', ${co.company_id}, true)`,
      );

      const rows = (await tx.execute<PartyRow>(sql`
        SELECT
          id::text AS id,
          company_id::text AS company_id,
          name,
          address,
          address_line1,
          address_line2,
          city,
          state_code,
          pincode,
          phone,
          email
        FROM account
        WHERE company_id = ${co.company_id}::uuid
          AND is_party = true
          AND address IS NOT NULL
        ORDER BY name ASC
      `)) as PartyRow[];

      for (const row of rows) {
        scanned += 1;
        const parsed = parseAndMigratePartyAddressContact({
          address: row.address,
          addressLine1: row.address_line1,
          addressLine2: row.address_line2,
          city: row.city,
          stateCode: row.state_code,
          pincode: row.pincode,
          phone: row.phone,
          email: row.email,
        });

        const hasChanges =
          parsed.addressLine1 !== row.address_line1 ||
          parsed.addressLine2 !== row.address_line2 ||
          parsed.city !== row.city ||
          parsed.pincode !== row.pincode ||
          parsed.phone !== row.phone ||
          parsed.email !== row.email ||
          parsed.phoneExtractedReview;

        if (!hasChanges) continue;

        changed += 1;
        if (parsed.phoneExtractedReview) phoneExtractedForReview += 1;
        if (!row.pincode && parsed.pincode) pincodeExtracted += 1;

        if (options.apply) {
          await tx.execute(sql`
            UPDATE account
            SET address = ${parsed.cleanAddress},
                address_line1 = ${parsed.addressLine1},
                address_line2 = ${parsed.addressLine2},
                city = ${parsed.city},
                pincode = ${parsed.pincode},
                phone = ${parsed.phone},
                email = ${parsed.email},
                phone_extracted_review = ${parsed.phoneExtractedReview},
                updated_at = NOW()
            WHERE company_id = ${co.company_id}::uuid
              AND id = ${row.id}::uuid
          `);
        }
      }
    });
  }

  return {
    scanned,
    changed,
    phoneExtractedForReview,
    pincodeExtracted,
  };
}

if (
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith("migrate-party-contact-address.ts")
) {
  const summary = await migratePartyContactsAndAddresses({ apply: APPLY });
  console.log(
    JSON.stringify(
      {
        mode: APPLY ? "apply" : "dry-run",
        ...summary,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}
