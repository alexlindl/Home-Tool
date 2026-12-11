/**
 * Security hardening unit tests (v1.6.0)
 *
 * Verifies:
 *  - IPv4 & IPv6 SSRF address blocking (including hex IPv4-mapped IPv6 & brackets)
 *  - Recipe sourceUrl protocol validation (blocks javascript:/data:/file: XSS)
 *  - Backup encryption using scrypt KDF + backward-compatible sha256 decryption
 *  - Admin secret middleware guarding DELETE /api/activity
 */

import crypto from 'crypto';
import express from 'express';
import request from 'supertest';
import { isBlockedAddress } from './services/recipeImport';
import { validateSourceUrl, RecipeValidationError } from './services/RecipeService';
import { encryptBackup, decryptBackup } from './services/BackupSchedulerService';
import { requireAdminSecret } from './middleware/adminAuth';

describe('Security hardening (v1.6.0)', () => {
  describe('SSRF isBlockedAddress IPv4 & IPv6 checks', () => {
    it.each([
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '192.168.1.251',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '[::1]',
      '0:0:0:0:0:0:0:1',
      '::',
      'fe80::1',
      'febf::1',
      'fc00::1',
      'fd12:3456:789a::1',
      'ff02::1',
      '64:ff9b::127.0.0.1',
      '64:ff9b::7f00:1',
      '2001:db8::1',
      '::ffff:127.0.0.1',
      '::ffff:192.168.1.1',
      '::ffff:169.254.169.254',
      '::ffff:7f00:1',
      '::ffff:a9fe:a9fe',
      '::ffff:c0a8:0101',
      '0:0:0:0:0:ffff:7f00:1',
      '[::ffff:7f00:1]',
      '::127.0.0.1',
      'not-an-ip',
    ])('blocks internal/reserved address %s', (ip) => {
      expect(isBlockedAddress(ip)).toBe(true);
    });

    it.each([
      '8.8.8.8',
      '1.1.1.1',
      '151.101.1.69',
      '2606:4700:4700::1111',
      '2001:4860:4860::8888',
      '::ffff:8.8.8.8',
      '::ffff:0808:0808',
    ])('allows public address %s', (ip) => {
      expect(isBlockedAddress(ip)).toBe(false);
    });
  });

  describe('Recipe sourceUrl XSS validation', () => {
    it('allows http and https URLs and trims whitespace', () => {
      expect(validateSourceUrl('  https://example.com/recipe?a=1  ')).toBe(
        'https://example.com/recipe?a=1',
      );
      expect(validateSourceUrl('http://example.org/pasta')).toBe('http://example.org/pasta');
      expect(validateSourceUrl('')).toBeUndefined();
      expect(validateSourceUrl('   ')).toBeUndefined();
      expect(validateSourceUrl(null)).toBeUndefined();
      expect(validateSourceUrl(undefined)).toBeUndefined();
    });

    it.each([
      'javascript:alert(1)',
      'JAVASCRIPT:alert(document.cookie)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'not a valid url',
    ])('rejects unsafe sourceUrl %s', (badUrl) => {
      expect(() => validateSourceUrl(badUrl)).toThrow(RecipeValidationError);
    });
  });

  describe('Backup encryption scrypt KDF + legacy sha256 compatibility', () => {
    it('encrypts with scrypt + unique random salt and round-trips cleanly', () => {
      const plaintext = JSON.stringify({ version: '1.6.0', data: { tasks: [] } });
      const key = 'test-passphrase-123';

      const env1 = encryptBackup(plaintext, key);
      const env2 = encryptBackup(plaintext, key);

      const parsed1 = JSON.parse(env1) as { kdf: string; salt?: string; iv: string };
      const parsed2 = JSON.parse(env2) as { kdf: string; salt?: string; iv: string };

      expect(parsed1.kdf).toBe('scrypt');
      expect(typeof parsed1.salt).toBe('string');
      expect(parsed1.salt).not.toBe(parsed2.salt);
      expect(parsed1.iv).not.toBe(parsed2.iv);

      expect(decryptBackup(env1, key)).toBe(plaintext);
      expect(() => decryptBackup(env1, 'wrong-key')).toThrow();
    });

    it('still decrypts legacy sha256 envelopes created prior to v1.6.0', () => {
      const plaintext = '{"legacy":true}';
      const key = 'legacy-secret';
      const legacyKey = crypto.createHash('sha256').update(key, 'utf8').digest();
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', legacyKey, iv);
      const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();

      const legacyEnvelope = JSON.stringify({
        format: 'household-backup-encrypted',
        alg: 'aes-256-gcm',
        kdf: 'sha256',
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        ciphertext: ciphertext.toString('base64'),
      });

      expect(decryptBackup(legacyEnvelope, key)).toBe(plaintext);
      expect(() => decryptBackup(legacyEnvelope, 'wrong-key')).toThrow();
    });
  });

  describe('Admin secret guard on destructive endpoints', () => {
    const originalSecret = process.env.ADMIN_API_SECRET;

    afterEach(() => {
      if (originalSecret === undefined) {
        delete process.env.ADMIN_API_SECRET;
      } else {
        process.env.ADMIN_API_SECRET = originalSecret;
      }
    });

    it('rejects unauthenticated requests when ADMIN_API_SECRET is configured', async () => {
      process.env.ADMIN_API_SECRET = 'super-secret-value';
      const app = express();
      app.delete('/api/activity', requireAdminSecret, (_req, res) => {
        res.status(200).json({ message: 'cleared' });
      });

      const unauth = await request(app).delete('/api/activity');
      expect(unauth.status).toBe(401);

      const wrong = await request(app)
        .delete('/api/activity')
        .set('X-Admin-Secret', 'wrong-secret');
      expect(wrong.status).toBe(401);

      const authed = await request(app)
        .delete('/api/activity')
        .set('X-Admin-Secret', 'super-secret-value');
      expect(authed.status).toBe(200);
    });
  });
});
