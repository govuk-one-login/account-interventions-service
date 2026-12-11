import { z } from 'zod';
import { EventsEnum, TriggerEventsEnum } from '../data-types/constants';

const baseInterventionMessageSchema = z.object({
  component_id: z.string(),
  event_id: z.string().optional(),
  event_name: z.string(),
  timestamp: z.number(),
  event_timestamp_ms: z.number(),
  user: z.object({
    user_id: z.string().trim().min(1, {
      message: 'String cannot be empty or just spaces',
    }),
  }),
});

// Shared by subject_groups and bulk_operation in the event catalogue
const countTypeSchema = z.enum(['actual', 'estimate', 'forecast']);

const bulkOperationSchema = z
  .object({
    count_type: countTypeSchema,
    id: z.string(),
    unique_account_count: z.number().int(),
  })
  .partial();

const subjectGroupSchema = z
  .object({
    count_type: countTypeSchema,
    provider_id: z.string(),
    unique_account_count: z.number().int(),
    uri: z.url(),
  })
  .partial();

const ticfAccountInterventionSchema = baseInterventionMessageSchema.safeExtend({
  event_name: z.literal(TriggerEventsEnum.TICF_ACCOUNT_INTERVENTION),
  extensions: z.object({
    intervention: z.object({
      intervention_code: z.string(),
      intervention_reason: z.string(),
      originating_component_id: z.string().optional(),
      originator_reference_id: z.union([z.string(), z.array(z.string())]).optional(),
      requester_id: z.string().optional(),
    }),
    bulk_operation: bulkOperationSchema.optional(),
    subject_groups: z.array(subjectGroupSchema).optional(),
  }),
});

export type TicfAccountIntervention = z.infer<typeof ticfAccountInterventionSchema>;

const authPasswordResetSuccessfulSchema = baseInterventionMessageSchema.safeExtend({
  event_name: z.literal(EventsEnum.AUTH_PASSWORD_RESET_SUCCESSFUL),
});

export type AuthPasswordResetSuccessful = z.infer<typeof authPasswordResetSuccessfulSchema>;

const authPasswordResetSuccessfulForTestClientSchema = baseInterventionMessageSchema.safeExtend({
  event_name: z.literal(EventsEnum.AUTH_PASSWORD_RESET_SUCCESSFUL_FOR_TEST_CLIENT),
});

const ipvAccountInterventionEndSchema = baseInterventionMessageSchema.safeExtend({
  event_name: z.literal(EventsEnum.IPV_ACCOUNT_INTERVENTION_END),
  extensions: z.object({
    type: z.string().optional(),
    success: z.boolean().optional(),
  }),
});

export type IpvAccountInterventionEnd = z.infer<typeof ipvAccountInterventionEndSchema>;

export const interventionMessageSchema = z.union([
  ticfAccountInterventionSchema,
  ipvAccountInterventionEndSchema,
  authPasswordResetSuccessfulSchema,
  authPasswordResetSuccessfulForTestClientSchema,
]);

export type InterventionEventMessage = z.infer<typeof interventionMessageSchema>;
