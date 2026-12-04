

import { githubAppCredentialsFromEnv } from "@bother-me-not/github";

// checks if env variables are there
function required(name: string) {
    const value = process.env[name];
    if (!value) throw new Error(`Missing required env var: ${name}`);
    return value;
}


const appBaseUrl = process.env.API_BASE_URL ?? "http://localhost:3000";

// App id + decoded private key; throws at boot if either is missing or the key doesn't parse
const githubAppCredentials = githubAppCredentialsFromEnv();


// module-level object
export const config = {
    port: Number(process.env.PORT ?? 3000),
    appBaseUrl,
    // where the browser is sent after login (apps/web)
    webBaseUrl: process.env.WEB_BASE_URL ?? "http://localhost:5173",
    jwtSecret: required("JWT_SECRET"),
    sessionDays: 7,
    github: {
        clientId: required("GITHUB_OAUTH_CLIENT_ID"),
        clientSecret: required("GITHUB_OAUTH_CLIENT_SECRET"),
        redirectUri: process.env.GITHUB_OAUTH_REDIRECT_URI ?? `${appBaseUrl}/auth/github/callback`,
    },
    githubApp: {
        ...githubAppCredentials,
        slug: required("GITHUB_APP_SLUG"),
        webhookSecret: required("GITHUB_APP_WEBHOOK_SECRET"),
    },
};

