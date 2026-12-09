import { ConflictException, Injectable } from '@nestjs/common';
import { FieldCipher } from '@app/shared';
import { ExternalConnection } from '@prisma/client';
import { ProviderRegistry } from './provider.registry';
import type { Provider } from '@app/shared';

type StoredConnection = Pick<
  ExternalConnection,
  'tenantId' | 'provider' | 'credentials'
>;
type Credentials = Record<string, unknown>;

/**
 * The only way to read or write ExternalConnection.credentials
 * (docs/tech-debt/data-encryption.md, phase 2).
 *
 * Secret fields — those the provider's credential schema types as 'password'
 * (Shopify access_token, WooCommerce consumer_secret) — are stored encrypted with
 * FieldCipher; other values (shop domain, sales-channel settings) stay readable.
 * Unknown providers have no schema, so every string value is treated as secret.
 *
 * Constructing the cipher reads DATA_ENCRYPTION_KEYS / DATA_ENCRYPTION_ACTIVE_KEY,
 * so integration-service refuses to start without them.
 */
@Injectable()
export class ConnectionCredentialsService {
  private readonly cipher = FieldCipher.fromEnv();

  constructor(private readonly providerRegistry: ProviderRegistry) {}

  /** Decrypted credentials for calling the provider's API. */
  read<T = Credentials>(connection: StoredConnection): T {
    const stored = this.asRecord(connection.credentials);
    const decrypted: Credentials = {};
    for (const [key, value] of Object.entries(stored)) {
      decrypted[key] =
        typeof value === 'string' && this.cipher.isEncrypted(value)
          ? this.cipher.decrypt(value, this.context(connection.tenantId, key))
          : value;
    }
    return decrypted as T;
  }

  /**
   * Credentials for a call to the store a user asked for on screen. A switched-off
   * connection never reaches its store (409): the dev copy keeps the live store's
   * connection switched off, and its screens must not touch that store.
   */
  forStore<T = Credentials>(
    connection: StoredConnection & Pick<ExternalConnection, 'isActive'>,
  ): T {
    if (!connection.isActive) {
      throw new ConflictException(
        `The ${connection.provider} connection is switched off. Switch it on under Integrations → Connections to use the store.`,
      );
    }
    return this.read<T>(connection);
  }

  /** Encrypts secret fields before storing; already-encrypted values are kept as they are. */
  seal(
    tenantId: string,
    provider: Provider,
    credentials: Credentials,
  ): Credentials {
    const sealed: Credentials = {};
    for (const [key, value] of Object.entries(credentials)) {
      sealed[key] =
        this.isSecret(provider, key) &&
        typeof value === 'string' &&
        value !== '' &&
        !this.cipher.isEncrypted(value)
          ? this.cipher.encrypt(value, this.context(tenantId, key))
          : value;
    }
    return sealed;
  }

  /**
   * True when a stored row still has plaintext secrets or secrets under an old key.
   * Used by the startup migration (CredentialsEncryptionMigration).
   */
  needsResealing(connection: StoredConnection): boolean {
    return Object.entries(this.asRecord(connection.credentials)).some(
      ([key, value]) =>
        this.isSecret(connection.provider, key) &&
        typeof value === 'string' &&
        value !== '' &&
        (!this.cipher.isEncrypted(value) || this.cipher.needsRotation(value)),
    );
  }

  /** Re-encrypts every secret with the active key (plaintext or old-key values). */
  reseal(connection: StoredConnection): Credentials {
    return this.seal(
      connection.tenantId,
      connection.provider,
      this.read(connection),
    );
  }

  isSecret(provider: Provider, key: string): boolean {
    const schema = this.providerRegistry.getCredentialSchema(provider);
    if (!schema) {
      return true;
    }
    return schema.fields.some((f) => f.key === key && f.type === 'password');
  }

  // Binds ciphertext to the field and tenant, so it cannot be moved to another row/tenant
  private context(tenantId: string, key: string): string {
    return `ExternalConnection.credentials.${key}:${tenantId}`;
  }

  private asRecord(value: unknown): Credentials {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Credentials)
      : {};
  }
}
