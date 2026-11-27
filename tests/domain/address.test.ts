import { describe, expect, it } from 'vitest';
import { parseAddress } from '../../src/domain/address';

describe('parseAddress', () => {
  it('splits postal lines from mail and internet entries', () => {
    expect(
      parseAddress(
        'Liebigstr. 23, 01187 Dresden, Mail:info@ppp-dresden.de, Internet:www.ppp-dresden.de',
      ),
    ).toEqual({
      lines: ['Liebigstr. 23', '01187 Dresden'],
      emails: [
        {
          label: 'E-Mail',
          text: 'info@ppp-dresden.de',
          href: 'mailto:info@ppp-dresden.de',
        },
      ],
      websites: [
        {
          label: 'Internet',
          text: 'www.ppp-dresden.de',
          href: 'https://www.ppp-dresden.de/',
        },
      ],
      derivedWebsite: null,
    });
  });

  it('keeps embedded phone numbers as text lines', () => {
    expect(parseAddress('Fetscherstraße 40, 01307 Dresden, 0351 123456').lines).toEqual([
      'Fetscherstraße 40',
      '01307 Dresden',
      '0351 123456',
    ]);
  });

  it('preserves explicit web schemes and hides them in the label', () => {
    const parsed = parseAddress(
      'Bauhofstraße 9, 01159 Dresden, Internet:http://www.praxiswegbegleiter.de',
    );
    expect(parsed.websites).toEqual([
      {
        label: 'Internet',
        text: 'www.praxiswegbegleiter.de',
        href: 'http://www.praxiswegbegleiter.de/',
      },
    ]);
  });

  it('normalizes bare domains and keeps paths', () => {
    const parsed = parseAddress('Internet:https://schmerzmedizin-dresden.de/');
    expect(parsed.websites).toEqual([
      {
        label: 'Internet',
        text: 'schmerzmedizin-dresden.de',
        href: 'https://schmerzmedizin-dresden.de/',
      },
    ]);
  });

  it('ignores non-web schemes', () => {
    expect(parseAddress('Internet:javascript:alert(1)').websites).toEqual([]);
    expect(parseAddress('Internet:mailto:info@example.de').websites).toEqual([]);
  });

  it('accepts spaces after labels and additional email addresses', () => {
    const parsed = parseAddress(
      'Musterstraße 1, 01067 Dresden, Mail: erika@example.de, max@example.de',
    );
    expect(parsed.emails.map((email) => email.href)).toEqual([
      'mailto:erika@example.de',
      'mailto:max@example.de',
    ]);
    expect(parsed.lines).toEqual(['Musterstraße 1', '01067 Dresden']);
  });

  it('treats addresses without contact entries as text only', () => {
    expect(parseAddress('Musterstraße 1, 01067 Dresden')).toEqual({
      lines: ['Musterstraße 1', '01067 Dresden'],
      emails: [],
      websites: [],
      derivedWebsite: null,
    });
  });

  it('derives an https root-domain website from a practice email', () => {
    const parsed = parseAddress(
      'Musterstraße 1, 01067 Dresden, Mail:kontakt@psychologischepraxisdresden.de',
    );
    expect(parsed.derivedWebsite).toEqual({
      label: 'Website',
      text: 'psychologischepraxisdresden.de',
      href: 'https://psychologischepraxisdresden.de/',
    });
  });

  it('strips subdomains and handles multi-label suffixes', () => {
    expect(parseAddress('Mail:kontakt@praxis.example.de').derivedWebsite).toEqual({
      label: 'Website',
      text: 'example.de',
      href: 'https://example.de/',
    });
    expect(parseAddress('Mail:kontakt@praxis.example.co.uk').derivedWebsite).toEqual({
      label: 'Website',
      text: 'example.co.uk',
      href: 'https://example.co.uk/',
    });
  });

  it.each([
    'gmx.de',
    'gmx.net',
    'web.de',
    'gmail.com',
    'googlemail.com',
    't-online.de',
    'outlook.de',
    'hotmail.com',
    'yahoo.de',
    'icloud.com',
    'freenet.de',
    'posteo.de',
    'mail.com',
    'proton.me',
  ])('does not derive a website for public provider %s', (domain) => {
    expect(parseAddress(`Mail:kontakt@${domain}`).derivedWebsite).toBeNull();
    expect(parseAddress(`Mail:kontakt@sub.${domain}`).derivedWebsite).toBeNull();
  });

  it('suppresses a derived website when an explicit internet entry exists', () => {
    const parsed = parseAddress(
      'Mail:kontakt@example.de, Internet:www.psychotherapie-jentsch.de',
    );
    expect(parsed.websites).toHaveLength(1);
    expect(parsed.derivedWebsite).toBeNull();
  });
});
