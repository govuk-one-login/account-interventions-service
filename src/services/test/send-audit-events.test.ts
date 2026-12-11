import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { mockClient } from 'aws-sdk-client-mock';
import { sendAuditEvent } from '../send-audit-events';
import {
  ActiveStateActions,
  AISInterventionTypes,
  Codes,
  COMPONENT_ID,
  EventsEnum,
  State,
  TriggerEventsEnum,
} from '../../data-types/constants';
import { addMetric } from '../../commons/metrics';
import logger from '../../commons/logger';
import 'aws-sdk-client-mock-vitest/extend';

vi.mock('@aws-lambda-powertools/logger');
vi.mock('../../commons/metrics');

const ingressInterventionEvent = {
  component_id: '',
  timestamp: 5,
  event_timestamp_ms: 5000,
  user: {
    user_id: 'testUserId',
  },
  event_name: TriggerEventsEnum.TICF_ACCOUNT_INTERVENTION as const,
  event_id: '123',
  extensions: {
    intervention: {
      intervention_code: '01',
      intervention_reason: 'reason',
    },
  },
};

const ingressEventWithExtraInterventionData = {
  component_id: '',
  timestamp: 5,
  event_timestamp_ms: 5000,
  user: {
    user_id: 'testUserId',
  },
  event_name: TriggerEventsEnum.TICF_ACCOUNT_INTERVENTION as const,
  event_id: '123',
  extensions: {
    intervention: {
      intervention_code: '01',
      intervention_reason: 'reason',
      123: 'this is an extra field',
      another_extra_field: 'extra data',
    },
  },
};

const subjectGroups = [
  {
    count_type: 'estimate' as const,
    provider_id: 'account.gov.uk',
    unique_account_count: 800,
    uri: 'urn:fdc:account.gov.uk:2022:78e6b045-0bda-4818-80b2-579d2bd2292e',
  },
  {
    count_type: 'actual' as const,
    provider_id: 'account.gov.uk',
    unique_account_count: 200,
    uri: 'urn:fdc:account.gov.uk:2022:72sVlB2nsNU7mcLZYhYw-8e6b045-0bda-4818',
  },
];

const ingressEventWithSubjectGroups = {
  ...ingressInterventionEvent,
  extensions: {
    ...ingressInterventionEvent.extensions,
    subject_groups: subjectGroups,
  },
};

const bulkOperation = {
  count_type: 'estimate' as const,
  id: '0bda-78e6b045-4818-80b2-579d2bd2292e',
  unique_account_count: 500,
};

const ingressEventWithBulkOperation = {
  ...ingressInterventionEvent,
  extensions: {
    ...ingressInterventionEvent.extensions,
    bulk_operation: bulkOperation,
  },
};

const ingressUserActionEvent = {
  event_name: EventsEnum.AUTH_PASSWORD_RESET_SUCCESSFUL as const,
  event_id: '123',
  timestamp: 5,
  event_timestamp_ms: 5000,
  client_id: 'UNKNOWN',
  component_id: 'UNKNOWN',
  user: {
    user_id: 'testUserId',
    email: '',
    phone: 'UNKNOWN',
    ip_address: '',
    session_id: '',
    persistent_session_id: '',
    govuk_signin_journey_id: '',
  },
};

const sqsMock = mockClient(SQSClient);
const testSqsClient = new SQSClient({});
const testQueueUrl = 'https://test-queue';
const sqsCommandInputForUserAction = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: 'ACCOUNT_INTERVENTION_SERVICE',
    event_name: 'AIS_EVENT_TRANSITION_APPLIED',
    user: {
      user_id: 'testUserId',
    },
    extensions: {
      trigger_event: 'AUTH_PASSWORD_RESET_SUCCESSFUL',
      trigger_event_id: '123',
      description: 'AIS_FORCED_USER_PASSWORD_RESET',
      allowable_interventions: [],
      state: State.ACTIVE,
      action: ActiveStateActions.RESET_PASSWORD,
    },
  }),
};

const sqsCommandInputForBlockIntervention = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_TRANSITION_APPLIED',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
      description: AISInterventionTypes.AIS_ACCOUNT_BLOCKED,
      allowable_interventions: [],
      state: State.PERMANENTLY_SUSPENDED,
    },
  }),
};

const sqsCommandInputForDeletedAccount = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_IGNORED_ACCOUNT_DELETED',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
      description: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
      allowable_interventions: [],
      state: State.DELETED,
    },
  }),
};

const sqsCommandInputForSuspendIntervention = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_TRANSITION_APPLIED',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
      description: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
      allowable_interventions: ['01'],
      state: State.SUSPENDED,
    },
  }),
};

const sqsCommandInputForUnsuspendIntervention = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_TRANSITION_APPLIED',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
      description: AISInterventionTypes.AIS_ACCOUNT_UNSUSPENDED,
      allowable_interventions: ['01'],
      state: State.ACTIVE,
    },
  }),
};

const sqsCommandInputForFutureInterventions = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_IGNORED_IN_FUTURE',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
    },
  }),
};

const sqsCommandInputForSuspendUserAction = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_TRANSITION_APPLIED',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
      description: 'AIS_FORCED_USER_IDENTITY_VERIFY',
      allowable_interventions: [],
      state: State.ACTIVE,
      action: ActiveStateActions.REPROVE_IDENTITY,
    },
  }),
};

const sqsCommandInputForSuspendUserActionReproveIdentityAndResetPass = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_TRANSITION_APPLIED',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
      description: 'AIS_FORCED_USER_PASSWORD_RESET_AND_IDENTITY_VERIFY',
      allowable_interventions: [],
      state: State.ACTIVE,
      action: ActiveStateActions.RESET_PASSWORD_AND_REPROVE_IDENTITY,
    },
  }),
};

const sqsInputWithExtraFields = {
  QueueUrl: testQueueUrl,
  MessageBody: JSON.stringify({
    timestamp: 1234567,
    event_timestamp_ms: 1234567890,
    component_id: COMPONENT_ID,
    event_name: 'AIS_EVENT_TRANSITION_APPLIED',
    user: { user_id: 'testUserId' },
    extensions: {
      trigger_event: 'TICF_ACCOUNT_INTERVENTION',
      trigger_event_id: '123',
      intervention_code: '01',
      intervention_reason: 'reason',
      123: 'this is an extra field',
      another_extra_field: 'extra data',
      description: 'AIS_FORCED_USER_PASSWORD_RESET_AND_IDENTITY_VERIFY',
      allowable_interventions: [],
      state: State.ACTIVE,
      action: ActiveStateActions.RESET_PASSWORD_AND_REPROVE_IDENTITY,
    },
  }),
};

describe('send-audit-events', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1234567890);
  });

  afterEach(() => {
    vi.clearAllMocks();
    sqsMock.resetHistory();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it('should successfully send the audit event and return a response when a user action event is received', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_FORCED_USER_PASSWORD_RESET,
      ingressUserActionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [],
        interventionName: AISInterventionTypes.AIS_FORCED_USER_PASSWORD_RESET,
        stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: true },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForUserAction);
  });

  it('should successfully send the audit event and return a response when a suspend event is received', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_SUSPEND_ACCOUNT,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [Codes.C01],
        interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: false },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForSuspendIntervention);
  });

  it('should successfully send the audit event and return a response when an block event is received', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_BLOCK_ACCOUNT,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [],
        interventionName: AISInterventionTypes.AIS_ACCOUNT_BLOCKED,
        stateResult: { blocked: true, suspended: false, reproveIdentity: false, resetPassword: false },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForBlockIntervention);
  });

  it('if SQS call fails, it should log the error and return', async () => {
    sqsMock.on(SendMessageCommand).rejects('SomeSQSError');
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_SUSPEND_ACCOUNT,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [Codes.C01],
        interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: false },
      },
    );
    expect(response).toBeUndefined();
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForSuspendIntervention);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.error).toHaveBeenCalledWith(
      'An error happened while trying to send the audit event to the TxMA queue.',
      { error: new Error('SomeSQSError') },
    );
    expect(addMetric).toHaveBeenCalledWith('ERROR_PUBLISHING_EVENT_TO_TXMA');
  });

  it('should successfully send the audit event and return a response when an the account is marked as deleted', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_IGNORED_ACCOUNT_DELETED',
      EventsEnum.FRAUD_SUSPEND_ACCOUNT,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [],
        interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        stateResult: { blocked: true, suspended: true, reproveIdentity: false, resetPassword: false },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForDeletedAccount);
  });

  it('should successfully send the audit event and return a response when an the account is suspended without a user action', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_SUSPEND_ACCOUNT,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [Codes.C01, Codes.C91],
        interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: false },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForSuspendIntervention);
  });

  it('should successfully send the audit event and return a response when an the account is suspended with a user action', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_FORCED_USER_IDENTITY_REVERIFICATION,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [],
        interventionName: AISInterventionTypes.AIS_FORCED_USER_IDENTITY_VERIFY,
        stateResult: { blocked: false, suspended: true, reproveIdentity: true, resetPassword: false },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForSuspendUserAction);
  });

  it('should successfully send the audit event and return a response when an the account is suspended with a user action (reprove identity and reset pass)', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_FORCED_USER_PASSWORD_RESET_AND_IDENTITY_REVERIFICATION,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [],
        interventionName: AISInterventionTypes.AIS_FORCED_USER_PASSWORD_RESET_AND_IDENTITY_VERIFY,
        stateResult: { blocked: false, suspended: true, reproveIdentity: true, resetPassword: true },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(
      SendMessageCommand,
      sqsCommandInputForSuspendUserActionReproveIdentityAndResetPass,
    );
  });

  it('should successfully send the audit event with any extra fields from the intervention event', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });

    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_FORCED_USER_PASSWORD_RESET_AND_IDENTITY_REVERIFICATION,
      ingressEventWithExtraInterventionData,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [],
        interventionName: AISInterventionTypes.AIS_FORCED_USER_PASSWORD_RESET_AND_IDENTITY_VERIFY,
        stateResult: { blocked: false, suspended: true, reproveIdentity: true, resetPassword: true },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsInputWithExtraFields);
  });

  it('should successfully send the audit event with any extra fields from the intervention event when there is no state engine output', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const sqsCommandInput = {
      QueueUrl: testQueueUrl,
      MessageBody: JSON.stringify({
        timestamp: 1234567,
        event_timestamp_ms: 1234567890,
        component_id: COMPONENT_ID,
        event_name: 'AIS_EVENT_TRANSITION_APPLIED',
        user: { user_id: 'testUserId' },
        extensions: {
          trigger_event: 'TICF_ACCOUNT_INTERVENTION',
          trigger_event_id: '123',
          intervention_code: '01',
          intervention_reason: 'reason',
          123: 'this is an extra field',
          another_extra_field: 'extra data',
        },
      }),
    };
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_FORCED_USER_PASSWORD_RESET_AND_IDENTITY_REVERIFICATION,
      ingressEventWithExtraInterventionData,
      testSqsClient,
      testQueueUrl,
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInput);
  });

  describe('subject_groups passthrough', () => {
    const sentExtensions = () => {
      const [call] = sqsMock.commandCalls(SendMessageCommand);
      const body = JSON.parse(call?.args[0].input.MessageBody ?? '{}') as { extensions: Record<string, unknown> };
      return body.extensions;
    };

    beforeEach(() => {
      sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    });

    it('copies subject_groups from a TICF event onto the extensions when there is state engine output', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        ingressEventWithSubjectGroups,
        testSqsClient,
        testQueueUrl,
        {
          nextAllowableInterventions: [Codes.C01],
          interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
          stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: false },
        },
      );

      expect(sentExtensions()).toEqual({
        trigger_event: 'TICF_ACCOUNT_INTERVENTION',
        trigger_event_id: '123',
        intervention_code: '01',
        intervention_reason: 'reason',
        subject_groups: subjectGroups,
        description: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        allowable_interventions: ['01'],
        state: State.SUSPENDED,
      });
    });

    it('copies subject_groups from a TICF event onto the extensions when there is no state engine output', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        ingressEventWithSubjectGroups,
        testSqsClient,
        testQueueUrl,
      );

      expect(sentExtensions()).toEqual({
        trigger_event: 'TICF_ACCOUNT_INTERVENTION',
        trigger_event_id: '123',
        intervention_code: '01',
        intervention_reason: 'reason',
        subject_groups: subjectGroups,
      });
    });

    it('copies an empty subject_groups array rather than dropping it', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        {
          ...ingressInterventionEvent,
          extensions: { ...ingressInterventionEvent.extensions, subject_groups: [] },
        },
        testSqsClient,
        testQueueUrl,
      );

      expect(sentExtensions()).toHaveProperty('subject_groups', []);
    });

    it('omits the subject_groups key when the TICF event has none', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        ingressInterventionEvent,
        testSqsClient,
        testQueueUrl,
        {
          nextAllowableInterventions: [Codes.C01],
          interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
          stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: false },
        },
      );

      expect(sentExtensions()).not.toHaveProperty('subject_groups');
    });

    it('does not add subject_groups for a trigger event that is not a TICF_ACCOUNT_INTERVENTION', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_FORCED_USER_PASSWORD_RESET,
        ingressUserActionEvent,
        testSqsClient,
        testQueueUrl,
        {
          nextAllowableInterventions: [],
          interventionName: AISInterventionTypes.AIS_FORCED_USER_PASSWORD_RESET,
          stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: true },
        },
      );

      expect(sentExtensions()).not.toHaveProperty('subject_groups');
    });
  });

  describe('bulk_operation passthrough', () => {
    const sentExtensions = () => {
      const [call] = sqsMock.commandCalls(SendMessageCommand);
      const body = JSON.parse(call?.args[0].input.MessageBody ?? '{}') as { extensions: Record<string, unknown> };
      return body.extensions;
    };

    const suspendedStateOutput = {
      nextAllowableInterventions: [Codes.C01],
      interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
      stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: false },
    };

    beforeEach(() => {
      sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    });

    it('copies bulk_operation from a TICF event onto the extensions when there is state engine output', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        ingressEventWithBulkOperation,
        testSqsClient,
        testQueueUrl,
        suspendedStateOutput,
      );

      expect(sentExtensions()).toEqual({
        trigger_event: 'TICF_ACCOUNT_INTERVENTION',
        trigger_event_id: '123',
        intervention_code: '01',
        intervention_reason: 'reason',
        bulk_operation: bulkOperation,
        description: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        allowable_interventions: ['01'],
        state: State.SUSPENDED,
      });
    });

    it('copies bulk_operation from a TICF event onto the extensions when there is no state engine output', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        ingressEventWithBulkOperation,
        testSqsClient,
        testQueueUrl,
      );

      expect(sentExtensions()).toEqual({
        trigger_event: 'TICF_ACCOUNT_INTERVENTION',
        trigger_event_id: '123',
        intervention_code: '01',
        intervention_reason: 'reason',
        bulk_operation: bulkOperation,
      });
    });

    it('omits the bulk_operation key when the TICF event has none', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        ingressInterventionEvent,
        testSqsClient,
        testQueueUrl,
        suspendedStateOutput,
      );

      expect(sentExtensions()).not.toHaveProperty('bulk_operation');
    });

    it('does not add bulk_operation for a trigger event that is not a TICF_ACCOUNT_INTERVENTION', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_FORCED_USER_PASSWORD_RESET,
        ingressUserActionEvent,
        testSqsClient,
        testQueueUrl,
        {
          nextAllowableInterventions: [],
          interventionName: AISInterventionTypes.AIS_FORCED_USER_PASSWORD_RESET,
          stateResult: { blocked: false, suspended: true, reproveIdentity: false, resetPassword: true },
        },
      );

      expect(sentExtensions()).not.toHaveProperty('bulk_operation');
    });

    it('does not copy grouping attributes to an ignored transition event', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_IGNORED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        {
          ...ingressInterventionEvent,
          extensions: {
            ...ingressInterventionEvent.extensions,
            bulk_operation: bulkOperation,
            subject_groups: subjectGroups,
          },
        },
        testSqsClient,
        testQueueUrl,
        suspendedStateOutput,
      );

      expect(sentExtensions()).not.toHaveProperty('bulk_operation');
      expect(sentExtensions()).not.toHaveProperty('subject_groups');
    });

    it('copies both bulk_operation and subject_groups when the TICF event has both', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        {
          ...ingressInterventionEvent,
          extensions: {
            intervention: {
              intervention_code: '01',
              intervention_reason: 'suspend - 01',
              originating_component_id: 'CMS',
              originator_reference_id: '1234567',
              requester_id: '1234567',
            },
            bulk_operation: bulkOperation,
            subject_groups: subjectGroups,
          },
        },
        testSqsClient,
        testQueueUrl,
        suspendedStateOutput,
      );

      expect(sentExtensions()).toEqual({
        allowable_interventions: ['01'],
        bulk_operation: bulkOperation,
        description: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        intervention_code: '01',
        intervention_reason: 'suspend - 01',
        originating_component_id: 'CMS',
        originator_reference_id: '1234567',
        requester_id: '1234567',
        state: State.SUSPENDED,
        subject_groups: subjectGroups,
        trigger_event: 'TICF_ACCOUNT_INTERVENTION',
        trigger_event_id: '123',
      });
    });

    it('omits undefined grouping properties while preserving supplied values', async () => {
      await sendAuditEvent(
        'AIS_EVENT_TRANSITION_APPLIED',
        EventsEnum.FRAUD_SUSPEND_ACCOUNT,
        {
          ...ingressInterventionEvent,
          extensions: {
            ...ingressInterventionEvent.extensions,
            bulk_operation: { id: bulkOperation.id },
            subject_groups: [{ uri: 'urn:fdc:account.gov.uk:2022:78e6b045-0bda-4818-80b2-579d2bd2292e' }],
          },
        },
        testSqsClient,
        testQueueUrl,
        suspendedStateOutput,
      );

      expect(sentExtensions()).toMatchObject({
        bulk_operation: { id: bulkOperation.id },
        subject_groups: [{ uri: 'urn:fdc:account.gov.uk:2022:78e6b045-0bda-4818-80b2-579d2bd2292e' }],
      });
    });
  });

  it('should successfully send the audit event and return a response when an the account is unsuspended', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_APPLIED',
      EventsEnum.FRAUD_UNSUSPEND_ACCOUNT,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
      {
        nextAllowableInterventions: [Codes.C01],
        interventionName: AISInterventionTypes.AIS_ACCOUNT_UNSUSPENDED,
        stateResult: { blocked: false, suspended: false, reproveIdentity: false, resetPassword: false },
      },
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForUnsuspendIntervention);
  });

  it('should successfully send the audit event and return a response when the event is in the future', async () => {
    sqsMock.on(SendMessageCommand).resolves({ $metadata: { httpStatusCode: 200 } });
    const response = await sendAuditEvent(
      'AIS_EVENT_IGNORED_IN_FUTURE',
      EventsEnum.FRAUD_SUSPEND_ACCOUNT,
      ingressInterventionEvent,
      testSqsClient,
      testQueueUrl,
    );
    expect(response).toEqual({ $metadata: { httpStatusCode: 200 } });
    expect(addMetric).toHaveBeenCalledWith('PUBLISHED_EVENT_TO_TXMA');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.debug).toHaveBeenCalledTimes(2);
    expect(sqsMock).toHaveReceivedCommandWith(SendMessageCommand, sqsCommandInputForFutureInterventions);
  });

  it('should not send an audit event when the outgoing message is notifying that a user led action was ignored on a non-intervention account', async () => {
    //sqsMock.reset();
    const response = await sendAuditEvent(
      'AIS_EVENT_TRANSITION_IGNORED',
      EventsEnum.IPV_ACCOUNT_INTERVENTION_END,
      ingressUserActionEvent,
      testSqsClient,
      testQueueUrl,
      {
        interventionName: AISInterventionTypes.AIS_ACCOUNT_SUSPENDED,
        stateResult: {
          blocked: false,
          suspended: false,
          resetPassword: false,
          reproveIdentity: false,
        },
        nextAllowableInterventions: [],
      },
    );
    expect(response).toBeUndefined();
    expect(addMetric).not.toHaveBeenCalled();
    expect(sqsMock).not.toHaveReceivedCommand(SendMessageCommand);
  });
});
