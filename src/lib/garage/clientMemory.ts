import { z } from "zod";

export const AuthoritativeSessionStateSchema = z.object({
  firstUserPrompt: z.string().nullable().optional(),
  selectedBikeId: z.string().nullable().optional(),
  bikeLockedByUser: z.boolean().optional(),
  selectedVariantId: z.string().nullable().optional(),
  variantLockedByUser: z.boolean().optional(),
  selectedAccessoryIds: z.array(z.string()).optional(),
  city: z.string().optional(),
  downPaymentInr: z.number().nullable().optional(),
  tenureMonths: z.number().optional(),
  riderProfile: z
    .object({
      riderName: z.string().optional(),
      destination: z.string().optional(),
      travelMonth: z.string().optional(),
      riderHeight: z.string().optional(),
      pillion: z.string().optional(),
      budgetOnRoadInr: z.number().optional(),
    })
    .optional(),
  booking: z
    .object({
      selectedDealerId: z.string().nullable().optional(),
      selectedDay: z.string().optional(),
      selectedSlot: z.string().nullable().optional(),
    })
    .optional(),
});

export const ClientMemorySchema = z.object({
  firstUserPrompt: z.string().nullable().optional(),
  turnSummaries: z.array(z.string()).max(8).optional(),
  authoritativeState: AuthoritativeSessionStateSchema.optional(),
});

export type AuthoritativeSessionState = {
  firstUserPrompt: string | null;
  selectedBikeId: string | null;
  bikeLockedByUser: boolean;
  selectedVariantId: string | null;
  variantLockedByUser?: boolean;
  selectedAccessoryIds: string[];
  city: string;
  downPaymentInr: number | null;
  tenureMonths: number;
  riderProfile?: {
    riderName?: string;
    destination?: string;
    travelMonth?: string;
    riderHeight?: string;
    pillion?: string;
    budgetOnRoadInr?: number;
  };
  booking?: {
    selectedDealerId: string | null;
    selectedDay: string;
    selectedSlot: string | null;
  };
};

export type ClientMemoryPayload = z.infer<typeof ClientMemorySchema>;
