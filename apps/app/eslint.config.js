import { next } from "@coridawn/config/eslint";

export default [
  ...next,
  {
    files: [
      "src/modules/parties/party-profile.tsx",
      "src/app/(shell)/items/[itemId]/page.tsx",
      "src/app/(shell)/items/[itemId]/item-detail-view.tsx",
      "src/app/(shell)/items/item-detail-grids.tsx",
      "src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx",
    ],
    rules: {
      "coridawn/no-nested-surface": "error",
    },
  },
];
