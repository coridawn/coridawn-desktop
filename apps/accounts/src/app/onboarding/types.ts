import type {
  AiTailorResult,
  OnboardingMigrationChoice,
  OnboardingMode,
  OnboardingPlanChoice,
  OnboardingRoleIntent,
  PendingInvitationItem,
} from "@coridawn/services";
import type { AllPlanId, PlanCatalogEntry } from "@coridawn/config/plans";

export type BusinessConstitution =
  | "proprietorship"
  | "partnership"
  | "llp"
  | "pvt_ltd"
  | "public_ltd"
  | "opc"
  | "huf"
  | "others";

export interface OnboardingWizardState {
  draftId: string;
  mode: OnboardingMode;
  step: number; // 1..6
  roleIntent: OnboardingRoleIntent | null;
  // Step 2: Business identity
  gstRegistered: boolean;
  gstin: string;
  gstRegistrationType: "regular" | "composition" | "unregistered";
  gstVerifiedStatus: string | null;
  legalName: string;
  tradeName: string;
  handle: string;
  handleTouched: boolean;
  stateCode: string;
  businessConstitution: BusinessConstitution;
  address: string;
  city: string;
  pincode: string;
  email: string;
  phone: string;
  // Step 3: Industry & AI tailoring
  industryTags: string[];
  industryDescription: string;
  aiTailorResult: AiTailorResult | null;
  // Step 4: Migration
  migration: OnboardingMigrationChoice;
  importJobId: string | null;
  importSummary: string | null;
  // Step 5: Plan
  selectedPlan: OnboardingPlanChoice | null;
  billingInterval: "monthly" | "yearly";
  checkoutSubscriptionId: string | null;
  checkoutStatus: "pending" | "verified" | "cancelled" | "failed" | null;
}

export interface OnboardingPlansProp {
  free: PlanCatalogEntry<AllPlanId>;
  pro: PlanCatalogEntry<AllPlanId>;
  trialDays: number;
}

export interface InitialCheckoutBanner {
  status: "verified" | "cancelled" | "error";
  subscriptionId?: string;
  message?: string;
}

export interface OnboardingShellProps {
  userEmail: string;
  userName: string | null;
  initialState: OnboardingWizardState;
  plans: OnboardingPlansProp;
  pendingInvitations: PendingInvitationItem[];
  documentExtractionEnabled: boolean;
  initialCheckoutBanner: InitialCheckoutBanner | null;
}
