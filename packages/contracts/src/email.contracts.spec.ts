import {
  SaveEmailTemplateSchema,
  unknownPlaceholders,
} from './email.contracts';

describe('unknownPlaceholders', () => {
  it('names each placeholder its kind does not have, once', () => {
    expect(
      unknownPlaceholders(
        'trade_in_request_received',
        'Hej {first_name}, #{number} {request_link} {nmber} {nmber}',
      ),
    ).toEqual(['request_link', 'nmber']);
  });

  it('accepts the kind’s own placeholders and braces that are no placeholder', () => {
    expect(
      unknownPlaceholders('trade_in_request_alert', '{request_link} { x } {}'),
    ).toEqual([]);
  });

  it('never takes an inherited property for a placeholder', () => {
    expect(unknownPlaceholders('trade_in_request_alert', '{toString}')).toEqual(
      ['toString'],
    );
  });
});

describe('SaveEmailTemplateSchema', () => {
  it('refuses an empty subject and unknown keys', () => {
    expect(
      SaveEmailTemplateSchema.safeParse({ subject: ' ', body: 'x' }).success,
    ).toBe(false);
    expect(
      SaveEmailTemplateSchema.safeParse({ subject: 'a', body: 'b', kind: 'c' })
        .success,
    ).toBe(false);
  });
});
