export interface AddressLink {
  label: string;
  text: string;
  href: string;
}

export interface AddressDetails {
  lines: string[];
  emails: AddressLink[];
  websites: AddressLink[];
  derivedWebsite: AddressLink | null;
}

const MAIL_LABEL = /^Mail\s*:\s*(.*)$/i;
const WEB_LABEL = /^Internet\s*:\s*(.*)$/i;
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SCHEME_PATTERN = /^[a-z][a-z\d+.-]*:/i;

function displayUrl(url: URL): string {
  const path = url.pathname === '/' ? '' : url.pathname;
  return `${url.hostname}${path}${url.search}${url.hash}`;
}

function websiteLink(raw: string): AddressLink | null {
  const value = raw.trim();
  if (!value) return null;

  const candidate = SCHEME_PATTERN.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname.includes('.')) return null;

  return { label: 'Internet', text: displayUrl(url), href: url.href };
}

function addEmails(target: AddressLink[], value: string): void {
  const matches = value.match(EMAIL_PATTERN) ?? [];
  for (const email of matches) {
    target.push({ label: 'E-Mail', text: email, href: `mailto:${email}` });
  }
}

const PUBLIC_EMAIL_DOMAINS = new Set([
  'aol.com',
  'aol.de',
  'email.de',
  'freenet.de',
  'gmail.com',
  'gmx.at',
  'gmx.ch',
  'gmx.com',
  'gmx.de',
  'gmx.fr',
  'gmx.net',
  'googlemail.com',
  'hotmail.com',
  'hotmail.de',
  'icloud.com',
  'live.com',
  'live.de',
  'mail.com',
  'mail.ru',
  'me.com',
  'outlook.com',
  'outlook.de',
  'posteo.de',
  'posteo.net',
  'proton.me',
  'protonmail.ch',
  'protonmail.com',
  't-online.com',
  't-online.de',
  'web.de',
  'web.me',
  'yahoo.com',
  'yahoo.co.uk',
  'yahoo.de',
  'yahoo.fr',
  'yandex.com',
  'yandex.ru',
  'zoho.com',
]);

const MULTI_LABEL_SUFFIXES = new Set([
  'ac.uk',
  'co.jp',
  'co.kr',
  'co.nz',
  'co.uk',
  'co.za',
  'com.au',
  'com.br',
  'com.cn',
  'com.mx',
  'com.sg',
  'gov.uk',
  'net.au',
  'org.au',
  'org.uk',
]);

function isPublicEmailDomain(domain: string): boolean {
  const normalized = domain.toLowerCase().replace(/\.$/, '');
  for (const blocked of PUBLIC_EMAIL_DOMAINS) {
    if (normalized === blocked || normalized.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

function registrableDomain(domain: string): string | null {
  const labels = domain.toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (labels.length < 2) return null;

  const suffix = labels.slice(-2).join('.');
  const start = MULTI_LABEL_SUFFIXES.has(suffix) ? labels.length - 3 : labels.length - 2;
  if (start < 0) return null;
  return labels.slice(start).join('.');
}

function deriveWebsite(emails: AddressLink[], websites: AddressLink[]): AddressLink | null {
  if (websites.length > 0) return null;

  for (const email of emails) {
    const domain = email.text.slice(email.text.lastIndexOf('@') + 1);
    if (!domain || isPublicEmailDomain(domain)) continue;

    const root = registrableDomain(domain);
    if (!root) continue;
    return { label: 'Website', text: root, href: `https://${root}/` };
  }

  return null;
}

export function parseAddress(value: string): AddressDetails {
  const details: AddressDetails = {
    lines: [],
    emails: [],
    websites: [],
    derivedWebsite: null,
  };
  let collectingMail = false;

  for (const part of value.split(',').map((entry) => entry.trim()).filter(Boolean)) {
    const mail = part.match(MAIL_LABEL);
    if (mail) {
      collectingMail = true;
      addEmails(details.emails, mail[1] ?? '');
      continue;
    }

    if (collectingMail) {
      const emailMatch = part.match(EMAIL_PATTERN);
      if (emailMatch) {
        addEmails(details.emails, part);
        continue;
      }
      collectingMail = false;
    }

    const web = part.match(WEB_LABEL);
    if (web) {
      collectingMail = false;
      const link = websiteLink(web[1] ?? '');
      if (link) details.websites.push(link);
      continue;
    }

    details.lines.push(part);
  }

  details.derivedWebsite = deriveWebsite(details.emails, details.websites);
  return details;
}
