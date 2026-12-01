import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from '../headers';

const NPS = 'https://nps.example.com/widget.js';

describe('contentSecurityPolicy', () => {
  it('allows scripts and frames from the NPS host only', () => {
    const csp = contentSecurityPolicy({ npsSrc: NPS, dev: false });
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://nps.example.com");
    expect(csp).toContain('frame-src https://nps.example.com');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('blocks all frames without an NPS host, and relaxes for development', () => {
    expect(contentSecurityPolicy({ dev: false })).toContain("frame-src 'none'");
    const dev = contentSecurityPolicy({ dev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain('ws:');
  });

  it('ignores an NPS value that is not a URL', () => {
    expect(contentSecurityPolicy({ npsSrc: 'not a url; script-src *', dev: false })).toContain("frame-src 'none'");
  });
});

describe('securityHeaders', () => {
  it('adds HSTS only in production', () => {
    const keys = (dev: boolean) => securityHeaders({ dev }).map((h) => h.key);
    expect(keys(false)).toContain('Strict-Transport-Security');
    expect(keys(true)).not.toContain('Strict-Transport-Security');
    expect(keys(false)).toEqual(expect.arrayContaining(['Content-Security-Policy', 'X-Content-Type-Options', 'Referrer-Policy']));
  });
});
