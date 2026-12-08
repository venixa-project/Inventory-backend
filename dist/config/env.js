import dotenv from 'dotenv';
import path from 'path';
// Support running from either root directory or backend directory
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'backend', '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '..', 'backend', '.env') });
export const ENV = {
    PORT: parseInt(process.env.PORT || '8080', 10),
    NODE_ENV: process.env.NODE_ENV || 'development',
    JWT_SECRET: process.env.JWT_SECRET || 'venixa-enterprise-secret-key-2026-super-secure',
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || 'never',
    CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
    DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/venixa_inventory',
    ENABLE_POSTGRES: process.env.ENABLE_POSTGRES !== undefined ? process.env.ENABLE_POSTGRES === 'true' : Boolean(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('localhost')),
    REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
    WEBHOOK_SECRET: process.env.WEBHOOK_SECRET || 'rzp_test_secret_key_venixa_2026',
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || '',
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || '',
    FREE_DOMAIN_QUOTA: parseInt(process.env.FREE_DOMAIN_QUOTA || '2', 10),
    EXTRA_DOMAIN_PRICE_INR: parseInt(process.env.EXTRA_DOMAIN_PRICE_INR || '149', 10),
    ALL_DOMAINS_BUNDLE_PRICE_INR: parseInt(process.env.ALL_DOMAINS_BUNDLE_PRICE_INR || '299', 10),
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
    GROQ_API_KEY: process.env.GROQ_API_KEY || '',
    GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    GEMINI_ENABLED: process.env.GEMINI_ENABLED === 'true',
};
