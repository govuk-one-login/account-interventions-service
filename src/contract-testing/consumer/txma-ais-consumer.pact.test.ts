import { Matchers, MessageConsumerPact, synchronousBodyHandler } from '@pact-foundation/pact';
import { term } from '@pact-foundation/pact/src/dsl/matchers';
import { boolean, number, string } from '@pact-foundation/pact/src/v3/matchers';
import { validateEventAgainstSchema } from '../../services/validate-event';
import path from 'node:path';
import { AnyJson } from '@pact-foundation/pact/src/common/jsonTypes';
const { like } = Matchers;

describe('TxMA & AIS - Contract Testing - Consumer', () => {
  const messagePact = new MessageConsumerPact({
    consumer: 'AccountInterventionsServiceConsumer',
    dir: path.resolve(process.cwd(), 'pacts'),
    pactfileWriteMode: 'update',
    provider: 'TxMAProvider',
    logLevel: 'error',
  });

  describe('Incoming event is received from TxMA', () => {
    it('accepts a valid intervention event from TxMA', () =>
      messagePact
        .given('AIS is healthy')
        .expectsToReceive('a valid intervention event')
        .withContent({
          component_id: '',
          timestamp: like(1705318190),
          event_timestamp_ms: number(1705318190000),
          event_name: 'TICF_ACCOUNT_INTERVENTION',
          user: {
            user_id: string('urn:fdc:gov.uk:2022:USER_ONE'),
          },
          extensions: {
            intervention: {
              intervention_code: term({ generate: '01', matcher: '^(01|02|03|04|05|06|07)$' }),
              intervention_reason: string('a reason for the intervention'),
            },
          },
        })
        .verify(synchronousBodyHandler(interventionMessageValidator)));
    it('accepts a valid intervention event with subject groups and a bulk operation from TxMA', () =>
      messagePact
        .given('AIS is healthy')
        .expectsToReceive('a valid intervention event with subject groups and a bulk operation')
        .withContent({
          component_id: '',
          timestamp: like(1705318190),
          event_timestamp_ms: number(1705318190000),
          event_name: 'TICF_ACCOUNT_INTERVENTION',
          user: {
            user_id: string('urn:fdc:gov.uk:2022:USER_ONE'),
          },
          extensions: {
            intervention: {
              intervention_code: term({ generate: '01', matcher: '^(01|02|03|04|05|06|07)$' }),
              intervention_reason: string('a reason for the intervention'),
            },
            bulk_operation: {
              count_type: term({ generate: 'estimate', matcher: '^(actual|estimate|forecast)$' }),
              id: string('0bda-78e6b045-4818-80b2-579d2bd2292e'),
              unique_account_count: number(500),
            },
            subject_groups: [
              {
                count_type: term({ generate: 'estimate', matcher: '^(actual|estimate|forecast)$' }),
                provider_id: string('account.gov.uk'),
                unique_account_count: number(800),
                uri: string('urn:fdc:account.gov.uk:2022:78e6b045-0bda-4818-80b2-579d2bd2292e'),
              },
            ],
          },
        })
        .verify(synchronousBodyHandler(interventionMessageValidator)));
    it('accepts a valid user action (reset password) event from TxMA', () =>
      messagePact
        .given('AIS is healthy')
        .expectsToReceive('a valid user action event - reset password')
        .withContent({
          component_id: '',
          timestamp: number(1705318190),
          event_timestamp_ms: number(1705318190000),
          event_name: like('AUTH_PASSWORD_RESET_SUCCESSFUL'),
          user: {
            user_id: string('urn:fdc:gov.uk:2022:USER_ONE'),
          },
        })
        .verify(synchronousBodyHandler(interventionMessageValidator)));
    it('accepts a valid user action (reset identity) event from TxMA', () =>
      messagePact
        .given('AIS is healthy')
        .expectsToReceive('a valid user action event - reset password')
        .withContent({
          component_id: '',
          timestamp: number(1705318190),
          event_timestamp_ms: number(1705318190000),
          event_name: like('IPV_ACCOUNT_INTERVENTION_END'),
          user: {
            user_id: string('urn:fdc:gov.uk:2022:USER_ONE'),
            session_id: like('uOyXUiLAOlcty42HZw6Hgmrlvx7WVraU4JIOli8DHSM'),
            govuk_signin_journey_id: like('EKRb611GMsL_mOe7Yw8FU3fIaMw'),
            ip_address: like('*.*.*.*'),
          },
          extensions: {
            type: like('reprove_identity'),
            success: boolean(true),
          },
        })
        .verify(synchronousBodyHandler(interventionMessageValidator)));
    it('accepts a valid account deletion event', () =>
      messagePact
        .given('AIS is healthy')
        .expectsToReceive('a valid intervention event')
        .withContent({
          user: { user_id: string('urn:fdc:gov.uk:2022:USER_ONE') },
        })
        .verify(synchronousBodyHandler(deleteAccountEventValidator)));
  });
});

function interventionMessageValidator(event: AnyJson | Buffer) {
  validateEventAgainstSchema(event);
}

function deleteAccountEventValidator(event: AnyJson | Buffer) {
  const userId = (event as unknown as { user?: { user_id?: string } }).user?.user_id;
  if (!userId || typeof userId !== 'string' || userId.trim() === '') {
    throw new Error('Invalid Message');
  }
}
