// The website's settings, read once. The brand is undecided (docs/design/go-to-market.md), so
// its name is a setting with the code name as placeholder; never write a candidate name here.

/** The product's name as the website shows it */
export const BRAND = process.env.NEXT_PUBLIC_BRAND_NAME || 'Tradeloom';

/** The dashboard: signup and sign-in live there, and the chat widget's script */
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://tradeloom.srv1136771.hstgr.cloud').replace(/\/$/, '');

/** The API the prices are read from (GET /plans, public) */
export const API_URL = (process.env.WEBSITE_API_URL || `${APP_URL}/api`).replace(/\/$/, '');

/** Our own chat on the website (a chat-only shop of ours); without it the page shows an example */
export const CHAT_KEY = process.env.NEXT_PUBLIC_CHAT_KEY || '';

/** The address the contact page gives (the company's, once it has one); empty: only the chat */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || '';

/** The review copy (/preview on the app's address): kept out of search engines */
export const PREVIEW = process.env.NEXT_PUBLIC_WEBSITE_PREVIEW === 'true';

export const signupUrl = (plan: string) => `${APP_URL}/signup?plan=${encodeURIComponent(plan)}`;
export const LOGIN_URL = `${APP_URL}/login`;
