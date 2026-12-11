import logger from '../logger';
import { compileSchema } from '../compile-schema';
import { metric } from '../metrics';
import { EventCatalogueCombinedSchema } from '../../data-types/event-catalogue-combined-schema';

vi.mock('@aws-lambda-powertools/logger');
vi.mock('@aws-lambda-powertools/metrics');

const ticfEventWithSubjectGroupUri = (uri: string) => ({
  component_id: 'TICF_FAI',
  event_id: '123',
  event_name: 'TICF_ACCOUNT_INTERVENTION',
  event_timestamp_ms: 1_730_916_601_343,
  timestamp: 1_730_916_601,
  user: { user_id: 'testUserId' },
  extensions: {
    intervention: { intervention_code: '01', intervention_reason: 'reason' },
    subject_groups: [{ count_type: 'estimate', provider_id: 'account.gov.uk', unique_account_count: 800, uri }],
  },
});

describe('compile schema', () => {
  it('should compile the event catalogue schema, which uses the uri format', () => {
    expect(() => compileSchema(EventCatalogueCombinedSchema)).not.toThrow();
  });

  it('should throw if schema is not valid', () => {
    const schema = {
      definitions: {},
      $schema: 'https://json-schema.org/draft/2019-09/schema',
      $id: 'https://example.com/object1689242393.json',
      title: 'schema',
      description: 'This is an example of invalid schema',
      type: 'object',
      properties: {
        userId: {
          $id: '#root/userId',
          title: 'UserId',
          type: 'string',
          examples: 'urn:fdc:gov.uk:2022:JG0RJI1pYbnanbvPs-j4j5-a-PFcmhry9Qu9NCEp5d4',
          pattern: '^[^,\\s]+$',
          minLength: 3,
        },
      },
    };
    expect(() => compileSchema(schema)).toThrow('Schema is invalid');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(metric.addMetric).toHaveBeenCalledWith('INVALID_SCHEMA', 'Count', 1);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(logger.error).toHaveBeenCalledWith('Schema is invalid, failed to compile', {
      reasons: expect.any(Array) as unknown,
      error: expect.anything() as unknown,
    });
  });

  it('should accept a subject group with a urn uri', () => {
    const validate = compileSchema(EventCatalogueCombinedSchema);
    const event = ticfEventWithSubjectGroupUri('urn:fdc:account.gov.uk:2022:78e6b045-0bda-4818-80b2-579d2bd2292e');

    expect(validate(event)).toBe(true);
  });

  it('should reject a subject group whose uri is not a uri', () => {
    const validate = compileSchema(EventCatalogueCombinedSchema);

    expect(validate(ticfEventWithSubjectGroupUri('not a uri'))).toBe(false);
  });
});
