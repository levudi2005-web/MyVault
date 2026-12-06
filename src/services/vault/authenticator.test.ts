import { describe, expect, it } from 'vitest'
import { parseOtpAuthUri } from './authenticator'

describe('parseOtpAuthUri', () => {
  it('extracts the issuer, account and secret from an enrolment URI', () => {
    const parsed = parseOtpAuthUri('otpauth://totp/GitHub:alice%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub')
    expect(parsed).toEqual({ service: 'GitHub', account: 'alice@example.com', secret: 'JBSWY3DPEHPK3PXP' })
  })

  it('falls back to the label when the URI has no issuer', () => {
    const parsed = parseOtpAuthUri('otpauth://totp/alice%40example.com?secret=jbswy3dp')
    expect(parsed).toEqual({ service: 'alice@example.com', account: 'alice@example.com', secret: 'JBSWY3DP' })
  })

  it('rejects raw secrets, non-TOTP profiles and malformed input', () => {
    expect(parseOtpAuthUri('JBSWY3DPEHPK3PXP')).toBeNull()
    expect(parseOtpAuthUri('otpauth://hotp/Example:alice?secret=JBSWY3DPEHPK3PXP&counter=1')).toBeNull()
    expect(parseOtpAuthUri('otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP&digits=8')).toBeNull()
    expect(parseOtpAuthUri('otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP&period=60')).toBeNull()
    expect(parseOtpAuthUri('otpauth://totp/Example:alice?secret=not-base32!')).toBeNull()
  })
})
