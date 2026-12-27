import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EncryptionService {
  private readonly key: Buffer;
  private readonly iv: Buffer;

  constructor(private readonly configService: ConfigService) {
    const encryptionKey = configService.get<string>('ENCRYPTION_KEY');
    const encryptionIv = configService.get<string>('ENCRYPTION_IV');

    if (!encryptionKey || encryptionKey.length < 32) {
      throw new Error('ENCRYPTION_KEY must be at least 32 characters');
    }
    if (!encryptionIv || encryptionIv.length < 16) {
      throw new Error('ENCRYPTION_IV must be at least 16 characters');
    }

    this.key = Buffer.from(encryptionKey.slice(0, 32));
    this.iv = Buffer.from(encryptionIv.slice(0, 16));
  }

  encrypt(text: string): string {
    const crypto = require('crypto');
    const cipher = crypto.createCipheriv('aes-256-cbc', this.key, this.iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  decrypt(encryptedText: string): string {
    const crypto = require('crypto');
    const decipher = crypto.createDecipheriv('aes-256-cbc', this.key, this.iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }
}
