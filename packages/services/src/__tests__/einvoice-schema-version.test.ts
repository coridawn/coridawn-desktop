import { describe, expect, it } from "vitest";
import {
  NIC_EINVOICE_API_VERSION,
  NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION,
  NIC_EINVOICE_SCHEMA_VERSION,
  NIC_EINVOICE_SUPPORTED_API_VERSIONS,
  NIC_EINVOICE_SUPPORTED_VERSIONS,
  selectNicEInvoiceSchemaProfile,
} from "../gst/einvoice-schema";

describe("NIC e-Invoice versioned schema selector (BLK-014 / T6)", () => {
  it("separates JSON payload Version '1.1' from IRP API versions '1.03' / '1.04'", () => {
    expect(NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION).toBe("1.1");
    expect(NIC_EINVOICE_SCHEMA_VERSION).toBe("1.1");
    expect(NIC_EINVOICE_API_VERSION).toBe("1.03");
    expect(NIC_EINVOICE_SUPPORTED_API_VERSIONS).toEqual(["1.03", "1.04"]);
    expect(NIC_EINVOICE_SUPPORTED_VERSIONS).toEqual(["1.03", "1.04"]);

    const v103 = selectNicEInvoiceSchemaProfile("1.03");
    expect(v103.version).toBe("1.03");
    expect(v103.apiVersion).toBe("1.03");
    expect(v103.irnPayloadVersion).toBe("1.1");
    expect(v103.authEndpointPrefix).toBe("/v1.03");
    expect(v103.supportsForceRefreshAccessToken).toBe(false);

    const v104 = selectNicEInvoiceSchemaProfile("1.04");
    expect(v104.version).toBe("1.04");
    expect(v104.apiVersion).toBe("1.04");
    expect(v104.irnPayloadVersion).toBe("1.1");
    expect(v104.authEndpointPrefix).toBe("/v1.04");
    expect(v104.supportsForceRefreshAccessToken).toBe(true);
  });
});
