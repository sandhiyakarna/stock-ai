declare module 'nodemailer' {
  export interface Transporter {
    sendMail(options: any): Promise<{ messageId: string }>;
    verify(): Promise<boolean>;
  }

  export interface TransportOptions {
    host?: string;
    port?: number;
    secure?: boolean;
    auth?: {
      user?: string;
      pass?: string;
    };
    tls?: {
      rejectUnauthorized?: boolean;
    };
    pool?: boolean;
    maxConnections?: number;
    maxMessages?: number;
    rateDelta?: number;
    rateLimit?: number;
  }

  export function createTransport(options: TransportOptions): Transporter;
}
