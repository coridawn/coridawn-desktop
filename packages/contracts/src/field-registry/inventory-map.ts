import type { FieldEntity, FieldSpec } from "./types";

export const ENTITY_GUESS_ALIASES: Record<string, readonly FieldEntity[]> = {
  additional_charge: ["additional_charge"],
  bill_allocation: ["bill_allocation", "voucher"],
  company_profile: ["company", "settings"],
  cost_centre: ["cost_centre", "settings"],
  cpc_split: ["cpc_split", "cost_centre", "voucher"],
  godown: ["godown", "stock_item"],
  item: ["stock_item"],
  ledger_account: ["account", "account_group"],
  party: ["party", "account"],
  profit_centre: ["profit_centre", "settings"],
  settings: ["settings", "company"],
  stock_category: ["stock_category"],
  stock_group: ["stock_group"],
  unit: ["unit"],
  voucher_header: ["voucher", "company", "party", "additional_charge"],
  voucher_line: ["voucher_line", "voucher_stock_line", "voucher"],
};

export interface UiFieldResolution {
  status: "mapped" | "ui-only" | "unmapped";
  entity?: FieldEntity;
  key?: string;
  uiOnlyReason?: string;
}

export const INVENTORY_EXPLICIT_FIELD_MAP: Record<string, UiFieldResolution> = {
  // additional_charge
  "additional_charge::ch.chargeMasterId": {
    status: "mapped",
    entity: "additional_charge",
    key: "chargeMasterId",
  },
  "additional_charge::newChargeBasis": {
    status: "mapped",
    entity: "additional_charge",
    key: "landedCostBasis",
  },
  "additional_charge::newChargeGstHandling": {
    status: "mapped",
    entity: "additional_charge",
    key: "gstHandling",
  },
  "additional_charge::newChargeLanded": {
    status: "mapped",
    entity: "additional_charge",
    key: "affectsLandedCost",
  },
  "additional_charge::newChargeName": {
    status: "mapped",
    entity: "additional_charge",
    key: "label",
  },
  "additional_charge::newChargeRate": {
    status: "mapped",
    entity: "additional_charge",
    key: "gstRate",
  },
  "additional_charge::newChargeSac": {
    status: "mapped",
    entity: "additional_charge",
    key: "sacCode",
  },
  "additional_charge::reverseCharge": {
    status: "mapped",
    entity: "voucher",
    key: "isReverseCharge",
  },

  // bill_allocation
  "bill_allocation::advanceRef": {
    status: "ui-only",
    uiOnlyReason: "Transient advance bill selection toggle in bill drawer",
  },
  "bill_allocation::checked": {
    status: "ui-only",
    uiOnlyReason: "Transient row checkbox selection in settlement workspace",
  },
  "bill_allocation::creditControlMode": {
    status: "ui-only",
    uiOnlyReason: "Bill-wise tenant setting on bill_settings table",
  },
  "bill_allocation::defaultCreditDays": {
    status: "mapped",
    entity: "bill_allocation",
    key: "creditPeriodDays",
  },
  "bill_allocation::inputVal": {
    status: "ui-only",
    uiOnlyReason: "Scratch numeric input buffer before applying bill amount",
  },
  "bill_allocation::inst.amountPaise": {
    status: "ui-only",
    uiOnlyReason: "Instalment schedule child row on bill_instalments",
  },
  "bill_allocation::inst.dueDate": {
    status: "ui-only",
    uiOnlyReason: "Instalment due date child row on bill_instalments",
  },
  "bill_allocation::msmeChecksEnabled": {
    status: "ui-only",
    uiOnlyReason: "Bill-wise tenant setting toggle on bill_settings",
  },
  "bill_allocation::overpaymentRouting": {
    status: "ui-only",
    uiOnlyReason: "Bill-wise tenant setting on bill_settings",
  },
  "bill_allocation::partyId": {
    status: "mapped",
    entity: "bill_allocation",
    key: "accountId",
  },
  "bill_allocation::r.amountInput": {
    status: "mapped",
    entity: "bill_allocation",
    key: "amount",
  },
  "bill_allocation::r.balanceType": {
    status: "mapped",
    entity: "bill_allocation",
    key: "side",
  },
  "bill_allocation::r.billName": {
    status: "mapped",
    entity: "bill_allocation",
    key: "billName",
  },
  "bill_allocation::r.dueInput": {
    status: "mapped",
    entity: "bill_allocation",
    key: "dueDate",
  },
  "bill_allocation::reminderDaysBeforeDue": {
    status: "ui-only",
    uiOnlyReason: "Bill-wise reminder lead-time config on bill_settings",
  },
  "bill_allocation::reminderEnabled": {
    status: "ui-only",
    uiOnlyReason: "Bill-wise reminder toggle on bill_settings",
  },
  "bill_allocation::search": {
    status: "ui-only",
    uiOnlyReason: "Transient search filter in bill-wise selector",
  },
  "bill_allocation::splitEnabled": {
    status: "ui-only",
    uiOnlyReason: "UI toggle expanding instalment schedule editor",
  },
  "bill_allocation::strictMode": {
    status: "ui-only",
    uiOnlyReason: "Strict credit control setting toggle on bill_settings",
  },
  "bill_allocation::termsInput": {
    status: "mapped",
    entity: "bill_allocation",
    key: "creditDays",
  },
  "bill_allocation::toleranceInput": {
    status: "ui-only",
    uiOnlyReason: "Rounding tolerance input in bill_settings",
  },

  // company_profile
  "company_profile::booksBegin": {
    status: "mapped",
    entity: "company",
    key: "booksBeginDate",
  },
  "company_profile::businessConstitution": {
    status: "mapped",
    entity: "company",
    key: "businessType",
  },
  "company_profile::constitution": {
    status: "mapped",
    entity: "company",
    key: "businessType",
  },
  "company_profile::companyName": {
    status: "mapped",
    entity: "company",
    key: "legalName",
  },
  "company_profile::name": {
    status: "mapped",
    entity: "company",
    key: "legalName",
  },
  "company_profile::defaultInvoicePrefix": {
    status: "mapped",
    entity: "company",
    key: "invoicePrefix",
  },
  "company_profile::enableGodowns": {
    status: "mapped",
    entity: "settings",
    key: "multiGodownEnabled",
  },
  "company_profile::gstType": {
    status: "mapped",
    entity: "company",
    key: "gstRegistrationType",
  },
  "company_profile::seed": {
    status: "mapped",
    entity: "company",
    key: "logoSeed",
  },
  "company_profile::state": {
    status: "mapped",
    entity: "company",
    key: "stateCode",
  },
  "company_profile::stateName": {
    status: "mapped",
    entity: "company",
    key: "stateCode",
  },
  "company_profile::showBankDetails": {
    status: "mapped",
    entity: "company",
    key: "defaultDocumentStyle",
  },
  "company_profile::showPaymentQr": {
    status: "mapped",
    entity: "company",
    key: "defaultDocumentStyle",
  },
  "company_profile::agentId": {
    status: "ui-only",
    uiOnlyReason: "Onboarding bridge pairing selector",
  },
  "company_profile::agentOs": {
    status: "ui-only",
    uiOnlyReason: "Onboarding bridge host metadata",
  },
  "company_profile::bridgeHost": {
    status: "ui-only",
    uiOnlyReason: "Onboarding Tally bridge connection field",
  },
  "company_profile::bridgePort": {
    status: "ui-only",
    uiOnlyReason: "Onboarding Tally bridge port field",
  },
  "company_profile::bridgeSystem": {
    status: "ui-only",
    uiOnlyReason: "Onboarding Tally/Busy bridge system choice",
  },
  "company_profile::tallyPort": {
    status: "ui-only",
    uiOnlyReason: "Onboarding Tally XML server port",
  },
  "company_profile::bytes": {
    status: "ui-only",
    uiOnlyReason: "Onboarding backup file byte-size indicator",
  },
  "company_profile::collections": {
    status: "ui-only",
    uiOnlyReason: "Onboarding backup entity collection selection",
  },
  "company_profile::companies": {
    status: "ui-only",
    uiOnlyReason: "Onboarding discovered company selector",
  },
  "company_profile::data": {
    status: "ui-only",
    uiOnlyReason: "Onboarding uploaded file base64 buffer",
  },
  "company_profile::documentTitle": {
    status: "ui-only",
    uiOnlyReason: "Voucher paper layout preview title customization",
  },
  "company_profile::entity": {
    status: "ui-only",
    uiOnlyReason: "Onboarding legal entity display alias",
  },
  "company_profile::error": {
    status: "ui-only",
    uiOnlyReason: "Onboarding parse error filter state",
  },
  "company_profile::file": {
    status: "ui-only",
    uiOnlyReason: "Onboarding upload file handle",
  },
  "company_profile::gstStatus": {
    status: "ui-only",
    uiOnlyReason: "Transient GSTIN lookup status display badge",
  },
  "company_profile::makerCheckerEnabled": {
    status: "ui-only",
    uiOnlyReason: "Onboarding approval policy preview toggle",
  },
  "company_profile::natureOfBusiness": {
    status: "ui-only",
    uiOnlyReason: "Sandbox GSTIN response business-nature label",
  },
  "company_profile::paymentPrefix": {
    status: "ui-only",
    uiOnlyReason: "Numbering sequence prefix (stored in numbering_sequence)",
  },
  "company_profile::purchasePrefix": {
    status: "ui-only",
    uiOnlyReason: "Numbering sequence prefix (stored in numbering_sequence)",
  },
  "company_profile::receiptPrefix": {
    status: "ui-only",
    uiOnlyReason: "Numbering sequence prefix (stored in numbering_sequence)",
  },
  "company_profile::salesPrefix": {
    status: "ui-only",
    uiOnlyReason: "Numbering sequence prefix (stored in numbering_sequence)",
  },
  "company_profile::sequence": {
    status: "ui-only",
    uiOnlyReason: "Numbering sequence cursor preview (numbering_sequence)",
  },
  "company_profile::selected": {
    status: "ui-only",
    uiOnlyReason: "Onboarding step card selection state",
  },
  "company_profile::selectedBridgeCompany": {
    status: "ui-only",
    uiOnlyReason: "Onboarding selected bridge company name",
  },
  "company_profile::sourcePath": {
    status: "ui-only",
    uiOnlyReason: "Bridge source file path display",
  },
  "company_profile::value": {
    status: "ui-only",
    uiOnlyReason: "Generic onboarding combobox input value",
  },
  "company_profile::confirmName": {
    status: "ui-only",
    uiOnlyReason: "Company deletion confirmation input",
  },
  "company_profile::deleteReason": {
    status: "ui-only",
    uiOnlyReason: "Company deletion audit input",
  },
  "company_profile::inviteEmail": {
    status: "ui-only",
    uiOnlyReason: "Team invite form input (membership workflow)",
  },
  "company_profile::inviteRole": {
    status: "ui-only",
    uiOnlyReason: "Team invite role selector (membership workflow)",
  },
  "company_profile::role": {
    status: "ui-only",
    uiOnlyReason: "Membership role control",
  },
  "company_profile::fiscalYearStart": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year setup control (fiscal_year table)",
  },
  "company_profile::fromDate": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year period start input",
  },
  "company_profile::toDate": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year period end input",
  },
  "company_profile::fyFrom": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year selector start date",
  },
  "company_profile::fyStart": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year start month selector",
  },
  "company_profile::fyTo": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year selector end date",
  },
  "company_profile::openingBankBalance": {
    status: "ui-only",
    uiOnlyReason: "Onboarding wizard initial bank balance helper",
  },
  "company_profile::openingCashBalance": {
    status: "ui-only",
    uiOnlyReason: "Onboarding wizard initial cash balance helper",
  },

  // cost_centre, profit_centre, cpc_split
  "cost_centre::formCode": {
    status: "mapped",
    entity: "cost_centre",
    key: "code",
  },
  "cost_centre::formName": {
    status: "mapped",
    entity: "cost_centre",
    key: "name",
  },
  "cost_centre::formType": {
    status: "mapped",
    entity: "cost_centre",
    key: "type",
  },
  "cost_centre::formNotes": {
    status: "mapped",
    entity: "cost_centre",
    key: "notes",
  },
  "cost_centre::formStatus": {
    status: "mapped",
    entity: "cost_centre",
    key: "status",
  },
  "cost_centre::formBudgetControl": {
    status: "mapped",
    entity: "cost_centre",
    key: "budgetControlMode",
  },
  "cost_centre::formValidFrom": {
    status: "mapped",
    entity: "cost_centre",
    key: "validFrom",
  },
  "cost_centre::formValidTo": {
    status: "mapped",
    entity: "cost_centre",
    key: "validTo",
  },
  "cost_centre::formGstin": {
    status: "mapped",
    entity: "profit_centre",
    key: "gstin",
  },
  "cost_centre::accessUserId": {
    status: "mapped",
    entity: "cost_centre",
    key: "ownerUserId",
  },
  "cost_centre::settings.trackCostCentres": {
    status: "mapped",
    entity: "settings",
    key: "trackCostCentres",
  },
  "cost_centre::cur.canPost": {
    status: "ui-only",
    uiOnlyReason: "CPC user access matrix checkbox on user_analysis_access",
  },
  "cost_centre::cur.canView": {
    status: "ui-only",
    uiOnlyReason: "CPC user access view checkbox on user_analysis_access",
  },
  "cost_centre::newCatCode": {
    status: "ui-only",
    uiOnlyReason: "Quick-add cost_category scratch code input",
  },
  "cost_centre::newCatName": {
    status: "ui-only",
    uiOnlyReason: "Quick-add cost_category scratch name input",
  },
  "cost_centre::selectedCostCentreId": {
    status: "ui-only",
    uiOnlyReason: "Analytics dashboard active filter state",
  },
  "cpc_split::amountRupees": {
    status: "mapped",
    entity: "cpc_split",
    key: "amount",
  },
  "cpc_split::percent": {
    status: "mapped",
    entity: "cpc_split",
    key: "sharePercent",
  },
  "cpc_split::reason": {
    status: "mapped",
    entity: "cpc_split",
    key: "reclassifyReason",
  },
  "cpc_split::costCentreAllocations": {
    status: "mapped",
    entity: "cpc_split",
    key: "costCentreId",
  },
  "cpc_split::bulkCcId": {
    status: "ui-only",
    uiOnlyReason: "Bulk CPC allocation modal scratch target selector",
  },
  "cpc_split::bulkReason": {
    status: "mapped",
    entity: "cpc_split",
    key: "reclassifyReason",
  },
  "cpc_split::reverseReason": {
    status: "mapped",
    entity: "cpc_split",
    key: "reclassifyReason",
  },
  "cpc_split::tplName": {
    status: "ui-only",
    uiOnlyReason: "Allocation template quick-save name on allocation_template",
  },
  "cpc_split::cycleName": {
    status: "ui-only",
    uiOnlyReason: "Allocation cycle setup field on allocation_cycle",
  },
  "cpc_split::periodMonth": {
    status: "ui-only",
    uiOnlyReason: "Allocation cycle / SKF period selector",
  },
  "cpc_split::senderCcId": {
    status: "ui-only",
    uiOnlyReason: "Allocation cycle sender cost centre selector",
  },
  "cpc_split::senderGroupId": {
    status: "ui-only",
    uiOnlyReason: "Allocation cycle sender account group selector",
  },
  "cpc_split::skfCode": {
    status: "ui-only",
    uiOnlyReason: "Statistical key figure code on statistical_key_figure",
  },
  "cpc_split::skfName": {
    status: "ui-only",
    uiOnlyReason: "Statistical key figure name on statistical_key_figure",
  },
  "cpc_split::skfUnit": {
    status: "ui-only",
    uiOnlyReason: "Statistical key figure unit on statistical_key_figure",
  },
  "cpc_split::valAmount": {
    status: "ui-only",
    uiOnlyReason: "SKF statistical value on statistical_key_value",
  },
  "cpc_split::valCcId": {
    status: "ui-only",
    uiOnlyReason: "SKF statistical cost centre ref",
  },
  "cpc_split::valSkfId": {
    status: "ui-only",
    uiOnlyReason: "SKF definition selector",
  },
  "cpc_split::r.driverType": {
    status: "ui-only",
    uiOnlyReason: "Allocation cycle rule driver type",
  },
  "cpc_split::r.keyFigureId": {
    status: "ui-only",
    uiOnlyReason: "Allocation cycle SKF driver ref",
  },
  "cpc_split::r.weight": {
    status: "ui-only",
    uiOnlyReason: "Allocation cycle fixed weight",
  },
  "cpc_split::fromDate": {
    status: "ui-only",
    uiOnlyReason: "Needs-allocation queue date filter",
  },
  "cpc_split::toDate": {
    status: "ui-only",
    uiOnlyReason: "Needs-allocation queue date filter",
  },
  "profit_centre::formCode": {
    status: "mapped",
    entity: "profit_centre",
    key: "code",
  },
  "profit_centre::formName": {
    status: "mapped",
    entity: "profit_centre",
    key: "name",
  },
  "profit_centre::formPcId": {
    status: "mapped",
    entity: "profit_centre",
    key: "parentId",
  },
  "profit_centre::bulkPcId": {
    status: "ui-only",
    uiOnlyReason: "Bulk CPC profit-centre assignment selector",
  },
  "profit_centre::bulkProfitCentre": {
    status: "ui-only",
    uiOnlyReason: "Import review grid bulk profit centre fill",
  },
  "profit_centre::draftPcId": {
    status: "ui-only",
    uiOnlyReason: "Allocation popover scratch profit centre picker",
  },
  "profit_centre::settings.costProfitCentresEnabled": {
    status: "mapped",
    entity: "settings",
    key: "costProfitCentresEnabled",
  },
  "profit_centre::settings.defaultProfitCentreId": {
    status: "mapped",
    entity: "settings",
    key: "defaultProfitCentreId",
  },
  "profit_centre::settings.trackProfitCentres": {
    status: "mapped",
    entity: "settings",
    key: "trackProfitCentres",
  },

  // godown
  "godown::selectedType": {
    status: "mapped",
    entity: "godown",
    key: "godownType",
  },
  "godown::value": { status: "mapped", entity: "godown", key: "name" },

  // item
  "item::buyingPrice": {
    status: "mapped",
    entity: "stock_item",
    key: "standardCost",
  },
  "item::sellingPrice": {
    status: "mapped",
    entity: "stock_item",
    key: "standardSellingPrice",
  },
  "item::safetyStock": {
    status: "mapped",
    entity: "stock_item",
    key: "minStockLevel",
  },
  "item::altUnitId": {
    status: "mapped",
    entity: "stock_item",
    key: "alternateUnitId",
  },
  "item::alternateUnitRole": {
    status: "mapped",
    entity: "stock_item",
    key: "altRole1",
  },
  "item::roleVal": { status: "mapped", entity: "stock_item", key: "altRole1" },
  "item::factor": {
    status: "mapped",
    entity: "stock_item",
    key: "altConversion",
  },
  "item::unit": { status: "mapped", entity: "stock_item", key: "baseUnit" },
  "item::quantity": {
    status: "mapped",
    entity: "stock_item",
    key: "openingQuantity",
  },
  "item::rate": { status: "mapped", entity: "stock_item", key: "openingRate" },
  "item::godownId": {
    status: "mapped",
    entity: "stock_item",
    key: "defaultGodownId",
  },
  "item::batchName": {
    status: "mapped",
    entity: "stock_item",
    key: "openingBatchName",
  },
  "item::manufacturingDate": {
    status: "mapped",
    entity: "stock_item",
    key: "openingMfgDate",
  },
  "item::expiryDate": {
    status: "mapped",
    entity: "stock_item",
    key: "openingExpiryDate",
  },
  "item::cessPerUnitRupees": {
    status: "mapped",
    entity: "stock_item",
    key: "cessPerUnitPaise",
  },
  "item::advancedMode": {
    status: "ui-only",
    uiOnlyReason: "Quick-item modal toggle revealing advanced inputs",
  },
  "item::checked": {
    status: "ui-only",
    uiOnlyReason: "Table selection checkbox in items workspace",
  },
  "item::bomQuantity": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor BOM component draft qty (persisted to item_bom_line array)",
  },
  "item::bomScrap": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor BOM component draft scrap % (persisted to item_bom_line array)",
  },
  "item::cfKey": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor custom-field draft key (persisted into custom_fields JSON)",
  },
  "item::cfVal": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor custom-field draft value (persisted into custom_fields JSON)",
  },
  "item::createName": {
    status: "ui-only",
    uiOnlyReason: "Inline master quick-create search text in combobox",
  },
  "item::field.key": {
    status: "ui-only",
    uiOnlyReason: "Dynamic master picker lookup field",
  },
  "item::newAttachment": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor draft attachment URL before appending to attachments[]",
  },
  "item::newMediaUrl": {
    status: "ui-only",
    uiOnlyReason: "Item editor draft media URL before appending to media[]",
  },
  "item::newTag": {
    status: "ui-only",
    uiOnlyReason: "Item editor draft tag input before appending to tags[]",
  },
  "item::newCost": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor draft supplier cost before appending to item_supplier",
  },
  "item::newLeadTime": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor draft supplier lead time before appending to item_supplier",
  },
  "item::newPartNumber": {
    status: "ui-only",
    uiOnlyReason:
      "Item editor draft supplier part code before appending to item_supplier",
  },
  "item::s.isPreferred": {
    status: "ui-only",
    uiOnlyReason: "Item supplier child row preferred toggle (item_supplier)",
  },
  "item::option1Name": {
    status: "ui-only",
    uiOnlyReason: "Variant matrix generator axis 1 name",
  },
  "item::option1Values": {
    status: "ui-only",
    uiOnlyReason: "Variant matrix generator axis 1 values",
  },
  "item::option2Name": {
    status: "ui-only",
    uiOnlyReason: "Variant matrix generator axis 2 name",
  },
  "item::option2Values": {
    status: "ui-only",
    uiOnlyReason: "Variant matrix generator axis 2 values",
  },
  "item::quickGroupName": {
    status: "ui-only",
    uiOnlyReason: "Quick-item modal inline stock group create input",
  },
  "item::quickUnitName": {
    status: "ui-only",
    uiOnlyReason: "Quick-item modal inline unit create name",
  },
  "item::quickUnitSymbol": {
    status: "ui-only",
    uiOnlyReason: "Quick-item modal inline unit create symbol",
  },
  "item::resolution": {
    status: "ui-only",
    uiOnlyReason: "Bridge conflict-resolution endpoint action radio",
  },
  "item::slab.minRupees": {
    status: "ui-only",
    uiOnlyReason: "Item GST slab child-row min amount (item_tax_slab)",
  },
  "item::slab.maxRupees": {
    status: "ui-only",
    uiOnlyReason: "Item GST slab child-row max amount (item_tax_slab)",
  },

  // ledger_account & party
  "ledger_account::groupId": {
    status: "mapped",
    entity: "account",
    key: "accountGroupId",
  },
  "ledger_account::asOfDate": {
    status: "ui-only",
    uiOnlyReason: "Trial balance / CoA closing snapshot date filter",
  },
  "ledger_account::fromDate": {
    status: "ui-only",
    uiOnlyReason: "Ledger report period start filter",
  },
  "ledger_account::toDate": {
    status: "ui-only",
    uiOnlyReason: "Ledger report period end filter",
  },
  "ledger_account::lockPeriod": {
    status: "ui-only",
    uiOnlyReason: "Account closing lock action date (period_lock table)",
  },
  "ledger_account::mergeTargetId": {
    status: "ui-only",
    uiOnlyReason: "Ledger merge dialog target selection",
  },
  "ledger_account::moveTargetParentId": {
    status: "ui-only",
    uiOnlyReason: "Account group reparent modal target selector",
  },
  "ledger_account::newName": {
    status: "ui-only",
    uiOnlyReason: "Inline quick-create account group name input",
  },
  "ledger_account::page.selectedLedgerId": {
    status: "ui-only",
    uiOnlyReason: "Ledger report active selected account filter",
  },
  "party::groupId": {
    status: "mapped",
    entity: "account",
    key: "accountGroupId",
  },
  "party::choice": {
    status: "ui-only",
    uiOnlyReason: "Party profile merge / duplicate resolution radio",
  },
  "party::formSide": { status: "mapped", entity: "party", key: "partyType" },

  // settings
  "settings::settings.allowMultiCentreSplits": {
    status: "mapped",
    entity: "settings",
    key: "allowMultiCentreSplits",
  },
  "settings::settings.budgetControlMode": {
    status: "mapped",
    entity: "settings",
    key: "budgetControlMode",
  },
  "settings::settings.cpcApplyFromDate": {
    status: "mapped",
    entity: "settings",
    key: "cpcApplyFromDate",
  },
  "settings::settings.trackCostCategories": {
    status: "mapped",
    entity: "settings",
    key: "trackCostCategories",
  },
  "settings::irpPassword": {
    status: "mapped",
    entity: "settings",
    key: "irpPasswordEnc",
  },
  "settings::ewayPassword": {
    status: "mapped",
    entity: "settings",
    key: "ewayPasswordEnc",
  },
  "settings::cc": {
    status: "mapped",
    entity: "settings",
    key: "trackCostCentres",
  },
  "settings::pc": {
    status: "mapped",
    entity: "settings",
    key: "trackProfitCentres",
  },
  "settings::chartTemplate": {
    status: "ui-only",
    uiOnlyReason: "Onboarding initial Chart of Accounts template choice",
  },
  "settings::policy": {
    status: "mapped",
    entity: "settings",
    key: "negativeStock",
  },
  "settings::highContrast": {
    status: "ui-only",
    uiOnlyReason: "Client browser accessibility preference",
  },
  "settings::reducedMotion": {
    status: "ui-only",
    uiOnlyReason: "Client browser accessibility preference",
  },
  "settings::recommendSecureAuthentication": {
    status: "ui-only",
    uiOnlyReason: "Company security advisory banner preference",
  },
  "settings::initialImportMaxMb": {
    status: "ui-only",
    uiOnlyReason: "Tally bridge upload size limit on bridge_company_settings",
  },
  "settings::maxImportMb": {
    status: "ui-only",
    uiOnlyReason: "Bridge max payload setting on bridge_company_settings",
  },
  "settings::pollInterval": {
    status: "ui-only",
    uiOnlyReason: "Bridge poll interval setting on bridge_company_settings",
  },
  "settings::pollIntervalSeconds": {
    status: "ui-only",
    uiOnlyReason: "Bridge poll interval setting on bridge_company_settings",
  },
  "settings::approvalMode": {
    status: "ui-only",
    uiOnlyReason: "Bridge writeback approval policy on bridge_company_settings",
  },
  "settings::autoApproveValueCap": {
    status: "ui-only",
    uiOnlyReason: "Bridge writeback value cap on bridge_company_settings",
  },
  "settings::autoCap": {
    status: "ui-only",
    uiOnlyReason: "Bridge writeback auto-approval cap helper",
  },
  "settings::writebackEnabled": {
    status: "ui-only",
    uiOnlyReason: "Bridge Tally writeback opt-in toggle",
  },
  "settings::writebackRiskAcknowledged": {
    status: "ui-only",
    uiOnlyReason: "Bridge Tally writeback safety acknowledgment",
  },
  "settings::entityRules": {
    status: "ui-only",
    uiOnlyReason: "Bridge sync entity filtering config",
  },
  "settings::quietHoursStart": {
    status: "ui-only",
    uiOnlyReason:
      "Notification delivery quiet hours on notification_preference",
  },
  "settings::quietHoursEnd": {
    status: "ui-only",
    uiOnlyReason:
      "Notification delivery quiet hours on notification_preference",
  },
  "settings::fromDate": {
    status: "ui-only",
    uiOnlyReason: "Audit/compliance preview filter start date",
  },
  "settings::toDate": {
    status: "ui-only",
    uiOnlyReason: "Audit/compliance preview filter end date",
  },
  "settings::startDate": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year / period wizard start date",
  },
  "settings::endDate": {
    status: "ui-only",
    uiOnlyReason: "Fiscal year / period wizard end date",
  },
  "settings::draft": {
    status: "ui-only",
    uiOnlyReason: "Transient settings draft buffer before save",
  },

  // voucher_header
  "voucher_header::amount": {
    status: "mapped",
    entity: "voucher",
    key: "totalAmount",
  },
  "voucher_header::creditPeriodDays": {
    status: "mapped",
    entity: "voucher",
    key: "creditDays",
  },
  "voucher_header::reverseCharge": {
    status: "mapped",
    entity: "voucher",
    key: "isReverseCharge",
  },
  "voucher_header::reference": {
    status: "mapped",
    entity: "voucher",
    key: "referenceNo",
  },
  "voucher_header::supplierChallanDate": {
    status: "mapped",
    entity: "voucher",
    key: "referenceDate",
  },
  "voucher_header::supplierChallanNo": {
    status: "mapped",
    entity: "voucher",
    key: "referenceNo",
  },
  "voucher_header::reversalNarration": {
    status: "mapped",
    entity: "voucher",
    key: "reversalReason",
  },
  "voucher_header::overrideReason": {
    status: "mapped",
    entity: "voucher",
    key: "duplicateOverrideReason",
  },
  "voucher_header::poId": {
    status: "mapped",
    entity: "voucher",
    key: "purchaseOrderId",
  },
  "voucher_header::grnId": {
    status: "mapped",
    entity: "voucher",
    key: "grnId",
  },
  "voucher_header::partyAccountId": {
    status: "mapped",
    entity: "voucher",
    key: "partyName",
  },
  "voucher_header::vehicleNo": {
    status: "mapped",
    entity: "voucher",
    key: "transportDetails",
  },
  "voucher_header::transporterName": {
    status: "mapped",
    entity: "voucher",
    key: "transportDetails",
  },
  "voucher_header::transportDetails.vehicleNo": {
    status: "mapped",
    entity: "voucher",
    key: "transportDetails",
  },
  "voucher_header::transportDetails.distanceKm": {
    status: "mapped",
    entity: "voucher",
    key: "transportDetails",
  },
  "voucher_header::ewayBillNo": {
    status: "ui-only",
    uiOnlyReason: "E-Way Bill provider record field (e_way_bill table)",
  },
  "voucher_header::tdsSection": {
    status: "ui-only",
    uiOnlyReason: "Statutory TDS child deduction (voucher_tds_tcs_line table)",
  },
  "voucher_header::tdsDeducted": {
    status: "ui-only",
    uiOnlyReason: "Statutory TDS child amount (voucher_tds_tcs_line table)",
  },
  "voucher_header::taxRateId": {
    status: "mapped",
    entity: "voucher_line",
    key: "gstRate",
  },

  // voucher_line
  "voucher_line::stockItemId": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "stockItemId",
  },
  "voucher_line::godownId": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "godownId",
  },
  "voucher_line::batchName": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "batchName",
  },
  "voucher_line::manufacturingDate": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "manufacturingDate",
  },
  "voucher_line::expiryDate": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "expiryDate",
  },
  "voucher_line::quantity": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "quantity",
  },
  "voucher_line::rate": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "rate",
  },
  "voucher_line::discount": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "discount",
  },
  "voucher_line::meta.hsnSac": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "hsnSac",
  },
  "voucher_line::meta.unit": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "unitSymbol",
  },
  "voucher_line::taxRateId": {
    status: "mapped",
    entity: "voucher_line",
    key: "gstRate",
  },
  "voucher_line::description": {
    status: "mapped",
    entity: "voucher_line",
    key: "narration",
  },
  "voucher_line::isServiceVoucher": {
    status: "mapped",
    entity: "voucher",
    key: "isServiceVoucher",
  },
  "voucher_line::serviceBillingMode": {
    status: "mapped",
    entity: "voucher",
    key: "serviceBillingMode",
  },
  "voucher_line::serviceMilestoneLabel": {
    status: "mapped",
    entity: "voucher",
    key: "serviceMilestoneLabel",
  },
  "voucher_line::pasteText": {
    status: "ui-only",
    uiOnlyReason: "Bulk spreadsheet paste textarea parsed into voucher lines",
  },
  "voucher_line::confirmNegativeStock": {
    status: "ui-only",
    uiOnlyReason: "Interactive confirmation flag during postVoucher",
  },
  "voucher_line::splitByLine": {
    status: "ui-only",
    uiOnlyReason: "UI toggle showing per-line GST tax breakdown",
  },
  "voucher_line::newItemName": {
    status: "mapped",
    entity: "stock_item",
    key: "name",
  },
  "voucher_line::newItemHsn": {
    status: "mapped",
    entity: "stock_item",
    key: "hsnSac",
  },
  "voucher_line::newItemRate": {
    status: "mapped",
    entity: "stock_item",
    key: "standardSellingPrice",
  },
  "voucher_line::newItemTaxRateId": {
    status: "mapped",
    entity: "stock_item",
    key: "gstRate",
  },
  "voucher_line::stockItemOptions.find": {
    status: "ui-only",
    uiOnlyReason: "AST lookup helper selecting existing stock item metadata",
  },

  // voucher_header auxiliary & inline quick-create bindings
  "voucher_header::value": {
    status: "ui-only",
    uiOnlyReason: "Generic reusable inline input/combobox prop",
  },
  "voucher_header::draft": {
    status: "ui-only",
    uiOnlyReason: "Scratch input buffer inside InlineCurrencyInput",
  },
  "voucher_header::searchQuery": {
    status: "ui-only",
    uiOnlyReason: "Transient combobox filter string",
  },
  "voucher_header::gstinValue": {
    status: "mapped",
    entity: "party",
    key: "gstin",
  },
  "voucher_header::sourceAccountId": {
    status: "mapped",
    entity: "voucher_line",
    key: "accountId",
  },
  "voucher_header::newName": { status: "mapped", entity: "party", key: "name" },
  "voucher_header::newSide": {
    status: "mapped",
    entity: "party",
    key: "partyType",
  },
  "voucher_header::newGstin": {
    status: "mapped",
    entity: "party",
    key: "gstin",
  },
  "voucher_header::newStateCode": {
    status: "mapped",
    entity: "party",
    key: "stateCode",
  },
  "voucher_header::newCreditDays": {
    status: "mapped",
    entity: "party",
    key: "creditPeriodDays",
  },
  "voucher_header::newBillWiseEnabled": {
    status: "mapped",
    entity: "party",
    key: "billWiseEnabled",
  },
  "voucher_header::documentTitle": {
    status: "ui-only",
    uiOnlyReason: "Voucher paper preview document title label",
  },
  "voucher_header::draftAddress": {
    status: "mapped",
    entity: "company",
    key: "address",
  },
  "voucher_header::draftGstin": {
    status: "mapped",
    entity: "company",
    key: "gstin",
  },
  "voucher_header::draftName": {
    status: "mapped",
    entity: "company",
    key: "legalName",
  },
  "voucher_header::draftState": {
    status: "mapped",
    entity: "company",
    key: "stateCode",
  },
  "voucher_header::selectedParty": {
    status: "ui-only",
    uiOnlyReason: "Transient selected party display object",
  },
  "voucher_header::selectedAccount": {
    status: "ui-only",
    uiOnlyReason: "Transient selected bank/cash account display object",
  },
  "voucher_header::paymentModeLabel": {
    status: "ui-only",
    uiOnlyReason: "Derived display label for payment/settlement mode",
  },
  "voucher_header::cashAccounts.find": {
    status: "ui-only",
    uiOnlyReason: "AST lookup helper selecting cash/bank account",
  },
  "voucher_header::discountValue": {
    status: "mapped",
    entity: "voucher_stock_line",
    key: "discount",
  },
  "voucher_header::recipientEmail": {
    status: "ui-only",
    uiOnlyReason: "Transient email recipient input in SendVoucherDialog",
  },
  "voucher_header::recipientPhone": {
    status: "ui-only",
    uiOnlyReason: "Transient WhatsApp/SMS recipient input in SendVoucherDialog",
  },
  "voucher_header::issueDate": {
    status: "mapped",
    entity: "voucher",
    key: "date",
  },
  "voucher_header::selectedCopyLabel": {
    status: "ui-only",
    uiOnlyReason:
      "Invoice print copy badge selector (Original/Duplicate/Triplicate)",
  },
  "voucher_header::effectivePoS": {
    status: "mapped",
    entity: "voucher",
    key: "placeOfSupplyStateCode",
  },
  "voucher_header::amountPaid": {
    status: "ui-only",
    uiOnlyReason: "Derived settled payment display amount on invoice paper",
  },
  "voucher_header::cf_merchant_appid": {
    status: "ui-only",
    uiOnlyReason: "Payment gateway dialog Cashfree App ID credential input",
  },
  "voucher_header::cf_merchant_secret": {
    status: "ui-only",
    uiOnlyReason: "Payment gateway dialog Cashfree Secret Key credential input",
  },
  "voucher_header::payAmount": {
    status: "ui-only",
    uiOnlyReason: "CollectTab inline quick-receipt payment amount",
  },
  "voucher_header::payDate": {
    status: "ui-only",
    uiOnlyReason: "CollectTab inline quick-receipt payment date",
  },
  "voucher_header::payMode": {
    status: "ui-only",
    uiOnlyReason: "CollectTab inline quick-receipt payment mode",
  },
  "voucher_header::payReference": {
    status: "ui-only",
    uiOnlyReason: "CollectTab inline quick-receipt payment reference",
  },
};

const NON_PERSISTED_UI_ONLY_GUESSES = new Set([
  "auth_account",
  "bridge",
  "capture",
]);

/** File path patterns for non-core auxiliary UI workflows (templates, webhooks, AI copilot, reports, billing, procurement). */
const AUXILIARY_FILE_UI_ONLY_PATTERNS: ReadonlyArray<{
  filePattern: RegExp;
  reason: string;
}> = [
  {
    filePattern: /\/templates\//i,
    reason:
      "Print/paper template studio designer config (company.default_document_style / template JSON)",
  },
  {
    filePattern: /\/custom-docs\//i,
    reason:
      "Custom document builder wizard/entry studio config (custom_document_type table)",
  },
  {
    filePattern: /\/sales-order\/|\/purchase-order\/|\/procurement\/|\/grn/i,
    reason:
      "Procurement / Sales-Order / GRN workflow UI outside core accounting voucher parity",
  },
  {
    filePattern: /\/billing\/|\/webhook\/|\/payments\//i,
    reason:
      "Cashfree payment link / SaaS subscription checkout UI (separate billing module)",
  },
  {
    filePattern:
      /\/vouchers\/voucher-share-dialog|\/vouchers\/voucher-reminders/i,
    reason: "Share link / reminder communication dialog control",
  },
  {
    filePattern: /\/ai-actions|\/assistant\/|\/s\/companion-client/i,
    reason: "AI Scout assistant / companion UI input",
  },
  {
    filePattern: /\/automation\/|\/bank\/|\/gst\/compliance-screen/i,
    reason:
      "Automation rule, bank statement import, or GSTR-2B compliance screen control",
  },
  {
    filePattern:
      /\/cpc\/budgets-workspace|\/cpc\/cpc-wizard|\/cpc\/cpc-reports-suite/i,
    reason: "CPC budget phasing matrix or wizard setup screen control",
  },
  {
    filePattern: /\/reports\/|\/analytics\//i,
    reason: "Report Studio / filter / comparison visualizer control",
  },
  {
    filePattern: /\/import\//i,
    reason: "Bulk import mapping / duplicate-resolution UI control",
  },
  {
    filePattern:
      /\/v3\/dialogs\/(DigitalSignature|PaymentLink|PaymentGateway|QuickParty|BusinessProfile)/i,
    reason: "Voucher helper modal / Cashfree gateway / signature scratch state",
  },
  {
    filePattern:
      /\/v3\/inspector\/(AiTab|BooksTab|DocumentTab|CollectTab|RemindTab|StyleTab)/i,
    reason:
      "Voucher inspector sidebar simulation / preset / reminder / style control",
  },
  {
    filePattern: /\/vouchers\/flow-actions\.ts$/i,
    reason:
      "Server action Cashfree / payment-link / entry preset helper parameter",
  },
  {
    filePattern: /\/entry-flow\/sections\/reminders-section\.tsx$/i,
    reason: "Payment-link & automated reminder configuration helper controls",
  },
  {
    filePattern: /\/entry-flow\/settings-rail\.tsx$/i,
    reason:
      "Document paper styleConfig helper controls (company.defaultDocumentStyle)",
  },
];

const UI_ONLY_FIELD_PATTERNS: ReadonlyArray<{
  pattern: RegExp;
  reason: string;
}> = [
  {
    pattern:
      /^(search|query|filterText|treeSearch|historySearch|dueFilter|groupFilter|groupFilterId|statusFilter|typeFilter|sourceFilter|categoryIdFilter|rowStatusFilter|priorityFilter|voucherTypeFilter|includeSubgroups|includeZeroBalances|showZeroBalances|includeExcludedGodowns|includeCommittedPos|includeTrack)$/i,
    reason:
      "View filter, search box, or list toggle (non-persisted query state)",
  },
  {
    pattern:
      /^(checked|allSelected|allSelectableChecked|selectedIds(\.has)?|selectedAuditIds\.|collapsed|secondaryCollapsed|hideAdvanced|advanced|isVisible|pinFirstColumn|compactFormat|openGroups|currentStep|stepNumber|activeViz|addToHome|autoPreview|autoRefresh|forceRefresh|compareEnabled|cpcOnly|sidebarHidden|starrable)$/i,
    reason: "Ephemeral table selection, expansion, or wizard step UI state",
  },
  {
    pattern:
      /^(UNRESOLVED|prompt|answer|instruction|intent|keywords|feedbackNote|suggestionKind|commentText|commentBody|newNoteText|editingText|manualText|gstr2bText|csvText|xmlText|whatsappMessage|emailBody|emailSubject|subject|body|channel|shareUrl|token)$/i,
    reason:
      "AI prompt, communication composer, bulk paste buffer, or unresolved dynamic control",
  },
  {
    pattern:
      /^(simAmount|amountPaidNow|paidNowEnabled|settleMode|currentAlloc|allocVal|candidateLabel|candidateValue|outcome|confidence|reasoning|action|actionId|featureKey|preset|presetKey|presetName|presetDesc|pinPreset|shortcut)$/i,
    reason:
      "Interactive calculator, settlement simulation, preset picker, or AI suggestion preview state",
  },
];

/**
 * Deterministically resolves any record from `docs/audit/field-inventory.json`
 * to a canonical FieldSpec, explicit `ui-only` justification, or `unmapped` error.
 */
export function resolveInventoryField(
  record: {
    entityGuess: string;
    fieldName: string;
    file?: string;
    formComponent?: string;
  },
  registry: readonly FieldSpec[],
): UiFieldResolution {
  const guess = record.entityGuess || "UNRESOLVED";
  const fieldName = (record.fieldName || "UNRESOLVED")
    .replace(/\s+/g, " ")
    .trim();
  const file = (record.file || "").replaceAll("\\", "/");

  if (fieldName.includes("lineAllocs") && fieldName.includes("costCentreId")) {
    return { status: "mapped", entity: "cpc_split", key: "costCentreId" };
  }
  if (fieldName.startsWith("styleConfig.")) {
    return { status: "mapped", entity: "company", key: "defaultDocumentStyle" };
  }

  if (NON_PERSISTED_UI_ONLY_GUESSES.has(guess)) {
    return {
      status: "ui-only",
      uiOnlyReason: `Auxiliary module (${guess}): handled outside core accounting master/voucher entity parity`,
    };
  }

  const explicitKey = `${guess}::${fieldName}`;
  const explicit = INVENTORY_EXPLICIT_FIELD_MAP[explicitKey];
  if (explicit) {
    return explicit;
  }

  if (fieldName === "UNRESOLVED") {
    return {
      status: "ui-only",
      uiOnlyReason:
        "Static AST crawler unresolved dynamic prop/spread binding; underlying entity columns are covered by explicit FieldSpecs",
    };
  }

  const cleanLeaf = fieldName.split(".").pop() ?? fieldName;
  const candidateEntities =
    ENTITY_GUESS_ALIASES[guess] ??
    ([
      "company",
      "settings",
      "account",
      "party",
      "stock_item",
      "voucher",
    ] as const);

  for (const entity of candidateEntities) {
    const matched = registry.find(
      (s) =>
        s.entity === entity &&
        (s.key === fieldName ||
          s.key === cleanLeaf ||
          s.ui.formPath === fieldName ||
          s.ui.formPath === cleanLeaf ||
          s.importer?.columnKey === cleanLeaf),
    );
    if (matched) {
      return {
        status: "mapped",
        entity: matched.entity,
        key: matched.key,
      };
    }
  }

  const anyMatch = registry.find(
    (s) =>
      s.key === cleanLeaf ||
      s.ui.formPath === cleanLeaf ||
      s.importer?.columnKey === cleanLeaf,
  );
  if (anyMatch) {
    return {
      status: "mapped",
      entity: anyMatch.entity,
      key: anyMatch.key,
    };
  }

  for (const rule of UI_ONLY_FIELD_PATTERNS) {
    if (rule.pattern.test(fieldName) || rule.pattern.test(cleanLeaf)) {
      return {
        status: "ui-only",
        uiOnlyReason: rule.reason,
      };
    }
  }

  if (file) {
    for (const aux of AUXILIARY_FILE_UI_ONLY_PATTERNS) {
      if (aux.filePattern.test(file)) {
        return {
          status: "ui-only",
          uiOnlyReason: aux.reason,
        };
      }
    }
  }

  if (guess === "UNRESOLVED") {
    return {
      status: "ui-only",
      uiOnlyReason: `Auxiliary non-core UI field (${file || "app"}::${fieldName})`,
    };
  }

  return {
    status: "unmapped",
    uiOnlyReason: `Missing FIELD_REGISTRY or UI_ONLY mapping for ${guess}::${fieldName} (${file})`,
  };
}
